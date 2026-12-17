import {
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { today } from '../common/dates.js';
import type { Prisma } from '../generated/prisma/client.js';
import {
  parseParticipants,
  sortIssues,
  validateEntries,
  type ImportedEntry,
  type ImportIssue,
  type Where,
} from '../imports/participants.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { BracketRecomputeService } from './bracket-recompute.service.js';
import { ImportParticipantsDto } from './dto/import-participants.dto.js';
import { participantKindOf } from './participant-kind.js';
import {
  COUNTED_STATUSES,
  WITHDRAWABLE_STATUSES,
} from './registration-rules.js';
import { TournamentsService } from './tournaments.service.js';

type Tx = Prisma.TransactionClient;
type Db = Tx | PrismaService;

interface PlayerPlan extends Where {
  handle: string;
  substitute: boolean;
  role?: string;
  // Set when the player already exists
  playerId?: string;
  action: 'create' | 'reuse';
  membership: 'join' | 'already_member';
}

interface EntryPlan extends Where {
  kind: 'team' | 'player';
  name: string;
  tag?: string;
  seed?: number;
  fields: Record<string, string>;
  // Set when the team, the player or their registration already exists
  teamId?: string;
  playerId?: string;
  registrationId?: string;
  action: 'create' | 'reuse';
  registration: 'create' | 'update';
  players: PlayerPlan[];
}

export interface ImportPlan {
  valid: boolean;
  issues: ImportIssue[];
  summary: {
    teams: { created: number; reused: number };
    players: { created: number; reused: number };
    registrations: { created: number; updated: number };
  } | null;
  entries: EntryPlan[];
}

const lower = (value: string) => value.toLowerCase();

// Loads teams and players from a file into a tournament (ticket #116). The
// file is read and checked in full before anything is written, and one
// problem anywhere keeps all of it out.
@Injectable()
export class ParticipantImportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly recompute: BracketRecomputeService,
    private readonly tournaments: TournamentsService,
  ) {}

  // What the import would do, with every problem, and nothing written
  async preview(
    actor: AuthUser,
    tournamentId: string,
    dto: ImportParticipantsDto,
  ) {
    const tournament = await this.ownedTournament(actor, tournamentId);
    const plan = await this.plan(this.prisma, tournament, dto);
    return this.shown(plan);
  }

  async apply(
    actor: AuthUser,
    tournamentId: string,
    dto: ImportParticipantsDto,
  ) {
    const tournament = await this.ownedTournament(actor, tournamentId);
    return this.prisma.$transaction(async (tx) => {
      await this.recompute.lock(tx, tournamentId);
      // Checked again under the lock: the tournament may have changed since
      // the preview
      const plan = await this.plan(tx, tournament, dto);
      if (!plan.valid) {
        throw new UnprocessableEntityException({
          statusCode: 422,
          error: 'Unprocessable Entity',
          message: `The file has ${plan.issues.length} problem(s): nothing was imported`,
          issues: plan.issues,
        });
      }

      const source = await tx.source.create({
        data: {
          kind: dto.format,
          name: `Import ${dto.format.toUpperCase()} ${new Date().toISOString().slice(0, 16)}`,
        },
      });
      const joinedOn = today();
      for (const entry of plan.entries) {
        let teamId = entry.teamId;
        let playerId = entry.playerId;
        if (entry.kind === 'team') {
          teamId ??= (
            await tx.team.create({
              data: { name: entry.name, tag: entry.tag, sourceId: source.id },
            })
          ).id;
          for (const player of entry.players) {
            const id =
              player.playerId ??
              (
                await tx.player.create({
                  data: { handle: player.handle, sourceId: source.id },
                })
              ).id;
            if (player.membership === 'join') {
              await tx.teamMember.upsert({
                where: {
                  teamId_playerId_joinedOn: { teamId, playerId: id, joinedOn },
                },
                create: {
                  teamId,
                  playerId: id,
                  joinedOn,
                  isSubstitute: player.substitute,
                  role: player.role,
                },
                update: {
                  leftOn: null,
                  isSubstitute: player.substitute,
                  role: player.role,
                },
              });
            }
          }
        } else {
          playerId ??= (
            await tx.player.create({
              data: { handle: entry.name, sourceId: source.id },
            })
          ).id;
        }

        if (entry.registrationId) {
          const current = await tx.registration.findUniqueOrThrow({
            where: { id: entry.registrationId },
          });
          await tx.registration.update({
            where: { id: entry.registrationId },
            data: {
              seed: entry.seed ?? undefined,
              customFields: {
                ...(current.customFields as Record<string, string>),
                ...entry.fields,
              },
            },
          });
        } else {
          await tx.registration.create({
            data: {
              tournamentId,
              teamId,
              playerId: entry.kind === 'player' ? playerId : undefined,
              seed: entry.seed,
              // Added by the admin: no approval, and the places were checked
              status: 'registered',
              customFields: entry.fields,
              sourceId: source.id,
            },
          });
        }
      }

      const summary = plan.summary!;
      await tx.scoreAuditLog.create({
        data: {
          tournamentId,
          actorUserId: actor.id,
          action: 'participants_imported',
          newValue: { format: dto.format, sourceId: source.id, ...summary },
        },
      });
      return summary;
    });
  }

  private shown(plan: ImportPlan) {
    return {
      valid: plan.valid,
      issues: plan.issues,
      summary: plan.valid ? plan.summary : null,
      // What will be created or updated, line by line, only for a file
      // that can be imported
      rows: plan.valid
        ? plan.entries.map((e) => ({
            line: e.line,
            path: e.path,
            kind: e.kind,
            name: e.name,
            tag: e.tag,
            seed: e.seed,
            action: e.action,
            registration: e.registration,
            players: e.players.map((p) => ({
              handle: p.handle,
              substitute: p.substitute,
              action: p.action,
              membership: p.membership,
            })),
          }))
        : [],
    };
  }

  // Only the owner of a tournament that has not started can import into it
  private async ownedTournament(actor: AuthUser, tournamentId: string) {
    const tournament = await this.prisma.tournament.findUnique({
      where: { id: tournamentId },
      include: { game: { select: { participantKind: true } } },
    });
    if (!tournament) {
      throw new NotFoundException(`No tournament ${tournamentId}`);
    }
    if (tournament.ownerUserId !== actor.id) {
      throw new ForbiddenException(
        'Only the owner of this tournament can import into it',
      );
    }
    await this.tournaments.getDraft(tournamentId, 'imported into');
    return tournament;
  }

  // Reads the file, then looks at what exists: nothing is written
  private async plan(
    db: Db,
    tournament: {
      id: string;
      capacity: number | null;
      teamMinStarters: number;
      teamMaxStarters: number;
      teamMaxSubstitutes: number;
      participantKind: 'team' | 'player' | null;
      game: { participantKind: 'team' | 'player' };
    },
    dto: ImportParticipantsDto,
  ): Promise<ImportPlan> {
    const parsed = parseParticipants(dto.format, dto.content);
    const issues: ImportIssue[] = [...parsed.issues];
    // A file that could not be read has nothing more to say
    if (!parsed.entries.length) {
      return {
        valid: false,
        issues: sortIssues(issues),
        summary: null,
        entries: [],
      };
    }
    const kind = participantKindOf(tournament);
    issues.push(...validateEntries(parsed.entries, kind));

    const found = await lookups(db, tournament.id, parsed.entries);
    const entries: EntryPlan[] = [];
    // Seeds already used by entries this import does not touch
    const takenSeeds = new Map<number, string>();
    for (const r of found.registrations) {
      if (r.seed !== null) takenSeeds.set(r.seed, r.id);
    }
    let placesLeft =
      tournament.capacity === null
        ? Infinity
        : tournament.capacity -
          found.registrations.filter((r) => COUNTED_STATUSES.includes(r.status))
            .length;

    for (const entry of parsed.entries) {
      // Wrong kind or no name: already said, and nothing to look up
      if (!entry.name || entry.kind !== kind) continue;
      const plan: EntryPlan = {
        line: entry.line,
        path: entry.path,
        kind: entry.kind,
        name: entry.name,
        tag: entry.tag,
        seed: entry.seed,
        fields: entry.fields,
        action: 'create',
        registration: 'create',
        players: [],
      };
      const here: Where = { line: entry.line, path: entry.path };

      let registration;
      if (entry.kind === 'team') {
        const team = found.teams.get(lower(entry.name));
        if (team) {
          plan.action = 'reuse';
          plan.teamId = team.id;
          // A team its captain runs is theirs to change, not the file's
          if (team.captain?.userId) {
            issues.push({
              ...here,
              field: 'team',
              code: 'team_managed',
              message: `${team.name} is run by its captain: the captain manages its roster`,
              params: { name: team.name },
            });
          }
          registration = found.registrations.find((r) => r.teamId === team.id);
        }
        this.planRoster(entry, plan, team, found, tournament, issues);
      } else {
        const player = found.players.get(lower(entry.name));
        if (player) {
          plan.action = 'reuse';
          plan.playerId = player.id;
          if (player.userId) {
            issues.push({
              ...here,
              field: 'player',
              code: 'player_has_account',
              message: `${player.handle} is a player account: they join a tournament themselves`,
              params: { handle: player.handle },
            });
          }
          registration = found.registrations.find(
            (r) => r.playerId === player.id,
          );
        }
      }

      if (registration) {
        if (WITHDRAWABLE_STATUSES.includes(registration.status)) {
          plan.registration = 'update';
          plan.registrationId = registration.id;
          // Its own seed is free for it to keep
          if (registration.seed !== null) takenSeeds.delete(registration.seed);
        } else {
          issues.push({
            ...here,
            code: 'entry_not_active',
            message: `${entry.name} was withdrawn or refused in this tournament`,
            params: { name: entry.name },
          });
        }
      } else if (placesLeft-- <= 0) {
        issues.push({
          ...here,
          code: 'capacity_exceeded',
          message: 'The tournament has no place left for this entry',
          params: { capacity: tournament.capacity ?? 0 },
        });
      }
      if (entry.seed !== undefined && takenSeeds.has(entry.seed)) {
        issues.push({
          ...here,
          field: 'seed',
          code: 'seed_taken',
          message: `Seed ${entry.seed} is already used in this tournament`,
          params: { seed: entry.seed },
        });
      }
      entries.push(plan);
    }

    const count = (f: (e: EntryPlan) => boolean) => entries.filter(f).length;
    const players = entries.flatMap((e) =>
      e.kind === 'team'
        ? e.players
        : [{ action: e.action } as Pick<PlayerPlan, 'action'>],
    );
    return {
      valid: issues.length === 0,
      issues: sortIssues(issues),
      entries,
      summary: {
        teams: {
          created: count((e) => e.kind === 'team' && e.action === 'create'),
          reused: count((e) => e.kind === 'team' && e.action === 'reuse'),
        },
        players: {
          created: players.filter((p) => p.action === 'create').length,
          reused: players.filter((p) => p.action === 'reuse').length,
        },
        registrations: {
          created: count((e) => e.registration === 'create'),
          updated: count((e) => e.registration === 'update'),
        },
      },
    };
  }

  // The players of a team: who exists, who is already in a team, and
  // whether the roster that results fits the tournament
  private planRoster(
    entry: ImportedEntry,
    plan: EntryPlan,
    team: ReturnType<Lookups['teams']['get']>,
    found: Lookups,
    tournament: {
      teamMinStarters: number;
      teamMaxStarters: number;
      teamMaxSubstitutes: number;
    },
    issues: ImportIssue[],
  ) {
    const members = new Map(
      (team?.members ?? []).map((m) => [m.playerId, m.isSubstitute]),
    );
    let starters = [...members.values()].filter((s) => !s).length;
    let substitutes = members.size - starters;

    for (const p of entry.players) {
      if (!p.handle) continue;
      const player = found.players.get(lower(p.handle));
      const where: Where = { line: p.line, path: p.path };
      const row: PlayerPlan = {
        ...where,
        handle: p.handle,
        substitute: p.substitute,
        role: p.role,
        action: player ? 'reuse' : 'create',
        playerId: player?.id,
        membership: 'join',
      };
      if (player) {
        if (player.userId) {
          issues.push({
            ...where,
            field: 'player',
            code: 'player_has_account',
            message: `${player.handle} is a player account: they join a team themselves`,
            params: { handle: player.handle },
          });
        }
        const current = player.memberships[0];
        if (current && current.teamId === team?.id) {
          row.membership = 'already_member';
          plan.players.push(row);
          continue;
        }
        if (current) {
          issues.push({
            ...where,
            field: 'player',
            code: 'player_in_other_team',
            message: `${player.handle} already belongs to ${current.team.name}`,
            params: { handle: player.handle, team: current.team.name },
          });
        }
      }
      if (p.substitute) substitutes += 1;
      else starters += 1;
      plan.players.push(row);
    }

    const {
      teamMinStarters: min,
      teamMaxStarters: max,
      teamMaxSubstitutes: subs,
    } = tournament;
    const here: Where = { line: entry.line, path: entry.path };
    if (starters < min || starters > max) {
      issues.push({
        ...here,
        field: 'team',
        code: 'roster_starters',
        message: `The roster has ${starters} starter(s): this tournament needs ${min === max ? min : `${min} to ${max}`}`,
        params: { starters, min, max },
      });
    } else if (substitutes > subs) {
      issues.push({
        ...here,
        field: 'team',
        code: 'roster_substitutes',
        message: `The roster has ${substitutes} substitute(s): this tournament allows at most ${subs}`,
        params: { substitutes, max: subs },
      });
    }
  }
}

