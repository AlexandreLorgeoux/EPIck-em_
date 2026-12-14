import {
  ConflictException,
  ForbiddenException,
  GoneException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { today } from '../common/dates.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreateInviteDto } from './dto/create-invite.dto.js';
import { CreateTeamDto } from './dto/create-team.dto.js';
import { DecideRequestDto } from './dto/decide-request.dto.js';
import { UpdateRosterMemberDto } from './dto/update-roster-member.dto.js';

type Tx = Prisma.TransactionClient;

const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_INVITE_DAYS = 7;
// Below this, a search would list half the platform
const MIN_SEARCH_LENGTH = 2;
const SEARCH_LIMIT = 20;

// What a captain manages: the team of a player, by the player's own account.
// Every rule is checked here, never only in the web app.
@Injectable()
export class TeamRosterService {
  constructor(private readonly prisma: PrismaService) {}

  async create(userId: string, dto: CreateTeamDto) {
    const teamId = await this.prisma.$transaction(async (tx) => {
      await this.lock(tx);
      const player = await this.playerOf(tx, userId);
      await this.assertNoTeam(tx, player.id);
      const team = await tx.team.create({
        data: { name: dto.name, tag: dto.tag, captainPlayerId: player.id },
      });
      await tx.teamMember.create({
        data: { teamId: team.id, playerId: player.id, joinedOn: today() },
      });
      return team.id;
    });
    return this.view(userId, teamId);
  }

  async get(userId: string, teamId: string) {
    return this.view(userId, teamId);
  }

  // Teams to ask to join, found by name or tag
  async search(userId: string, search: string) {
    if (search.length < MIN_SEARCH_LENGTH) return [];
    const player = await this.playerOf(this.prisma, userId);
    const teams = await this.prisma.team.findMany({
      where: {
        OR: [
          { name: { contains: search, mode: 'insensitive' } },
          { tag: { contains: search, mode: 'insensitive' } },
        ],
      },
      include: {
        captain: { select: { handle: true } },
        members: { where: { leftOn: null }, select: { playerId: true } },
        joinRequests: {
          where: { playerId: player.id, status: 'pending' },
          select: { id: true },
        },
      },
      orderBy: { name: 'asc' },
      take: SEARCH_LIMIT,
    });
    return teams.map((team) => ({
      id: team.id,
      name: team.name,
      tag: team.tag,
      captain: team.captain?.handle ?? null,
      members: team.members.length,
      isMember: team.members.some((m) => m.playerId === player.id),
      requested: team.joinRequests.length > 0,
    }));
  }

  async updateMember(
    userId: string,
    teamId: string,
    playerId: string,
    dto: UpdateRosterMemberDto,
  ) {
    await this.prisma.$transaction(async (tx) => {
      await this.lock(tx);
      await this.captainOf(tx, userId, teamId);
      const membership = await this.currentMembership(tx, teamId, playerId);
      await tx.teamMember.update({
        where: {
          teamId_playerId_joinedOn: {
            teamId,
            playerId,
            joinedOn: membership.joinedOn,
          },
        },
        data: { isSubstitute: dto.isSubstitute, role: dto.role },
      });
    });
    return this.view(userId, teamId);
  }

  async removeMember(userId: string, teamId: string, playerId: string) {
    await this.prisma.$transaction(async (tx) => {
      await this.lock(tx);
      const captain = await this.captainOf(tx, userId, teamId);
      if (captain.id === playerId) {
        throw new ConflictException(
          'The captain cannot be removed: hand over the captain role first, or leave the team',
        );
      }
      await this.endMembership(tx, teamId, playerId);
    });
    return this.view(userId, teamId);
  }

  async leave(userId: string, teamId: string) {
    await this.prisma.$transaction(async (tx) => {
      await this.lock(tx);
      const player = await this.playerOf(tx, userId);
      await this.currentMembership(tx, teamId, player.id);
      const team = await tx.team.findUniqueOrThrow({ where: { id: teamId } });
      if (team.captainPlayerId === player.id) {
        const others = await tx.teamMember.count({
          where: { teamId, leftOn: null, playerId: { not: player.id } },
        });
        if (others > 0) {
          throw new ConflictException(
            'The captain must hand over the captain role before leaving the team',
          );
        }
        // The last member leaves: the team has no captain until someone joins
        await tx.team.update({
          where: { id: teamId },
          data: { captainPlayerId: null },
        });
      }
      await this.endMembership(tx, teamId, player.id);
    });
  }

  async handOver(userId: string, teamId: string, playerId: string) {
    await this.prisma.$transaction(async (tx) => {
      await this.lock(tx);
      await this.captainOf(tx, userId, teamId);
      await this.currentMembership(tx, teamId, playerId);
      await tx.team.update({
        where: { id: teamId },
        data: { captainPlayerId: playerId },
      });
    });
    return this.view(userId, teamId);
  }

  async createInvite(userId: string, teamId: string, dto: CreateInviteDto) {
    const days = dto.expiresInDays ?? DEFAULT_INVITE_DAYS;
    const captain = await this.captainOf(this.prisma, userId, teamId);
    await this.prisma.teamInvite.create({
      data: {
        teamId,
        createdByPlayerId: captain.id,
        token: randomBytes(24).toString('base64url'),
        expiresAt: new Date(Date.now() + days * DAY_MS),
      },
    });
    return this.view(userId, teamId);
  }

  async revokeInvite(userId: string, teamId: string, inviteId: string) {
    await this.captainOf(this.prisma, userId, teamId);
    const invite = await this.prisma.teamInvite.findFirst({
      where: { id: inviteId, teamId },
    });
    if (!invite)
      throw new NotFoundException(`No invitation with id ${inviteId}`);
    if (!invite.revokedAt) {
      await this.prisma.teamInvite.update({
        where: { id: inviteId },
        data: { revokedAt: new Date() },
      });
    }
    return this.view(userId, teamId);
  }

  // What the page shows before the player confirms. Anyone signed in may
  // read it: the token is the secret.
  async previewInvite(token: string) {
    const invite = await this.openInvite(this.prisma, token);
    const team = await this.prisma.team.findUniqueOrThrow({
      where: { id: invite.teamId },
      include: {
        captain: { select: { handle: true } },
        members: { where: { leftOn: null }, select: { playerId: true } },
      },
    });
    return {
      team: { id: team.id, name: team.name, tag: team.tag },
      captain: team.captain?.handle ?? null,
      members: team.members.length,
      expiresAt: invite.expiresAt,
    };
  }

  async acceptInvite(userId: string, token: string) {
    return this.prisma.$transaction(async (tx) => {
      await this.lock(tx);
      const player = await this.playerOf(tx, userId);
      const invite = await this.openInvite(tx, token);
      await this.assertNoTeam(tx, player.id, invite.teamId);
      await this.join(tx, invite.teamId, player.id);
      // The link settles any request the player had made to this team
      await tx.teamJoinRequest.updateMany({
        where: {
          teamId: invite.teamId,
          playerId: player.id,
          status: 'pending',
        },
        data: { status: 'accepted', decidedAt: new Date() },
      });
      const team = await tx.team.findUniqueOrThrow({
        where: { id: invite.teamId },
      });
      return { team: { id: team.id, name: team.name, tag: team.tag } };
    });
  }

  async requestJoin(userId: string, teamId: string) {
    await this.prisma.$transaction(async (tx) => {
      await this.lock(tx);
      const player = await this.playerOf(tx, userId);
      const team = await tx.team.findUnique({ where: { id: teamId } });
      if (!team) throw new NotFoundException(`No team with id ${teamId}`);
      await this.assertNoTeam(tx, player.id, teamId);
      const pending = await tx.teamJoinRequest.findFirst({
        where: { teamId, playerId: player.id, status: 'pending' },
      });
      if (pending) {
        throw new ConflictException(
          'You already asked to join this team: wait for the captain to answer',
        );
      }
      await tx.teamJoinRequest.create({
        data: { teamId, playerId: player.id },
      });
    });
  }

  async cancelRequest(userId: string, requestId: string) {
    await this.prisma.$transaction(async (tx) => {
      await this.lock(tx);
      const player = await this.playerOf(tx, userId);
      const request = await tx.teamJoinRequest.findFirst({
        where: { id: requestId, playerId: player.id },
      });
      if (!request)
        throw new NotFoundException(`No request with id ${requestId}`);
      if (request.status !== 'pending') {
        throw new ConflictException(
          'The captain already answered this request: it cannot be cancelled',
        );
      }
      await tx.teamJoinRequest.update({
        where: { id: requestId },
        data: { status: 'cancelled', decidedAt: new Date() },
      });
    });
  }

  async decideRequest(
    userId: string,
    teamId: string,
    requestId: string,
    dto: DecideRequestDto,
  ) {
    await this.prisma.$transaction(async (tx) => {
      await this.lock(tx);
      await this.captainOf(tx, userId, teamId);
      const request = await tx.teamJoinRequest.findFirst({
        where: { id: requestId, teamId },
      });
      if (!request)
        throw new NotFoundException(`No request with id ${requestId}`);
      if (request.status !== 'pending') {
        throw new ConflictException('This request was already answered');
      }
      if (dto.decision === 'accepted') {
        await this.assertNoTeam(tx, request.playerId, teamId);
        await this.join(tx, teamId, request.playerId);
      }
      await tx.teamJoinRequest.update({
        where: { id: requestId },
        data: { status: dto.decision, decidedAt: new Date() },
      });
    });
    return this.view(userId, teamId);
  }

  // One roster change at a time: the rules below read before they write
  private async lock(tx: Tx) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('team-roster'))`;
  }

  private async playerOf(db: Tx | PrismaService, userId: string) {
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

  // The player of the signed-in user, who must be the team's captain
  private async captainOf(
    db: Tx | PrismaService,
    userId: string,
    teamId: string,
  ) {
    const player = await this.playerOf(db, userId);
    const team = await db.team.findUnique({ where: { id: teamId } });
    if (!team) throw new NotFoundException(`No team with id ${teamId}`);
    if (team.captainPlayerId !== player.id) {
      throw new ForbiddenException('Only the captain manages this team');
    }
    return player;
  }

  private async currentMembership(tx: Tx, teamId: string, playerId: string) {
    const membership = await tx.teamMember.findFirst({
      where: { teamId, playerId, leftOn: null },
    });
    if (!membership) {
      throw new NotFoundException(
        `Player ${playerId} is not a current member of this team`,
      );
    }
    return membership;
  }

  // A player belongs to one team at a time
  private async assertNoTeam(tx: Tx, playerId: string, sameTeamId?: string) {
    const current = await tx.teamMember.findFirst({
      where: { playerId, leftOn: null },
      include: { team: { select: { id: true, name: true } } },
    });
    if (!current) return;
    throw new ConflictException(
      current.team.id === sameTeamId
        ? 'You are already a member of this team'
        : `You already belong to ${current.team.name}: leave it first`,
    );
  }

  // Past members stay in the table with their `left_on`
  private async endMembership(tx: Tx, teamId: string, playerId: string) {
    const membership = await this.currentMembership(tx, teamId, playerId);
    await tx.teamMember.update({
      where: {
        teamId_playerId_joinedOn: {
          teamId,
          playerId,
          joinedOn: membership.joinedOn,
        },
      },
      data: { leftOn: today() },
    });
  }

  private async join(tx: Tx, teamId: string, playerId: string) {
    const joinedOn = today();
    // Leaving and joining back on the same day reopens that membership,
    // since (team, player, joined_on) is the primary key
    await tx.teamMember.upsert({
      where: { teamId_playerId_joinedOn: { teamId, playerId, joinedOn } },
      create: { teamId, playerId, joinedOn },
      update: { leftOn: null },
    });
    // A team left without a captain gets the first player who joins
    await tx.team.updateMany({
      where: { id: teamId, captainPlayerId: null },
      data: { captainPlayerId: playerId },
    });
  }

  // A link that is unknown, revoked or past its date is not usable
  private async openInvite(db: Tx | PrismaService, token: string) {
    const invite = await db.teamInvite.findUnique({ where: { token } });
    if (!invite) throw new NotFoundException('This invitation link is unknown');
    if (invite.revokedAt || invite.expiresAt <= new Date()) {
      throw new GoneException(
        'This invitation link has expired or was revoked: ask the captain for a new one',
      );
    }
    return invite;
  }

  private async view(userId: string, teamId: string) {
    const player = await this.playerOf(this.prisma, userId);
    const team = await this.prisma.team.findUnique({
      where: { id: teamId },
      include: {
        members: {
          where: { leftOn: null },
          include: { player: { select: { id: true, handle: true } } },
          orderBy: { joinedOn: 'asc' },
        },
      },
    });
    if (!team) throw new NotFoundException(`No team with id ${teamId}`);
    if (!team.members.some((m) => m.playerId === player.id)) {
      throw new ForbiddenException('Only the members of a team can open it');
    }

    const isCaptain = team.captainPlayerId === player.id;
    const base = {
      id: team.id,
      name: team.name,
      tag: team.tag,
      captainPlayerId: team.captainPlayerId,
      isCaptain,
      members: team.members.map((m) => ({
        id: m.player.id,
        handle: m.player.handle,
        isSubstitute: m.isSubstitute,
        role: m.role,
        joinedOn: m.joinedOn.toISOString().slice(0, 10),
      })),
    };
    if (!isCaptain) return { ...base, requests: [], invites: [] };

    const [requests, invites] = await Promise.all([
      this.prisma.teamJoinRequest.findMany({
        where: { teamId, status: 'pending' },
        include: { player: { select: { id: true, handle: true } } },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.teamInvite.findMany({
        where: { teamId, revokedAt: null, expiresAt: { gt: new Date() } },
        orderBy: { createdAt: 'desc' },
      }),
    ]);
    return {
      ...base,
      requests: requests.map((r) => ({
        id: r.id,
        createdAt: r.createdAt,
        player: r.player,
      })),
      invites: invites.map((i) => ({
        id: i.id,
        token: i.token,
        createdAt: i.createdAt,
        expiresAt: i.expiresAt,
      })),
    };
  }
}
