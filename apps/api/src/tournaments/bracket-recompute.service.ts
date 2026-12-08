import { Injectable } from '@nestjs/common';
import {
  computeBracket,
  slotKey,
  type OutcomeView,
  type ReportedResult,
  type SlotView,
} from '../engine/bracket.js';
import {
  DEFAULT_SCORING,
  scorePrediction,
  type ScoringRule,
} from '../engine/predictions.js';
import {
  matchScore,
  resultWinner,
  type RoundScores,
} from '../engine/result.js';
import { scoringRound } from '../engine/double-elimination.js';
import {
  computeStandings,
  DEFAULT_POINTS,
  type PointsScale,
} from '../engine/round-robin.js';
import {
  matchKey,
  type Feeder,
  type PlannedMatch,
} from '../engine/single-elimination.js';
import {
  placementKey,
  plannedMatches,
  stageComplete,
} from '../engine/stages.js';
import {
  computeFfaStandings,
  computeLobby,
  type LobbyFacts,
} from '../engine/ffa.js';
import { SWISS_POINTS } from '../engine/swiss.js';
import type { Prisma } from '../generated/prisma/client.js';
import { ACTIVE_REGISTRATION } from './tournament-teams.service.js';

type Tx = Prisma.TransactionClient;

// The formats the engine plays: all of them
const ENGINE_FORMATS = [
  'single_elim',
  'double_elim',
  'round_robin',
  'swiss',
  'ffa',
] as const;

