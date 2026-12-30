import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { fieldException } from '../common/validation-errors.js';
import {
  matchScore,
  roundsWinner,
  type RoundScores,
} from '../engine/result.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { BracketRecomputeService } from './bracket-recompute.service.js';
import { BracketService } from './bracket.service.js';
import { RecordResultDto } from './dto/record-result.dto.js';
import {
  checkRounds,
  roundStatRows,
  statValue,
  type Roster,
  type StatDefinition,
} from './result-rounds.js';
import { TournamentEventsService } from './tournament-events.service.js';

type Tx = Prisma.TransactionClient;

const teamName = { team: { select: { name: true } } } as const;

// A registration with who can play for it: the team's members (past ones
// too, since a correction may name a player who has left), or the player
// of a solo registration
const entrantFields = {
  player: { select: { id: true, handle: true } },
  team: {
    select: {
      name: true,
      members: {
        orderBy: { joinedOn: 'asc' },
        select: {
          leftOn: true,
          player: { select: { id: true, handle: true } },
        },
      },
    },
  },
} as const;

const statColumns = {
  statId: true,
  slotPosition: true,
  playerId: true,
  numberValue: true,
  choiceValue: true,
  playerValueId: true,
} as const;

const statDefinition = {
  id: true,
  name: true,
  type: true,
  scope: true,
  options: true,
  hidden: true,
} as const;

type Entrant = {
  player: { id: string; handle: string } | null;
  team: {
    name: string;
    members: { leftOn: Date | null; player: { id: string; handle: string } }[];
  } | null;
};

type SavedStat = {
  statId: string;
  slotPosition: number | null;
  playerId: string | null;
  numberValue: number | null;
  choiceValue: string | null;
  playerValueId: string | null;
};

// Who may be named in the match's statistics: each team's current
// members, plus past members the current result already names
function rosterOf(
  slots: {
    position: number;
    assignment: { registration: Entrant | null } | null;
  }[],
  rounds: { stats: SavedStat[] }[],
): Roster {
  const named = new Set(
    rounds.flatMap((r) =>
      r.stats.flatMap((v) => [v.playerId, v.playerValueId]),
    ),
  );
  const roster: Roster = new Map();
  for (const slot of slots) {
    const registration = slot.assignment?.registration;
    const players = registration?.team
      ? registration.team.members
          .filter((m) => m.leftOn === null || named.has(m.player.id))
          .map((m) => m.player)
      : registration?.player
        ? [registration.player]
        : [];
    for (const player of players) {
      roster.set(player.id, {
        handle: player.handle,
        slot: slot.position as 1 | 2,
      });
    }
  }
  return roster;
}

const scoreOf = (
  round: { scores: { slotPosition: number; score: number }[] },
  slot: number,
) => round.scores.find((s) => s.slotPosition === slot)?.score ?? 0;

