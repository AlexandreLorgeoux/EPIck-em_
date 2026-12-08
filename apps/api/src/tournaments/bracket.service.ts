import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomInt } from 'node:crypto';
import type { AuthUser } from '../auth/auth-user.js';
import { fieldException } from '../common/validation-errors.js';
import { matchScore, type RoundScores } from '../engine/result.js';
import { planDoubleElimination } from '../engine/double-elimination.js';
import {
  DEFAULT_POINTS,
  planRoundRobin,
  snakeGroups,
  type PointsScale,
} from '../engine/round-robin.js';
import {
  matchKey,
  planSingleElimination,
  type PlannedMatch,
} from '../engine/single-elimination.js';
import {
  autoPlacements,
  planFinalStage,
  plannedMatches,
  stageComplete,
  type Placement,
} from '../engine/stages.js';
import {
  DEFAULT_PLACEMENT_POINTS,
  lobbyCount,
  MAX_LOBBY,
  placementPoints,
  planLobbies,
  type Cut,
  roundSizes,
  type FfaLobby,
} from '../engine/ffa.js';
import {
  defaultSwissRounds,
  maxSwissRounds,
  pairSwiss,
  planSwissRound,
} from '../engine/swiss.js';
import type { Prisma } from '../generated/prisma/client.js';
import { predictionLock } from '../predictions/prediction-lock.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { BracketRecomputeService } from './bracket-recompute.service.js';
import {
  BRACKET_FORMATS,
  GenerateBracketDto,
  type FinalStageDto,
} from './dto/generate-bracket.dto.js';
import { ACTIVE_REGISTRATION } from './tournament-teams.service.js';
import { TournamentsService } from './tournaments.service.js';