// The cascade (docs/data-model.md, section 6), run in the caller's
// transaction: reads the setup and the raw results of a tournament, runs
// the engine, replaces the derived bracket rows (layer 1), then resolves
// and scores the predictions (layers 3 and 4). A result, its bracket
// advance and its points are saved together or not at all.
// Until the recompute job exists, it runs right after each raw write, so
// the bracket is up to date as soon as the request returns.
@Injectable()
export class BracketRecomputeService {
  // Serializes the writes of one tournament until the transaction ends, so
  // two results entered at once cannot both see an empty match
  async lock(tx: Tx, tournamentId: string) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${tournamentId}))`;
  }

  // Rebuild from raw (data model 6.6): forgets every derived value of the
  // tournament, then computes it again from the setup and the raw results
  // only. Incremental runs after each result must end in the same state:
  // the tests compare both.
  async rebuild(tx: Tx, tournamentId: string) {
    await this.lock(tx, tournamentId);
    await tx.$executeRaw`SELECT set_config('app.recompute', 'on', true)`;
    const ofTournament = { match: { stage: { tournamentId } } };
    await tx.slotAssignment.deleteMany({ where: { matchSlot: ofTournament } });
    await tx.matchOutcome.deleteMany({ where: ofTournament });
    await tx.stageStanding.deleteMany({ where: { stage: { tournamentId } } });
    await tx.prediction.updateMany({
      where: ofTournament,
      data: { status: 'pending', points: 0, resolvedAt: null },
    });
    await this.recompute(tx, tournamentId);
  }

  async recompute(tx: Tx, tournamentId: string) {
    await this.lock(tx, tournamentId);
    // In play order: a final stage reads the standings of the stage before
    const stages = await tx.stage.findMany({
      where: { tournamentId, format: { in: [...ENGINE_FORMATS] } },
      orderBy: { position: 'asc' },
      select: {
        id: true,
        format: true,
        params: true,
        pools: {
          orderBy: { position: 'asc' },
          select: {
            id: true,
            position: true,
            members: {
              orderBy: { position: 'asc' },
              select: { registrationId: true },
            },
          },
        },
        matches: {
          select: {
            id: true,
            poolId: true,
            bracket: true,
            bracketRound: true,
            position: true,
            label: true,
            slots: {
              orderBy: { position: 'asc' },
              select: {
                id: true,
                feederKind: true,
                seedNumber: true,
                feederMatchId: true,
                feederPoolId: true,
                feederRank: true,
              },
            },
            // The current result is the highest version
            results: {
              orderBy: { version: 'desc' },
              take: 1,
              select: {
                id: true,
                outcomeKind: true,
                declaredWinnerSlot: true,
                entrants: {
                  select: { slotPosition: true, registrationId: true },
                },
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
      },
    });
    const matches = stages.flatMap((stage) => stage.matches);
    if (!matches.length) return;

    const registrations = await tx.registration.findMany({
      where: { tournamentId, seed: { not: null }, ...ACTIVE_REGISTRATION },
      select: { id: true, seed: true },
    });
    const seeds = new Map(registrations.map((r) => [r.seed!, r.id]));
    // "First of group A" names a pool: its position is the group
    const groupOf = new Map(
      stages.flatMap((stage) => stage.pools.map((p) => [p.id, p.position])),
    );

    // What the engine says of every match, by match id, stage by stage
    const outcomes = new Map<string, OutcomeView>();
    const slots = new Map<string, SlotView[]>();
    const resultId = new Map<string, bigint>();
    const resultScore = new Map<string, readonly [number, number]>();
    const scoringRounds = new Map<string, number>();
    const standings: Prisma.StageStandingCreateManyInput[] = [];
    // Who went through the stage before, by placement: nobody until every
    // match of it is decided, so a final never starts on a temporary order
    let qualified = new Map<string, string>();

    for (const stage of stages) {
      // An FFA stage has lobbies, not duels; nothing follows it
      if (stage.format === 'ffa') {
        standings.push(
          ...this.ffaStage(stage, seeds, {
            outcomes,
            slots,
            resultId,
            scoringRounds,
          }),
        );
        qualified = new Map();
        continue;
      }
      const keyOf = new Map(
        stage.matches.map((m) => [
          m.id,
          matchKey(m.bracketRound, m.position, m.bracket),
        ]),
      );
      const plan: PlannedMatch[] = stage.matches.map((m) => ({
        key: keyOf.get(m.id)!,
        bracket: m.bracket,
        round: m.bracketRound,
        position: m.position,
        label: m.label,
        slots: m.slots.map((slot) => toFeeder(slot, keyOf, groupOf)) as [
          Feeder,
          Feeder,
        ],
        // The second grand final match is the reset of the first
        ...(m.bracket === 'grand_final' && m.bracketRound === 2
          ? { resetOf: matchKey(1, 1, 'grand_final') }
          : {}),
      }));

      // A void result sends the match back to pending: it is left out
      const results = new Map<string, ReportedResult>();
      for (const m of stage.matches) {
        const current = m.results[0];
        if (!current || current.outcomeKind === 'void') continue;
        const rounds = current.rounds.map((round): RoundScores => [
          scoreOf(round, 1),
          scoreOf(round, 2),
        ]);
        const winner = resultWinner(
          rounds,
          current.declaredWinnerSlot,
          stage.format === 'round_robin',
        );
        if (winner === null) continue;
        const entrant = (slot: number) =>
          current.entrants.find((e) => e.slotPosition === slot)
            ?.registrationId ?? null;
        results.set(keyOf.get(m.id)!, {
          winner,
          entrants: [entrant(1), entrant(2)],
        });
        resultId.set(m.id, current.id);
        resultScore.set(m.id, matchScore(rounds));
      }

      const state = computeBracket(plan, seeds, results, qualified);
      const winnersRounds = Math.max(
        ...plan.filter((m) => m.bracket === 'winners').map((m) => m.round),
      );
      // The plan lists the stage's matches in the same order
      plan.forEach((m, i) => {
        const { id } = stage.matches[i];
        outcomes.set(id, state.outcomes.get(m.key)!);
        slots.set(id, [
          state.slots.get(slotKey(m.key, 1))!,
          state.slots.get(slotKey(m.key, 2))!,
        ]);
        // Every round robin or Swiss match is worth the same
        scoringRounds.set(
          id,
          stage.format === 'round_robin' || stage.format === 'swiss'
            ? 1
            : scoringRound(m, winnersRounds),
        );
      });

      // Layer 2: the standings of the round robin groups and Swiss stages
      const rows = this.standingsOf(stage, (m) => ({
        participants: slots.get(m.id)!.map((s) => s.participant) as [
          string | null,
          string | null,
        ],
        decided: outcomes.get(m.id)!.state === 'decided',
        winner: outcomes.get(m.id)!.winner,
        score: resultScore.get(m.id) ?? null,
        round: m.bracketRound,
      }));
      standings.push(...rows);

      const complete = stageComplete(
        stage.matches.map((m) => outcomes.get(m.id)!.state),
        plannedMatches(
          stage,
          stage.matches.length,
          stage.pools[0]?.members.length ?? 0,
        ),
      );
      qualified = new Map(
        complete
          ? rows.map((row) => [
              placementKey(groupOf.get(row.poolId!)!, row.rank),
              row.registrationId,
            ])
          : [],
      );
    }

    // Replace, don't append (section 6.3): the full set of rows is written
    // again, so the stored state is always what the engine computes
    await tx.$executeRaw`SELECT set_config('app.recompute', 'on', true)`;
    const ids = matches.map((m) => m.id);
    await tx.slotAssignment.deleteMany({
      where: { matchSlot: { matchId: { in: ids } } },
    });
    await tx.matchOutcome.deleteMany({ where: { matchId: { in: ids } } });
    await tx.slotAssignment.createMany({
      data: matches.flatMap((m) =>
        m.slots.map((slot, i) => {
          const view = slots.get(m.id)![i];
          return {
            matchSlotId: slot.id,
            registrationId: view.participant,
            state: view.state,
            resolvedFrom: view.resolvedFrom,
          };
        }),
      ),
    });
    await tx.matchOutcome.createMany({
      data: matches.map((m) => {
        const outcome = outcomes.get(m.id)!;
        return {
          matchId: m.id,
          state: outcome.state,
          // Only a match decided by its result points to it, not a bye
          resultId:
            outcome.state === 'pending' ? null : (resultId.get(m.id) ?? null),
          winnerRegistrationId: outcome.winner,
          loserRegistrationId: outcome.loser,
        };
      }),
    });
    await tx.stageStanding.deleteMany({
      where: { stageId: { in: stages.map((stage) => stage.id) } },
    });
    await tx.stageStanding.createMany({ data: standings });

    // Layers 3 and 4: what each prediction is worth now
    const rule = await this.scoringRule(tx, tournamentId);
    const facts = new Map(
      matches.map((m) => {
        const outcome = outcomes.get(m.id)!;
        return [
          m.id,
          {
            round: scoringRounds.get(m.id)!,
            participants: slots.get(m.id)!.map((s) => s.participant),
            state: outcome.state,
            winner: outcome.winner,
            score: resultScore.get(m.id) ?? null,
          },
        ];
      }),
    );
    await this.scorePredictions(tx, ids, facts, rule);
  }

  // An FFA stage: each lobby from its seeds and its placements, then the
  // standings summed over the rounds. Every lobby is worth round 1 for
  // predictions, like a group match.
  private ffaStage(
    stage: {
      id: string;
      params: Prisma.JsonValue;
      pools: { id: string; members: { registrationId: string }[] }[];
      matches: {
        id: string;
        bracketRound: number;
        slots: { seedNumber: number | null }[];
        results: {
          id: bigint;
          outcomeKind: string;
          entrants: { slotPosition: number; registrationId: string }[];
          rounds: {
            scores: { slotPosition: number; placement: number | null }[];
          }[];
        }[];
      }[];
    },
    seeds: Map<number, string>,
    out: {
      outcomes: Map<string, OutcomeView>;
      slots: Map<string, SlotView[]>;
      resultId: Map<string, bigint>;
      scoringRounds: Map<string, number>;
    },
  ): Prisma.StageStandingCreateManyInput[] {
    const lobbies: LobbyFacts[] = stage.matches.map((m) => {
      const current = m.results[0];
      const result =
        current && current.outcomeKind !== 'void' ? current : undefined;
      const placements = result
        ? m.slots.map(
            (_, i) =>
              result.rounds[0]?.scores.find((s) => s.slotPosition === i + 1)
                ?.placement ?? 0,
          )
        : null;
      const state = computeLobby(
        m.slots.map((slot) => slot.seedNumber!),
        seeds,
        result && placements
          ? {
              placements,
              entrants: m.slots.map(
                (_, i) =>
                  result.entrants.find((e) => e.slotPosition === i + 1)
                    ?.registrationId ?? null,
              ),
            }
          : undefined,
      );
      out.outcomes.set(m.id, state.outcome);
      out.slots.set(m.id, state.slots);
      out.scoringRounds.set(m.id, 1);
      if (result) out.resultId.set(m.id, result.id);
      return {
        round: m.bracketRound,
        participants: state.slots.map((s) => s.participant),
        placements: state.outcome.state === 'decided' ? placements : null,
      };
    });
    const [pool] = stage.pools;
    const rows = computeFfaStandings(
      pool.members.map((m) => m.registrationId),
      lobbies,
      (stage.params as { points: number[] }).points,
    );
    return rows.map((row) => ({
      stageId: stage.id,
      poolId: pool.id,
      registrationId: row.participant,
      rank: row.rank,
      played: row.played,
      wins: row.wins,
      draws: 0,
      losses: row.played - row.wins,
      roundsWon: 0,
      roundsLost: 0,
      points: row.points,
      buchholz: null,
      bestPlacement: row.bestPlacement,
      tiebreak: row.tiebreak,
    }));
  }

  // The standings of every group of a round robin or Swiss stage; none
  // for other formats, which have no group
  private standingsOf<M extends { poolId: string | null }>(
    stage: {
      id: string;
      format: string;
      params: Prisma.JsonValue;
      pools: { id: string; members: { registrationId: string }[] }[];
      matches: M[];
    },
    factsOf: (
      match: M,
    ) => Parameters<typeof computeStandings>[1][number] & { round: number },
  ) {
    const swiss = stage.format === 'swiss';
    const scale = swiss
      ? SWISS_POINTS
      : ((stage.params as { points?: PointsScale } | null)?.points ??
        DEFAULT_POINTS);
    return stage.pools.flatMap((pool) => {
      const members = pool.members.map((m) => m.registrationId);
      const facts = stage.matches
        .filter((m) => m.poolId === pool.id)
        .map(factsOf);
      const rows = computeStandings(
        members,
        facts,
        scale,
        // Swiss: who has no match in a round has the bye, a win
        swiss ? { byes: byesOf(members, facts), buchholz: true } : undefined,
      );
      return rows.map(({ participant, ...row }) => ({
        stageId: stage.id,
        poolId: pool.id,
        registrationId: participant,
        ...row,
      }));
    });
  }

  private async scoringRule(
    tx: Tx,
    tournamentId: string,
  ): Promise<ScoringRule> {
    const config = await tx.scoringConfig.findUnique({
      where: { tournamentId },
    });
    return config ?? DEFAULT_SCORING;
  }

  // Writes only the predictions whose outcome changed, so a run that
  // changes nothing writes nothing (data model 6.4, unchanged output)
  private async scorePredictions(
    tx: Tx,
    matchIds: string[],
    facts: Map<string, Parameters<typeof scorePrediction>[1]>,
    rule: ScoringRule,
  ) {
    const predictions = await tx.prediction.findMany({
      where: { matchId: { in: matchIds } },
      select: {
        id: true,
        matchId: true,
        pickedRegistrationId: true,
        scoreSlot1: true,
        scoreSlot2: true,
        status: true,
        points: true,
      },
    });
    const resolvedAt = new Date();
    for (const prediction of predictions) {
      const outcome = scorePrediction(
        {
          picked: prediction.pickedRegistrationId,
          score:
            prediction.scoreSlot1 === null || prediction.scoreSlot2 === null
              ? null
              : [prediction.scoreSlot1, prediction.scoreSlot2],
        },
        facts.get(prediction.matchId)!,
        rule,
      );
      if (
        outcome.status === prediction.status &&
        outcome.points === prediction.points
      ) {
        continue;
      }
      await tx.prediction.update({
        where: { id: prediction.id },
        data: {
          status: outcome.status,
          points: outcome.points,
          resolvedAt: outcome.status === 'pending' ? null : resolvedAt,
        },
      });
    }
  }
}

// Byes of each participant: the rounds paired so far where they have no
// match. Every participant is placed from round 1, since all are seeds.
function byesOf(
  members: string[],
  facts: (Parameters<typeof computeStandings>[1][number] & {
    round: number;
  })[],
) {
  const rounds = new Set(facts.map((f) => f.round));
  const byes = new Map<string, number>();
  for (const round of rounds) {
    const playing = new Set(
      facts.filter((f) => f.round === round).flatMap((f) => f.participants),
    );
    for (const member of members) {
      if (!playing.has(member)) byes.set(member, (byes.get(member) ?? 0) + 1);
    }
  }
  return byes;
}

function toFeeder(
  slot: {
    feederKind: string;
    seedNumber: number | null;
    feederMatchId: string | null;
    feederPoolId: string | null;
    feederRank: number | null;
  },
  keyOf: Map<string, string>,
  groupOf: Map<string, number>,
): Feeder {
  switch (slot.feederKind) {
    case 'seed':
      return { kind: 'seed', seed: slot.seedNumber! };
    case 'bye':
      return { kind: 'bye' };
    case 'match_winner':
      return { kind: 'winner', match: keyOf.get(slot.feederMatchId!)! };
    case 'match_loser':
      return { kind: 'loser', match: keyOf.get(slot.feederMatchId!)! };
    case 'stage_rank':
      return {
        kind: 'rank',
        group: groupOf.get(slot.feederPoolId!)!,
        rank: slot.feederRank!,
      };
    default:
      throw new Error(`Feeder ${slot.feederKind} is not supported yet`);
  }
}

const scoreOf = (
  round: { scores: { slotPosition: number; score: number }[] },
  slot: number,
) => round.scores.find((s) => s.slotPosition === slot)?.score ?? 0;