@Injectable()
export class MatchResultsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly recompute: BracketRecomputeService,
    private readonly bracket: BracketService,
    private readonly events: TournamentEventsService,
  ) {}

  // Saves the raw result and moves the winner forward, in one transaction.
  // A match that already has a result gets a new version with a reason:
  // the earlier ones stay, append-only. Returns the updated bracket.
  async record(matchId: string, dto: RecordResultDto, user: AuthUser) {
    const match = await this.prisma.match.findUnique({
      where: { id: matchId },
      select: {
        stage: {
          select: {
            tournamentId: true,
            format: true,
            position: true,
            tournament: { select: { gameId: true } },
          },
        },
      },
    });
    if (!match) throw new NotFoundException(`No match ${matchId}`);
    const { tournamentId, format, position } = match.stage;
    this.precheck(format, dto);

    const version = await this.prisma.$transaction(async (tx) => {
      // Read under the lock, so the checks still hold when the result is saved
      await this.recompute.lock(tx, tournamentId);
      return this.saveResult(tx, matchId, dto, user, {
        tournamentId,
        gameId: match.stage.tournament.gameId,
      });
    });
    // Committed: everyone watching refetches the result, the bracket and
    // the ranking (ticket #52)
    this.events.publish(tournamentId, version, [
      { type: 'match-result', data: { matchId } },
      { type: 'bracket' },
      { type: 'leaderboard' },
    ]);
    // The stage of the match, even when it completes it
    return this.bracket.get(tournamentId, user, position);
  }

  // The same write, for several results in one transaction (the import
  // of a results file or of a tournament): the caller holds the
  // tournament's lock and decides when to publish. `sourceId` says where an
  // imported result comes from. Returns the audit entry of the result.
  async recordWithin(
    tx: Tx,
    matchId: string,
    dto: RecordResultDto,
    user: AuthUser,
    sourceId?: string,
  ) {
    const match = await tx.match.findUnique({
      where: { id: matchId },
      select: {
        stage: {
          select: {
            tournamentId: true,
            format: true,
            tournament: { select: { gameId: true } },
          },
        },
      },
    });
    if (!match) throw new NotFoundException(`No match ${matchId}`);
    this.precheck(match.stage.format, dto);
    return this.saveResult(tx, matchId, dto, user, {
      tournamentId: match.stage.tournamentId,
      gameId: match.stage.tournament.gameId,
      sourceId,
    });
  }

  // What can be said about the score before looking at the match
  private precheck(format: string, dto: RecordResultDto) {
    const [first, second] = dto.scores;
    if (format === 'ffa') {
      throw new ConflictException(
        'This match is an FFA lobby: enter its placements with POST /matches/:id/placements',
      );
    }
    const winner = roundsWinner([[first, second]]);
    if (winner === null && format !== 'round_robin') {
      throw fieldException(
        'scores',
        'A match cannot end in a tie: enter the score that decided it',
      );
    }
    // A round robin match can end in a draw: no winner to declare
    if (winner === null && dto.winnerSlot !== null) {
      throw fieldException(
        'winnerSlot',
        'winnerSlot must be null for a draw: the scores are level',
      );
    }
    if (winner !== null && winner !== dto.winnerSlot) {
      throw fieldException(
        'winnerSlot',
        'winnerSlot must be the slot with the higher score',
      );
    }
  }

  // Saves the raw result, its audit entry and the recomputed bracket, under
  // the tournament's lock. Returns the id of the audit entry.
  private async saveResult(
    tx: Tx,
    matchId: string,
    dto: RecordResultDto,
    user: AuthUser,
    {
      tournamentId,
      gameId,
      sourceId,
    }: { tournamentId: string; gameId: string; sourceId?: string },
  ) {
    const [first, second] = dto.scores;
    const current = await tx.match.findUniqueOrThrow({
      where: { id: matchId },
      select: {
        label: true,
        bestOf: true,
        outcome: { select: { state: true } },
        results: {
          orderBy: { version: 'desc' },
          take: 1,
          select: {
            id: true,
            version: true,
            declaredWinnerSlot: true,
            rounds: {
              orderBy: { number: 'asc' },
              select: {
                scores: { select: { slotPosition: true, score: true } },
                stats: { select: statColumns },
              },
            },
            entrants: {
              orderBy: { slotPosition: 'asc' },
              select: { registration: { select: teamName } },
            },
          },
        },
        slots: {
          orderBy: { position: 'asc' },
          select: {
            position: true,
            assignment: {
              include: { registration: { select: entrantFields } },
            },
          },
        },
      },
    });
    const assignments = current.slots.map((s) => s.assignment);
    if (current.outcome?.state === 'skipped') {
      throw new ConflictException(
        `${current.label} is not played: the winners bracket side won the grand final`,
      );
    }
    if (assignments.some((a) => a?.state === 'bye')) {
      throw new ConflictException(
        `${current.label} has a bye: there is no result to enter`,
      );
    }
    const previous = current.results[0];
    if (previous && !dto.reason) {
      throw fieldException(
        'reason',
        `reason is required to correct ${current.label}: say why the result changes`,
      );
    }
    if (assignments.some((a) => a?.state !== 'assigned')) {
      throw new ConflictException(
        `${current.label} cannot be played yet: both teams are not known`,
      );
    }
    // A best-of is entered as games won: the winner wins the majority
    if (current.bestOf > 1) {
      const needed = Math.ceil(current.bestOf / 2);
      if (Math.max(first, second) !== needed || first === second) {
        throw fieldException(
          'scores',
          `${current.label} is a best of ${current.bestOf}: enter the games won, the winner has ${needed}`,
        );
      }
    }

    // The detail round by round, with the game's statistics (#74). A
    // correction may keep a statistic hidden since the previous version.
    const rounds = dto.rounds
      ? await this.roundsToSave(tx, {
          dto,
          label: current.label,
          bestOf: current.bestOf,
          gameId: gameId,
          roster: rosterOf(current.slots, previous?.rounds ?? []),
          kept: new Set(
            previous?.rounds.flatMap((r) => r.stats.map((v) => v.statId)),
          ),
        })
      : // Without detail, the score is saved as one round, as before
        [
          {
            number: 1,
            scores: {
              create: [
                { slotPosition: 1, score: first },
                { slotPosition: 2, score: second },
              ],
            },
          },
        ];

    // The reported teams are stored with the result (section 6.4)
    await tx.matchResult.create({
      data: {
        matchId,
        version: (previous?.version ?? 0) + 1,
        supersedesId: previous?.id,
        reason: dto.reason,
        sourceId,
        outcomeKind: 'played',
        declaredWinnerSlot: dto.winnerSlot,
        reportedById: user.id,
        entrants: {
          create: current.slots.map((slot) => ({
            slotPosition: slot.position,
            registrationId: slot.assignment!.registrationId!,
          })),
        },
        rounds: { create: rounds },
      },
    });
    // Who changed what, when and why (ticket #51): a copy of the values,
    // so the log stays readable whatever changes later
    const entry = await tx.scoreAuditLog.create({
      data: {
        tournamentId,
        matchId,
        actorUserId: user.id,
        action: previous ? 'result_corrected' : 'result_recorded',
        oldValue: previous
          ? {
              version: previous.version,
              scores: matchScore(
                previous.rounds.map((round): RoundScores => [
                  scoreOf(round, 1),
                  scoreOf(round, 2),
                ]),
              ),
              winnerSlot: previous.declaredWinnerSlot,
              teams: previous.entrants.map(
                (e) => e.registration.team?.name ?? null,
              ),
            }
          : undefined,
        newValue: {
          version: (previous?.version ?? 0) + 1,
          scores: [first, second],
          ...(dto.rounds && {
            rounds: dto.rounds.map((r) => r.scores),
            stats: dto.rounds.reduce((n, r) => n + (r.stats?.length ?? 0), 0),
          }),
          winnerSlot: dto.winnerSlot,
          teams: current.slots.map(
            (s) => s.assignment?.registration?.team?.name ?? null,
          ),
        },
        reason: dto.reason,
      },
    });
    await this.recompute.recompute(tx, tournamentId);
    return entry.id;
  }

  // What the result form needs: the game's statistics, who plays, and the
  // current result round by round to start a correction from. A hidden
  // statistic is listed only when the current result has values for it.
  async sheet(matchId: string) {
    const match = await this.prisma.match.findUnique({
      where: { id: matchId },
      select: {
        label: true,
        bestOf: true,
        stage: {
          select: {
            tournament: {
              select: { game: { select: { id: true, name: true } } },
            },
          },
        },
        results: {
          orderBy: { version: 'desc' },
          take: 1,
          select: {
            version: true,
            declaredWinnerSlot: true,
            rounds: {
              orderBy: { number: 'asc' },
              select: {
                scores: { select: { slotPosition: true, score: true } },
                stats: { select: statColumns },
              },
            },
          },
        },
        slots: {
          orderBy: { position: 'asc' },
          select: {
            position: true,
            assignment: {
              select: { registration: { select: entrantFields } },
            },
          },
        },
      },
    });
    if (!match) throw new NotFoundException(`No match ${matchId}`);
    const { game } = match.stage.tournament;
    const current = match.results[0];
    const used = [
      ...new Set(current?.rounds.flatMap((r) => r.stats.map((v) => v.statId))),
    ];
    const stats = await this.prisma.gameStat.findMany({
      where: { gameId: game.id, OR: [{ hidden: false }, { id: { in: used } }] },
      orderBy: { position: 'asc' },
      select: statDefinition,
    });
    const roster = [...rosterOf(match.slots, current?.rounds ?? [])];
    return {
      matchId,
      label: match.label,
      bestOf: match.bestOf,
      game,
      stats,
      teams: match.slots.map((slot) => {
        const registration = slot.assignment?.registration;
        return {
          slot: slot.position,
          name:
            registration?.team?.name ?? registration?.player?.handle ?? null,
          players: roster
            .filter(([, p]) => p.slot === slot.position)
            .map(([id, p]) => ({ id, handle: p.handle })),
        };
      }),
      result: current
        ? {
            version: current.version,
            winnerSlot: current.declaredWinnerSlot,
            rounds: current.rounds.map((round) => ({
              scores: [scoreOf(round, 1), scoreOf(round, 2)],
              stats: round.stats.map(statValue),
            })),
          }
        : null,
    };
  }

  // The rounds of a detailed result, checked against the score and the
  // game's statistics, ready to create with the result
  private async roundsToSave(
    db: Db,
    input: {
      dto: RecordResultDto;
      label: string;
      bestOf: number;
      gameId: string;
      roster: Roster;
      kept: Set<string>;
    },
  ) {
    const rounds = input.dto.rounds ?? [];
    const [first, second] = input.dto.scores;
    checkRounds(rounds, [first, second], input.bestOf, input.label);
    const definitions = await db.gameStat.findMany({
      where: { gameId: input.gameId },
      select: statDefinition,
    });
    const stats = new Map(
      definitions.map((stat): [string, StatDefinition] => [stat.id, stat]),
    );
    return rounds.map((round, i) => ({
      number: i + 1,
      scores: {
        create: [
          { slotPosition: 1, score: round.scores[0] },
          { slotPosition: 2, score: round.scores[1] },
        ],
      },
      stats: {
        create: roundStatRows(
          i,
          round.stats ?? [],
          stats,
          input.roster,
          input.kept,
        ),
      },
    }));
  }
}

type Db = Pick<PrismaService, 'gameStat'>;