// What the file names that already exists: teams by name, players by
// handle (any case), and what the tournament already holds
async function lookups(db: Db, tournamentId: string, entries: ImportedEntry[]) {
  const teamNames = entries
    .filter((e) => e.kind === 'team' && e.name)
    .map((e) => lower(e.name));
  const handles = entries
    .flatMap((e) =>
      e.kind === 'team' ? e.players.map((p) => p.handle) : [e.name],
    )
    .filter(Boolean)
    .map(lower);

  const teamIds = teamNames.length
    ? await db.$queryRaw<
        { id: string }[]
      >`SELECT id FROM team WHERE lower(name) = ANY(${teamNames}::text[])`
    : [];
  const playerIds = handles.length
    ? await db.$queryRaw<
        { id: string }[]
      >`SELECT id FROM player WHERE lower(handle) = ANY(${handles}::text[])`
    : [];
  const [teams, players, registrations] = await Promise.all([
    db.team.findMany({
      where: { id: { in: teamIds.map((t) => t.id) } },
      include: {
        captain: { select: { userId: true } },
        members: {
          where: { leftOn: null },
          select: { playerId: true, isSubstitute: true },
        },
      },
    }),
    db.player.findMany({
      where: { id: { in: playerIds.map((p) => p.id) } },
      include: {
        memberships: {
          where: { leftOn: null },
          include: { team: { select: { id: true, name: true } } },
        },
      },
    }),
    db.registration.findMany({
      where: { tournamentId },
      select: {
        id: true,
        teamId: true,
        playerId: true,
        status: true,
        seed: true,
      },
    }),
  ]);
  return {
    teams: new Map(teams.map((t) => [lower(t.name), t])),
    players: new Map(players.map((p) => [lower(p.handle), p])),
    registrations,
  };
}

type Lookups = Awaited<ReturnType<typeof lookups>>;