// Fisher-Yates with a cryptographic random source: every order is equally
// likely and nobody can predict the draw
function shuffle<T>(items: T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

type Tx = Prisma.TransactionClient;

const STAGE_NAMES = {
  single_elim: 'Bracket',
  double_elim: 'Bracket',
  round_robin: 'Poules',
  swiss: 'Suisse',
  ffa: 'FFA',
} as const;
// FFA: rounds when the admin does not say, and at most
const DEFAULT_FFA_ROUNDS = 3;
const MAX_FFA_ROUNDS = 20;
const FINAL_STAGE_NAME = 'Phase finale';

const FEEDER_KIND = {
  seed: 'seed',
  bye: 'bye',
  winner: 'match_winner',
  loser: 'match_loser',
  rank: 'stage_rank',
} as const;

@Injectable()
export class BracketService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tournaments: TournamentsService,
    private readonly recompute: BracketRecomputeService,
  ) {}

  // Builds the bracket (single or double elimination), the groups of a
  // round robin, the first round of a Swiss or FFA stage, and the final bracket
  // that may follow them, then starts the tournament, in one transaction:
  // either all of it is saved, or nothing
  async generate(tournamentId: string, dto: GenerateBracketDto) {
    await this.tournaments.getDraft(tournamentId, 'started');
    const registrations = await this.prisma.registration.findMany({
      where: { tournamentId, ...ACTIVE_REGISTRATION },
      select: { id: true, seed: true, teamId: true },
    });
    if (registrations.length < 2) {
      throw new ConflictException(
        `A bracket needs at least 2 teams: this tournament has ${registrations.length}`,
      );
    }
    const ordered =
      dto.seeding === 'auto'
        ? shuffle(registrations)
        : this.manualOrder(registrations);

    const format = dto.format ?? 'single_elim';
    const grandFinalReset = dto.grandFinalReset ?? true;
    const points: PointsScale = dto.points ?? DEFAULT_POINTS;
    const bySeed = new Map(ordered.map((r, i) => [i + 1, r.id]));
    const rounds =
      format === 'swiss' ? this.swissRounds(ordered.length, dto) : 0;
    const ffa = format === 'ffa' ? this.ffaSettings(ordered.length, dto) : null;
    // Round robin: the seeds of each group, best first. A Swiss or FFA
    // stage is one group with everybody.
    const groups =
      format === 'round_robin'
        ? this.groupsOf(ordered, dto)
        : format === 'swiss' || format === 'ffa'
          ? [[...bySeed.keys()]]
          : [];
    // FFA: the lobbies of round 1, by seed
    const lobbies = ffa
      ? planLobbies([...bySeed.keys()], ffa.lobbySize, 1, 1)
      : [];
    const plan =
      format === 'round_robin'
        ? planRoundRobin(groups).matches
        : format === 'swiss'
          ? this.firstSwissRound(ordered.length)
          : format === 'double_elim'
            ? planDoubleElimination(ordered.length, { grandFinalReset })
            : format === 'ffa'
              ? []
              : planSingleElimination(ordered.length);
    // Swiss: every round is planned now to number the final's matches
    const firstStageMatches =
      format === 'swiss'
        ? rounds * Math.floor(ordered.length / 2)
        : plan.length;
    const final = dto.finalStage
      ? this.finalStage(dto.finalStage, format, groups, firstStageMatches)
      : null;

    await this.prisma.$transaction(async (tx) => {
      for (const [seed, id] of bySeed) {
        await tx.registration.update({ where: { id }, data: { seed } });
      }
      const stage = await tx.stage.create({
        data: {
          tournamentId,
          position: 1,
          name: STAGE_NAMES[format],
          format,
          seedingMode: dto.seeding,
          advanceCount: final?.placements.length ?? null,
          params:
            format === 'double_elim'
              ? { grandFinalReset }
              : format === 'round_robin'
                ? { points: { ...points } }
                : format === 'swiss'
                  ? { rounds }
                  : (ffa ?? {}),
        },
      });
      // Groups "A", "B"... and who plays in each, frozen from now on
      const pools = await tx.pool.createManyAndReturn({
        data: groups.map((_, i) => ({
          stageId: stage.id,
          name: String.fromCharCode(65 + i),
          position: i + 1,
        })),
        select: { id: true, position: true },
      });
      const poolId = (group: number | undefined) =>
        group === undefined
          ? null
          : pools.find((p) => p.position === group + 1)!.id;
      await tx.poolMember.createMany({
        data: groups.flatMap((seeds, group) =>
          seeds.map((seed, i) => ({
            poolId: poolId(group)!,
            registrationId: bySeed.get(seed)!,
            position: i + 1,
            assignedBy:
              dto.groupDraw === 'manual'
                ? ('manual' as const)
                : ('auto' as const),
          })),
        ),
      });
      await this.saveMatches(tx, stage.id, plan, dto.bestOf ?? 1, poolId);
      if (ffa) await this.saveLobbies(tx, stage.id, poolId(0)!, lobbies);
      if (final) {
        const finalStage = await tx.stage.create({
          data: {
            tournamentId,
            position: 2,
            name: FINAL_STAGE_NAME,
            format: final.format,
            seedingMode: final.seeding,
            params:
              final.format === 'double_elim'
                ? { grandFinalReset: final.grandFinalReset }
                : {},
          },
        });
        await this.saveMatches(
          tx,
          finalStage.id,
          final.plan,
          final.bestOf,
          () => null,
          { stageId: stage.id, poolId: (group) => poolId(group - 1)! },
        );
      }
      // First run of layer 1: places the seeds and sends byes through
      await this.recompute.recompute(tx, tournamentId);

      await tx.tournament.update({
        where: { id: tournamentId },
        data: { lifecycle: 'published' },
      });
    });
    return this.get(tournamentId, { id: '', role: 'admin' }, 1);
  }

  // Saves the matches of a stage and the slots that feed them. A final
  // stage's first round is fed by ranks in the groups of `ranksFrom`.
  private async saveMatches(
    tx: Tx,
    stageId: string,
    plan: PlannedMatch[],
    bestOf: number,
    poolId: (group: number | undefined) => string | null,
    ranksFrom?: { stageId: string; poolId: (group: number) => string },
  ) {
    const matches = await tx.match.createManyAndReturn({
      data: plan.map((m) => ({
        stageId,
        poolId: poolId(m.group),
        bracket: m.bracket,
        bracketRound: m.round,
        position: m.position,
        label: m.label,
        bestOf,
      })),
      select: { id: true, bracket: true, bracketRound: true, position: true },
    });
    const matchId = new Map(
      matches.map((m) => [
        matchKey(m.bracketRound, m.position, m.bracket),
        m.id,
      ]),
    );
    await tx.matchSlot.createMany({
      data: plan.flatMap((m) =>
        m.slots.map((feeder, i) => ({
          matchId: matchId.get(m.key)!,
          position: i + 1,
          feederKind: FEEDER_KIND[feeder.kind],
          seedNumber: feeder.kind === 'seed' ? feeder.seed : null,
          feederMatchId:
            feeder.kind === 'winner' || feeder.kind === 'loser'
              ? matchId.get(feeder.match)!
              : null,
          ...(feeder.kind === 'rank' && ranksFrom
            ? {
                feederStageId: ranksFrom.stageId,
                feederPoolId: ranksFrom.poolId(feeder.group),
                feederRank: feeder.rank,
              }
            : {}),
        })),
      ),
    });
  }

  // Saves the lobbies of an FFA round, one slot per seed. A lobby is one
  // game, ranked by placement: no best-of.
  async saveLobbies(
    tx: Prisma.TransactionClient,
    stageId: string,
    poolId: string,
    lobbies: FfaLobby[],
  ) {
    const matches = await tx.match.createManyAndReturn({
      data: lobbies.map((lobby) => ({
        stageId,
        poolId,
        bracketRound: lobby.round,
        position: lobby.position,
        label: lobby.label,
        bestOf: 1,
      })),
      select: { id: true, position: true },
    });
    await tx.matchSlot.createMany({
      data: lobbies.flatMap((lobby) =>
        lobby.seeds.map((seed, i) => ({
          matchId: matches.find((m) => m.position === lobby.position)!.id,
          position: i + 1,
          feederKind: 'seed' as const,
          seedNumber: seed,
        })),
      ),
    });
  }

  // Rounds, lobby size, placement points and cuts of an FFA stage, and how
  // many lobbies it plays in all, so its end is known before the last round
  private ffaSettings(teams: number, dto: GenerateBracketDto) {
    const rounds = dto.rounds ?? DEFAULT_FFA_ROUNDS;
    if (rounds > MAX_FFA_ROUNDS) {
      throw fieldException(
        'rounds',
        `An FFA stage plays ${MAX_FFA_ROUNDS} rounds at most`,
      );
    }
    const points = dto.placementPoints ?? DEFAULT_PLACEMENT_POINTS;
    if (points.some((p, i) => i > 0 && p > points[i - 1])) {
      throw fieldException(
        'placementPoints',
        'placementPoints must never grow: a place is worth at least as many points as the next one',
      );
    }
    const cuts = [...(dto.cuts ?? [])]
      .map(({ afterRound, keep }) => ({ afterRound, keep }))
      .sort((a, b) => a.afterRound - b.afterRound);
    let playing = teams;
    cuts.forEach((cut, i) => {
      if (
        cut.afterRound >= rounds ||
        cuts[i - 1]?.afterRound === cut.afterRound
      ) {
        throw fieldException(
          'cuts',
          `Each cut comes after a different round, before the last one (round ${rounds})`,
        );
      }
      if (cut.keep >= playing) {
        throw fieldException(
          'cuts',
          `The cut after round ${cut.afterRound} must keep fewer than the ${playing} teams playing it`,
        );
      }
      playing = cut.keep;
    });
    const lobbySize = dto.lobbySize ?? MAX_LOBBY;
    return {
      rounds,
      lobbySize,
      points: [...points],
      cuts,
      lobbies: roundSizes(teams, rounds, cuts).reduce(
        (sum, playing) => sum + lobbyCount(playing, lobbySize),
        0,
      ),
    };
  }

  // The bracket after a round robin or Swiss stage: who goes through, in
  // seed order, and its matches, numbered after the first stage's
  private finalStage(
    dto: FinalStageDto,
    format: (typeof BRACKET_FORMATS)[number],
    groups: number[][],
    firstStageMatches: number,
  ) {
    if (format !== 'round_robin' && format !== 'swiss') {
      throw fieldException(
        'finalStage',
        'Only a round robin or a Swiss stage can lead to a final bracket: their standings say who goes through',
      );
    }
    const placements =
      dto.seeding === 'manual'
        ? this.manualPlacements(dto, groups)
        : this.autoPlacements(dto, groups);
    const grandFinalReset = dto.grandFinalReset ?? true;
    const base =
      dto.format === 'double_elim'
        ? planDoubleElimination(placements.length, { grandFinalReset })
        : planSingleElimination(placements.length);
    return {
      format: dto.format,
      seeding: dto.seeding,
      bestOf: dto.bestOf ?? 1,
      grandFinalReset,
      placements,
      plan: planFinalStage(base, placements, firstStageMatches + 1),
    };
  }

  // The first perGroup of every group
  private autoPlacements(dto: FinalStageDto, groups: number[][]) {
    const perGroup = dto.perGroup ?? 2;
    const smallest = Math.min(...groups.map((g) => g.length));
    if (perGroup > smallest) {
      throw fieldException(
        'finalStage.perGroup',
        `${perGroup} teams per group cannot go through: the smallest group has ${smallest} teams`,
      );
    }
    if (perGroup * groups.length < 2) {
      throw fieldException(
        'finalStage.perGroup',
        'At least 2 teams must go through to play a final bracket',
      );
    }
    return autoPlacements(groups.length, perGroup);
  }

  // As the admin listed them: each a rank inside a group, once
  private manualPlacements(dto: FinalStageDto, groups: number[][]) {
    const placements: Placement[] = (dto.placements ?? []).map((p) => ({
      group: p.group.charCodeAt(0) - 64,
      rank: p.rank,
    }));
    const keys = placements.map((p) => `${p.group}:${p.rank}`);
    const valid =
      placements.length >= 2 &&
      new Set(keys).size === keys.length &&
      placements.every(
        (p) => p.group <= groups.length && p.rank <= groups[p.group - 1].length,
      );
    if (!valid) {
      const letters = groups.map((_, i) => String.fromCharCode(65 + i));
      throw fieldException(
        'finalStage.placements',
        `placements must list at least 2 different ranks, each in group ${letters.join(', ')} and within its number of teams`,
      );
    }
    return placements;
  }

  // One stage of the bracket, the one being played when `position` is
  // left out, with the list of all stages to move between them
  async get(tournamentId: string, user?: AuthUser, position?: number) {
    // Same visibility as the tournament itself
    await this.tournaments.findOne(tournamentId, user);
    const stages = await this.stages(tournamentId);
    if (!stages.length) {
      throw new NotFoundException('This tournament has no bracket yet');
    }
    const chosen =
      position === undefined
        ? (stages.find((s) => s.state !== 'complete') ?? stages.at(-1)!)
        : stages.find((s) => s.position === position);
    if (!chosen) {
      throw new NotFoundException(
        `This tournament has no stage ${position}: it has ${stages.length}`,
      );
    }
    const stage = await this.prisma.stage.findUniqueOrThrow({
      where: { id: chosen.id },
      include: {
        matches: {
          // Winners bracket, then losers bracket, then grand final
          orderBy: [
            { bracket: 'asc' },
            { bracketRound: 'asc' },
            { position: 'asc' },
          ],
          include: {
            _count: { select: { results: true } },
            pool: { select: { id: true, name: true } },
            outcome: {
              include: {
                result: {
                  select: {
                    rounds: {
                      orderBy: { number: 'asc' },
                      select: {
                        scores: {
                          select: {
                            slotPosition: true,
                            score: true,
                            placement: true,
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
            slots: {
              orderBy: { position: 'asc' },
              include: {
                feederPool: { select: { name: true } },
                feederStage: { select: { position: true, name: true } },
                assignment: {
                  include: {
                    registration: {
                      select: {
                        seed: true,
                        team: { select: { id: true, name: true, tag: true } },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    // Where each match sends its winner and its loser, read from the
    // slots it feeds; the first one, for a winner feeding a grand final
    // and its reset
    const byId = new Map(stage.matches.map((m) => [m.id, m]));
    const sentTo = new Map<string, { winner?: string; loser?: string }>();
    for (const match of stage.matches) {
      for (const slot of match.slots) {
        if (!slot.feederMatchId) continue;
        const to = sentTo.get(slot.feederMatchId) ?? {};
        const side = slot.feederKind === 'match_loser' ? 'loser' : 'winner';
        to[side] ??= match.id;
        sentTo.set(slot.feederMatchId, to);
      }
    }
    const ref = (id: string | null | undefined) =>
      id ? { id, label: byId.get(id)!.label } : null;

    const now = new Date();
    const rounds = new Map<
      string,
      { bracket: string; round: number; matches: unknown[] }
    >();
    // FFA: what each placement is worth
    const ffa =
      stage.format === 'ffa'
        ? (stage.params as unknown as {
            rounds: number;
            lobbySize: number;
            points: number[];
            cuts: Cut[];
          })
        : null;
    for (const match of stage.matches) {
      const winner = match.outcome?.winnerRegistrationId ?? null;
      const result = match.outcome?.result;
      // An FFA lobby has placements, one round, not a duel's score
      const placementOf = (slot: number) =>
        ffa && result
          ? (result.rounds[0]?.scores.find((s) => s.slotPosition === slot)
              ?.placement ?? null)
          : null;
      const score =
        result && !ffa
          ? matchScore(
              result.rounds.map(
                (round): RoundScores =>
                  [1, 2].map(
                    (slot) =>
                      round.scores.find((s) => s.slotPosition === slot)
                        ?.score ?? 0,
                  ) as [number, number],
              ),
            )
          : null;
      const roundKey = `${match.bracket}:${match.bracketRound}`;
      const round = rounds.get(roundKey) ?? {
        bracket: match.bracket,
        round: match.bracketRound,
        matches: [],
      };
      round.matches.push({
        id: match.id,
        label: match.label,
        position: match.position,
        bestOf: match.bestOf,
        // The group of a round robin match, null otherwise: a Swiss
        // stage's only group is everybody
        group: stage.format === 'round_robin' ? match.pool : null,
        state: match.outcome?.state ?? 'pending',
        // Where the winner and the loser play next; null when they do not
        winnerTo: ref(sentTo.get(match.id)?.winner),
        loserTo: ref(sentTo.get(match.id)?.loser),
        // A bye is decided without a result: only played matches have one
        hasResult: match.outcome?.resultId != null,
        // Planned start, in UTC; null until an admin sets it
        scheduledAt: match.scheduledAt,
        // Why the match takes no prediction (server clock), null while open
        predictionLock: predictionLock(
          {
            scheduledAt: match.scheduledAt,
            played: match._count.results > 0,
            slots: match.slots.map((s) => s.assignment?.state ?? 'open'),
          },
          now,
        ),
        slots: match.slots.map((slot) => {
          const registration = slot.assignment?.registration;
          return {
            position: slot.position,
            state: slot.assignment?.state ?? 'open',
            seed: registration?.seed ?? null,
            team: registration?.team ?? null,
            score: score ? score[slot.position - 1] : null,
            // FFA: the place in the lobby and the points it is worth
            placement: placementOf(slot.position),
            points:
              ffa && placementOf(slot.position) !== null
                ? placementPoints(ffa.points, placementOf(slot.position)!)
                : null,
            winner: Boolean(
              winner && slot.assignment?.registrationId === winner,
            ),
            // The match whose winner or loser takes this slot, or the rank
            // in a group of the stage before; null for a seed or a bye
            from:
              slot.feederKind === 'match_winner' ||
              slot.feederKind === 'match_loser'
                ? {
                    kind:
                      slot.feederKind === 'match_winner' ? 'winner' : 'loser',
                    match: ref(slot.feederMatchId),
                  }
                : slot.feederKind === 'stage_rank'
                  ? {
                      kind: 'rank',
                      stage: slot.feederStage,
                      // Null after a Swiss stage: its one group is everybody
                      group:
                        stages.find(
                          (s) => s.position === slot.feederStage!.position,
                        )!.format === 'round_robin'
                          ? slot.feederPool!.name
                          : null,
                      rank: slot.feederRank,
                    }
                  : null,
          };
        }),
      });
      rounds.set(roundKey, round);
    }
    return {
      stage: {
        id: stage.id,
        position: stage.position,
        name: stage.name,
        format: stage.format,
        seeding: stage.seedingMode,
        // Points of a round robin match, null for other formats
        points:
          stage.format === 'round_robin'
            ? ((stage.params as { points?: PointsScale }).points ??
              DEFAULT_POINTS)
            : null,
        // Rounds a Swiss stage plays in all, null for other formats: they
        // are paired one at a time, so fewer may be listed
        swissRounds:
          stage.format === 'swiss'
            ? (stage.params as { rounds: number }).rounds
            : null,
        // FFA settings, null for other formats: rounds are made one at a
        // time, so fewer may be listed
        ffa: ffa && {
          rounds: ffa.rounds,
          lobbySize: ffa.lobbySize,
          points: ffa.points,
          cuts: ffa.cuts,
        },
      },
      rounds: [...rounds.values()],
      groups: await this.groups(stage.id, stage.matches),
      // Every stage in play order: waiting until the one before is complete
      stages: stages.map((s) => ({
        position: s.position,
        name: s.name,
        format: s.format,
        state: s.state,
      })),
    };
  }

  // The stages of a tournament and where each one stands
  private async stages(tournamentId: string) {
    const rows = await this.prisma.stage.findMany({
      where: { tournamentId, format: { in: [...BRACKET_FORMATS] } },
      orderBy: { position: 'asc' },
      select: {
        id: true,
        position: true,
        name: true,
        format: true,
        params: true,
        matches: { select: { outcome: { select: { state: true } } } },
        pools: { select: { _count: { select: { members: true } } } },
      },
    });
    let before = true;
    return rows.map((row) => {
      const complete = stageComplete(
        row.matches.map((m) => m.outcome?.state ?? 'pending'),
        plannedMatches(
          row,
          row.matches.length,
          row.pools.reduce((sum, p) => sum + p._count.members, 0),
        ),
      );
      const state = !before ? 'waiting' : complete ? 'complete' : 'running';
      before = complete;
      return {
        id: row.id,
        position: row.position,
        name: row.name,
        format: row.format,
        state,
      };
    });
  }

  // Groups of a round robin stage with their standings, and who rests in
  // each round (a bye, in a Swiss stage); empty for other formats
  private async groups(
    stageId: string,
    matches: {
      poolId: string | null;
      bracketRound: number;
      slots: { assignment: { registrationId: string | null } | null }[];
    }[],
  ) {
    const team = { select: { id: true, name: true, tag: true } };
    const pools = await this.prisma.pool.findMany({
      where: { stageId },
      orderBy: { position: 'asc' },
      select: {
        id: true,
        name: true,
        members: {
          orderBy: { position: 'asc' },
          select: { registrationId: true, registration: { select: { team } } },
        },
        standings: {
          orderBy: { rank: 'asc' },
          include: { registration: { select: { team } } },
        },
        rankFeeders: { select: { feederRank: true } },
      },
    });
    return pools.map((pool) => {
      const ofPool = matches.filter((m) => m.poolId === pool.id);
      const rounds = [...new Set(ofPool.map((m) => m.bracketRound))].sort(
        (a, b) => a - b,
      );
      return {
        id: pool.id,
        name: pool.name,
        // Ranks that go through to the next stage, best first
        qualifying: [
          ...new Set(pool.rankFeeders.map((f) => f.feederRank!)),
        ].sort((a, b) => a - b),
        standings: pool.standings.map((row) => ({
          rank: row.rank,
          team: row.registration.team,
          played: row.played,
          wins: row.wins,
          draws: row.draws,
          losses: row.losses,
          roundsWon: row.roundsWon,
          roundsLost: row.roundsLost,
          points: row.points,
          buchholz: row.buchholz,
          bestPlacement: row.bestPlacement,
          tiebreak: row.tiebreak,
        })),
        // With an odd number of teams, one sits out each round
        rests: rounds.flatMap((round) => {
          const playing = new Set(
            ofPool
              .filter((m) => m.bracketRound === round)
              .flatMap((m) => m.slots.map((s) => s.assignment?.registrationId)),
          );
          return pool.members
            .filter((m) => !playing.has(m.registrationId))
            .map((m) => ({ round, team: m.registration.team }));
        }),
      };
    });
  }

  // Number of rounds of a Swiss stage: the default plays until one team
  // alone can win them all; more would make teams meet twice
  private swissRounds(teams: number, dto: GenerateBracketDto) {
    const rounds = dto.rounds ?? defaultSwissRounds(teams);
    const most = maxSwissRounds(teams);
    if (rounds > most) {
      throw fieldException(
        'rounds',
        `${teams} teams play ${most} round${most > 1 ? 's' : ''} at most without meeting twice`,
      );
    }
    return rounds;
  }

  // Round 1 of a Swiss stage: everybody on 0 points, paired by seed
  private firstSwissRound(teams: number) {
    const seeds = Array.from({ length: teams }, (_, i) => i + 1);
    const { pairs } = pairSwiss(
      seeds.map((seed) => ({
        seed,
        points: 0,
        met: new Set<number>(),
        hadBye: false,
      })),
    );
    return planSwissRound(1, pairs, 1);
  }

  // The seeds of each group: by snake, or as the admin listed the teams
  private groupsOf(
    ordered: { id: string; teamId: string | null }[],
    dto: GenerateBracketDto,
  ): number[][] {
    const seedOf = new Map(ordered.map((r, i) => [r.teamId, i + 1]));
    if (dto.groupDraw !== 'manual') {
      const count = dto.groups ?? 1;
      if (ordered.length < 2 * count) {
        throw fieldException(
          'groups',
          `Each group needs at least 2 teams: ${ordered.length} teams make ${Math.floor(ordered.length / 2)} groups at most`,
        );
      }
      return snakeGroups(ordered.length, count);
    }
    const lists = dto.groupTeams ?? [];
    const listed = lists.flat();
    const valid =
      lists.length > 0 &&
      lists.every((g) => Array.isArray(g) && g.length >= 2) &&
      (dto.groups === undefined || dto.groups === lists.length) &&
      listed.length === ordered.length &&
      new Set(listed).size === listed.length &&
      listed.every((id) => seedOf.has(id));
    if (!valid) {
      throw fieldException(
        'groupTeams',
        `groupTeams must list every team of the tournament once, in groups of at least 2: this tournament has ${ordered.length} teams`,
      );
    }
    return lists.map((group) => group.map((id) => seedOf.get(id)!));
  }

  // Manual seeding needs seeds 1 to n, each once
  private manualOrder<T extends { id: string; seed: number | null }>(
    registrations: T[],
  ) {
    const seeds = registrations.map((r) => r.seed);
    const complete =
      seeds.every((s) => s !== null) &&
      new Set(seeds).size === seeds.length &&
      seeds.every((s) => s! >= 1 && s! <= seeds.length);
    if (!complete) {
      throw fieldException(
        'seeding',
        `Every team needs a different seed from 1 to ${registrations.length}: set them with PUT /tournaments/:id/seeding, or choose auto`,
      );
    }
    return [...registrations].sort((a, b) => a.seed! - b.seed!);
  }
}
