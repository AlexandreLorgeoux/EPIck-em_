import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import type { AuthUser } from '../auth/auth-user.js';
import { fieldException } from '../common/validation-errors.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { BracketRecomputeService } from './bracket-recompute.service.js';
import { DecideRegistrationDto } from './dto/decide-registration.dto.js';
import { InviteParticipantDto } from './dto/invite-participant.dto.js';
import { RegisterDto } from './dto/register.dto.js';
import { UpdateRegistrationSettingsDto } from './dto/update-registration-settings.dto.js';
import { participantKindOf } from './participant-kind.js';
import { promoteWaitlist, takenPlaces } from './registration-queue.js';
import {
  closedReason,
  rosterProblem,
  statusOnApproval,
  statusOnRequest,
  WITHDRAWABLE_STATUSES,
} from './registration-rules.js';
import { TournamentsService } from './tournaments.service.js';

type Tx = Prisma.TransactionClient;
type Db = Tx | PrismaService;

const teamBrief = { select: { id: true, name: true, tag: true } } as const;

@Injectable()
export class TournamentRegistrationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly recompute: BracketRecomputeService,
    private readonly tournaments: TournamentsService,
  ) {}

  // What the public page needs: the rules, and whether it is still open
  async summary(tournamentId: string, user?: AuthUser) {
    // Same visibility as the tournament itself
    await this.tournaments.findOne(tournamentId, user);
    return this.rules(tournamentId);
  }

  private async rules(tournamentId: string) {
    const tournament = await this.load(this.prisma, tournamentId);
    const [counts, reason] = await Promise.all([
      this.prisma.registration.groupBy({
        by: ['status'],
        where: { tournamentId },
        _count: true,
      }),
      this.closedReason(this.prisma, tournament),
    ]);
    const count = (status: string) =>
      counts.find((c) => c.status === status)?._count ?? 0;
    return {
      open: reason === null,
      closedReason: reason,
      participantKind: participantKindOf(tournament),
      capacity: tournament.capacity,
      visibility: tournament.visibility,
      registrationMode: tournament.registrationMode,
      teamMinStarters: tournament.teamMinStarters,
      teamMaxStarters: tournament.teamMaxStarters,
      teamMaxSubstitutes: tournament.teamMaxSubstitutes,
      registered: count('registered') + count('checked_in'),
      waitlisted: count('waitlisted'),
      pending: count('pending'),
    };
  }

  async updateSettings(
    tournamentId: string,
    dto: UpdateRegistrationSettingsDto,
  ) {
    await this.tournaments.getDraft(tournamentId, 'changed');
    await this.prisma.$transaction(async (tx) => {
      await this.recompute.lock(tx, tournamentId);
      const current = await this.load(tx, tournamentId);
      const capacity =
        dto.capacity === undefined ? current.capacity : dto.capacity;
      const min = dto.teamMinStarters ?? current.teamMinStarters;
      const max = dto.teamMaxStarters ?? current.teamMaxStarters;
      if (min > max) {
        throw fieldException(
          'teamMinStarters',
          'teamMinStarters must be at most teamMaxStarters',
        );
      }
      const taken = await takenPlaces(tx, tournamentId);
      if (capacity !== null && capacity < taken) {
        throw fieldException(
          'capacity',
          `capacity cannot be below the ${taken} place(s) already taken`,
        );
      }
      await tx.tournament.update({
        where: { id: tournamentId },
        data: {
          capacity,
          visibility: dto.visibility,
          registrationMode: dto.registrationMode,
          teamMinStarters: dto.teamMinStarters,
          teamMaxStarters: dto.teamMaxStarters,
          teamMaxSubstitutes: dto.teamMaxSubstitutes,
        },
      });
      // More places: the first waiting entries move up
      await promoteWaitlist(tx, tournamentId, capacity);
    });
    // The admin who just saved sees it, drafts included
    return this.rules(tournamentId);
  }

  // The signed-in user's side of the page: which team they may register,
  // and where their entries stand
  async mine(userId: string, tournamentId: string, user: AuthUser) {
    await this.tournaments.findOne(tournamentId, user);
    const tournament = await this.load(this.prisma, tournamentId);
    const player = await this.prisma.player.findFirst({
      where: { userId },
      orderBy: { id: 'asc' },
    });
    const base = {
      participantKind: participantKindOf(tournament),
      player: player ? { id: player.id, handle: player.handle } : null,
    };
    if (!player) return { ...base, teams: [], solo: null };

    const invites = await this.prisma.tournamentInvite.findMany({
      where: { tournamentId, usedAt: null, revokedAt: null },
      select: { teamId: true, playerId: true },
    });
    if (participantKindOf(tournament) === 'player') {
      const entry = await this.prisma.registration.findUnique({
        where: { tournamentId_playerId: { tournamentId, playerId: player.id } },
      });
      return {
        ...base,
        teams: [],
        solo: {
          registration: entry && { id: entry.id, status: entry.status },
          invited: invites.some((i) => i.playerId === player.id),
        },
      };
    }

    const teams = await this.prisma.team.findMany({
      where: { captainPlayerId: player.id },
      include: {
        members: { where: { leftOn: null }, select: { isSubstitute: true } },
        registrations: { where: { tournamentId } },
      },
      orderBy: { name: 'asc' },
    });
    return {
      ...base,
      solo: null,
      teams: teams.map((team) => {
        const starters = team.members.filter((m) => !m.isSubstitute).length;
        const entry = team.registrations[0];
        return {
          id: team.id,
          name: team.name,
          tag: team.tag,
          starters,
          substitutes: team.members.length - starters,
          registration: entry && { id: entry.id, status: entry.status },
          invited: invites.some((i) => i.teamId === team.id),
        };
      }),
    };
  }

  // A captain registers their team, or a player registers alone in a solo
  // tournament. Everything is checked here, on the server clock.
  async register(userId: string, tournamentId: string, dto: RegisterDto) {
    const entry = await this.prisma.$transaction(async (tx) => {
      await this.recompute.lock(tx, tournamentId);
      const tournament = await this.load(tx, tournamentId);
      // A draft is not public: it is not found for a player
      if (tournament.lifecycle === 'draft') {
        throw new NotFoundException(`No tournament ${tournamentId}`);
      }
      const reason = await this.closedReason(tx, tournament);
      if (reason) {
        throw new ConflictException(
          'Registration is closed: the tournament has started or is over',
        );
      }

      const player = await this.playerOf(tx, userId);
      const solo = participantKindOf(tournament) === 'player';
      let team: { id: string; name: string } | null = null;
      if (solo) {
        if (dto.teamId) {
          throw fieldException(
            'teamId',
            'teamId is not used: this is a solo tournament',
          );
        }
      } else {
        if (!dto.teamId) {
          throw fieldException('teamId', 'teamId is required: choose a team');
        }
        team = await this.captainedTeam(tx, player.id, dto.teamId);
        const roster = await this.roster(tx, team.id);
        const problem = rosterProblem(roster, tournament);
        if (problem) throw fieldException('teamId', problem);
      }
      const who = team
        ? { teamId: team.id, label: team.name }
        : { playerId: player.id, label: player.handle };

      const invite =
        tournament.visibility === 'invite_only'
          ? await this.usableInvite(tx, tournamentId, who, dto.inviteToken)
          : null;

      const existing = await tx.registration.findFirst({
        where: {
          tournamentId,
          ...(team ? { teamId: team.id } : { playerId: player.id }),
        },
      });
      if (existing && existing.status !== 'withdrawn') {
        throw new ConflictException(
          existing.status === 'refused' || existing.status === 'disqualified'
            ? `${who.label} was refused in this tournament: ask the organizer`
            : `${who.label} is already in this tournament`,
        );
      }

      const taken = await takenPlaces(tx, tournamentId);
      const status = statusOnRequest(
        tournament.registrationMode,
        tournament.capacity,
        taken,
      );
      // Coming back after a withdrawal starts a new request, at the end of
      // the waiting list
      const saved = existing
        ? await tx.registration.update({
            where: { id: existing.id },
            data: { status, createdAt: new Date(), seed: null },
          })
        : await tx.registration.create({
            data: {
              tournamentId,
              teamId: team?.id,
              playerId: team ? undefined : player.id,
              status,
            },
          });
      if (invite) {
        await tx.tournamentInvite.update({
          where: { id: invite.id },
          data: { usedAt: new Date() },
        });
      }
      return { id: saved.id, status: saved.status, team };
    });
    return entry;
  }

  // The captain withdraws the team, or the player withdraws. The first
  // waiting entry takes the place.
  async withdraw(userId: string, tournamentId: string, registrationId: string) {
    await this.prisma.$transaction(async (tx) => {
      await this.recompute.lock(tx, tournamentId);
      const tournament = await this.load(tx, tournamentId);
      const entry = await tx.registration.findFirst({
        where: { id: registrationId, tournamentId },
        include: { team: { select: { captainPlayerId: true } } },
      });
      if (!entry) {
        throw new NotFoundException(
          `No registration with id ${registrationId}`,
        );
      }
      const player = await this.playerOf(tx, userId);
      const owner = entry.team
        ? entry.team.captainPlayerId === player.id
        : entry.playerId === player.id;
      if (!owner) {
        throw new ForbiddenException(
          entry.team
            ? 'Only the captain withdraws the team'
            : 'Only the player can withdraw their registration',
        );
      }
      if (await this.closedReason(tx, tournament)) {
        throw new ConflictException(
          'Registration is closed: the tournament has started or is over',
        );
      }
      if (!WITHDRAWABLE_STATUSES.includes(entry.status)) {
        throw new ConflictException(
          'This registration is already withdrawn or was refused',
        );
      }
      await tx.registration.update({
        where: { id: entry.id },
        data: { status: 'withdrawn', seed: null },
      });
      await promoteWaitlist(tx, tournamentId, tournament.capacity);
    });
  }

  // Every registration with its participant, for the admin to decide
  async list(tournamentId: string) {
    await this.load(this.prisma, tournamentId);
    const rows = await this.prisma.registration.findMany({
      where: { tournamentId },
      include: {
        team: {
          include: {
            members: { where: { leftOn: null }, select: { playerId: true } },
          },
        },
        player: { select: { id: true, handle: true } },
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return rows.map((r) => ({
      id: r.id,
      status: r.status,
      createdAt: r.createdAt,
      team: r.team && {
        id: r.team.id,
        name: r.team.name,
        tag: r.team.tag,
        members: r.team.members.length,
      },
      player: r.player,
    }));
  }

  // Accepts or refuses a pending entry. An accepted one takes a place, or
  // the waiting list when they are full. Each answer goes to the audit log.
  async decide(
    tournamentId: string,
    registrationId: string,
    dto: DecideRegistrationDto,
    actor: AuthUser,
  ) {
    await this.prisma.$transaction(async (tx) => {
      await this.recompute.lock(tx, tournamentId);
      const tournament = await this.load(tx, tournamentId);
      const entry = await tx.registration.findFirst({
        where: { id: registrationId, tournamentId },
        include: {
          team: teamBrief,
          player: { select: { id: true, handle: true } },
        },
      });
      if (!entry) {
        throw new NotFoundException(
          `No registration with id ${registrationId}`,
        );
      }
      if (entry.status !== 'pending') {
        throw new ConflictException('This registration was already answered');
      }
      if (await this.closedReason(tx, tournament)) {
        throw new ConflictException(
          'Registration is closed: the tournament has started or is over',
        );
      }
      const status =
        dto.decision === 'accepted'
          ? statusOnApproval(
              tournament.capacity,
              await takenPlaces(tx, tournamentId),
            )
          : 'refused';
      await tx.registration.update({
        where: { id: entry.id },
        data: { status },
      });
      await tx.scoreAuditLog.create({
        data: {
          tournamentId,
          actorUserId: actor.id,
          action:
            dto.decision === 'accepted'
              ? 'registration_accepted'
              : 'registration_refused',
          oldValue: { registrationId: entry.id, status: entry.status },
          newValue: {
            registrationId: entry.id,
            status,
            participant: entry.team
              ? { teamId: entry.team.id, name: entry.team.name }
              : { playerId: entry.player?.id, name: entry.player?.handle },
          },
          reason: dto.reason,
        },
      });
    });
    return this.list(tournamentId);
  }

  async invite(tournamentId: string, dto: InviteParticipantDto) {
    await this.tournaments.getDraft(tournamentId, 'changed');
    if (dto.teamId && dto.playerId) {
      throw fieldException(
        'teamId',
        'teamId and playerId cannot both be set: invite a team or a player',
      );
    }
    await this.prisma.$transaction(async (tx) => {
      await this.recompute.lock(tx, tournamentId);
      const tournament = await this.load(tx, tournamentId);
      const solo = participantKindOf(tournament) === 'player';
      if (dto.teamId) {
        if (solo) {
          throw fieldException(
            'teamId',
            'teamId is not used: this is a solo tournament',
          );
        }
        if (!(await tx.team.findUnique({ where: { id: dto.teamId } }))) {
          throw fieldException('teamId', `No team with id ${dto.teamId}`);
        }
      }
      if (dto.playerId) {
        if (!solo) {
          throw fieldException(
            'playerId',
            'playerId is not used: this is a team tournament',
          );
        }
        if (!(await tx.player.findUnique({ where: { id: dto.playerId } }))) {
          throw fieldException('playerId', `No player with id ${dto.playerId}`);
        }
      }
      if (dto.teamId || dto.playerId) {
        const already = await tx.tournamentInvite.findFirst({
          where: {
            tournamentId,
            usedAt: null,
            revokedAt: null,
            teamId: dto.teamId,
            playerId: dto.playerId,
          },
        });
        if (already) {
          throw new ConflictException('This participant is already invited');
        }
      }
      await tx.tournamentInvite.create({
        data: {
          tournamentId,
          teamId: dto.teamId,
          playerId: dto.playerId,
          token: randomBytes(24).toString('base64url'),
        },
      });
    });
    return this.invites(tournamentId);
  }

  async invites(tournamentId: string) {
    await this.load(this.prisma, tournamentId);
    const rows = await this.prisma.tournamentInvite.findMany({
      where: { tournamentId },
      include: {
        team: teamBrief,
        player: { select: { id: true, handle: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((i) => ({
      id: i.id,
      token: i.token,
      createdAt: i.createdAt,
      state: i.revokedAt ? 'revoked' : i.usedAt ? 'used' : 'open',
      team: i.team,
      player: i.player,
    }));
  }

  async revokeInvite(tournamentId: string, inviteId: string) {
    await this.tournaments.getDraft(tournamentId, 'changed');
    const invite = await this.prisma.tournamentInvite.findFirst({
      where: { id: inviteId, tournamentId },
    });
    if (!invite)
      throw new NotFoundException(`No invitation with id ${inviteId}`);
    if (invite.usedAt) {
      throw new ConflictException('This invitation was already used');
    }
    if (!invite.revokedAt) {
      await this.prisma.tournamentInvite.update({
        where: { id: inviteId },
        data: { revokedAt: new Date() },
      });
    }
    return this.invites(tournamentId);
  }

  private async load(db: Db, tournamentId: string) {
    const tournament = await db.tournament.findUnique({
      where: { id: tournamentId },
      include: { game: { select: { participantKind: true } } },
    });
    if (!tournament) {
      throw new NotFoundException(`No tournament ${tournamentId}`);
    }
    return tournament;
  }

  private async closedReason(
    db: Db,
    tournament: {
      id: string;
      lifecycle: 'draft' | 'published' | 'archived';
      startsAt: Date | null;
    },
  ) {
    const matches = await db.match.count({
      where: { stage: { tournamentId: tournament.id } },
    });
    return closedReason(tournament, matches > 0);
  }

  private async playerOf(db: Db, userId: string) {
    const player = await db.player.findFirst({
      where: { userId },
      orderBy: { id: 'asc' },
    });
    if (!player) {
      throw new ForbiddenException(
        'Create your player profile first: open your player space',
      );
    }
    return player;
  }

  private async captainedTeam(db: Db, playerId: string, teamId: string) {
    const team = await db.team.findUnique({ where: { id: teamId } });
    if (!team) throw fieldException('teamId', `No team with id ${teamId}`);
    if (team.captainPlayerId !== playerId) {
      throw new ForbiddenException('Only the captain registers the team');
    }
    return { id: team.id, name: team.name };
  }

  private async roster(db: Db, teamId: string) {
    const members = await db.teamMember.findMany({
      where: { teamId, leftOn: null },
      select: { isSubstitute: true },
    });
    const starters = members.filter((m) => !m.isSubstitute).length;
    return { starters, substitutes: members.length - starters };
  }

  // The invitation that lets this participant into an invite-only
  // tournament: the link they brought, or one made for them
  private async usableInvite(
    tx: Tx,
    tournamentId: string,
    who: { teamId?: string; playerId?: string },
    token?: string,
  ) {
    const open = { tournamentId, usedAt: null, revokedAt: null };
    const mine = who.teamId
      ? { teamId: who.teamId }
      : { playerId: who.playerId };
    const invite = token
      ? await tx.tournamentInvite.findFirst({
          where: {
            ...open,
            token,
            OR: [{ teamId: null, playerId: null }, mine],
          },
        })
      : await tx.tournamentInvite.findFirst({
          where: { ...open, ...mine },
        });
    if (!invite) {
      throw new ForbiddenException(
        token
          ? 'This invitation is not valid: it was already used, revoked or made for someone else'
          : 'This tournament is invite-only: ask the organizer for an invitation',
      );
    }
    return invite;
  }
}
