import { createHash } from 'node:crypto';
import { planDoubleElimination } from '../engine/double-elimination.js';
import { planRoundRobin } from '../engine/round-robin.js';
import {
  planSingleElimination,
  type BracketSide,
  type Feeder,
  type PlannedMatch,
} from '../engine/single-elimination.js';
import type {
  SourceEntrant,
  SourcePhase,
  SourceSet,
} from '../sources/source-types.js';

// Turns a phase of another source into one of our stages. Our engine plans
// the bracket from the seeds; each set of the source is then placed on the
// match that has the same shape (same bracket, same round, same seeds
// feeding it), so nothing depends on how the source numbers its sets. A set
// that finds no place means the source bracket is not ours: the import is
// refused rather than guessed. Pure, like the rest of the engine.

export type BracketProblemCode =
  | 'no_phase'
  | 'several_phases'
  | 'unsupported_format'
  | 'several_groups'
  | 'too_few_entrants'
  | 'group_too_small'
  | 'entrant_without_group'
  | 'unknown_seed'
  | 'unknown_structure'
  | 'duplicate_set';

export interface BracketProblem {
  code: BracketProblemCode;
  // English, for developers: the web app words each code in French
  message: string;
  params?: Record<string, string | number>;
}

// A set that was played, placed on one of our matches
export interface PlayedSet {
  setId: string;
  label: string | null;
  bracket: BracketSide;
  round: number;
  position: number;
  winnerEntrantId: string;
  loserEntrantId: string;
  // Games won; null when the source gave none (a disqualification)
  winnerScore: number | null;
  loserScore: number | null;
}

export interface StagePlan {
  format: 'single_elim' | 'double_elim' | 'round_robin';
  matches: PlannedMatch[];
  // Round robin: the seeds of each group, best first
  groups: number[][];
  grandFinalReset: boolean;
  played: PlayedSet[];
  // Games to win in each round, as a best-of, from the scores that were played
  bestOf: { bracket: BracketSide; round: number; bestOf: 1 | 3 | 5 }[];
}

export type StageResult =
  | { ok: true; plan: StagePlan; seedOf: Map<string, number> }
  | { ok: false; problems: BracketProblem[] };

const problem = (
  code: BracketProblemCode,
  message: string,
  params?: BracketProblem['params'],
): StageResult => ({ ok: false, problems: [{ code, message, params }] });

// 1 is the best seed. An entrant the source did not seed goes after the
// seeded ones, in the order of its id, so the order is always the same.
export function rankEntrants(entrants: SourceEntrant[]) {
  const sorted = [...entrants].sort(
    (a, b) =>
      (a.seed ?? Infinity) - (b.seed ?? Infinity) ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
  return new Map(sorted.map((e, i) => [e.id, i + 1]));
}

// What the import can say about an event before building anything
export function checkPhases(
  phases: Pick<SourcePhase, 'name' | 'format' | 'sourceFormat'>[],
): BracketProblem[] {
  if (phases.length > 1) {
    return [
      {
        code: 'several_phases',
        message: `The event has ${phases.length} phases: only an event with one phase can be imported`,
        params: { count: phases.length },
      },
    ];
  }
  const phase = phases[0];
  if (
    phase &&
    phase.format !== 'single_elim' &&
    phase.format !== 'double_elim' &&
    phase.format !== 'round_robin'
  ) {
    return [
      {
        code: 'unsupported_format',
        message: `The phase ${phase.name} is ${phase.sourceFormat}: this format is not imported`,
        params: { phase: phase.name, format: phase.sourceFormat },
      },
    ];
  }
  return [];
}

export function planStage(
  phase: SourcePhase,
  entrants: SourceEntrant[],
): StageResult {
  const refused = checkPhases([phase]);
  if (refused.length) return { ok: false, problems: refused };
  if (entrants.length < 2) {
    return problem('too_few_entrants', 'A bracket needs at least 2 entrants', {
      entrants: entrants.length,
    });
  }
  const seedOf = rankEntrants(entrants);
  return phase.format === 'round_robin'
    ? planGroups(phase, entrants, seedOf)
    : planElimination(phase, entrants, seedOf);
}

const naturally = (a: string, b: string) =>
  a.length - b.length || (a < b ? -1 : a > b ? 1 : 0);

// ---------------------------------------------------------------------------
// Single and double elimination
// ---------------------------------------------------------------------------

function planElimination(
  phase: SourcePhase,
  entrants: SourceEntrant[],
  seedOf: Map<string, number>,
): StageResult {
  if (phase.groups.length !== 1) {
    return problem(
      'several_groups',
      `The phase ${phase.name} has ${phase.groups.length} brackets: only one can be imported`,
      { phase: phase.name, groups: phase.groups.length },
    );
  }
  const sets = phase.groups[0].sets;
  const double = phase.format === 'double_elim';
  const n = entrants.length;
  const winnersRounds = Math.max(
    ...planSingleElimination(n).map((m) => m.round),
  );
  // The grand final is replayed when the source has a set for it
  const grandFinals = double ? sets.filter((s) => s.round > winnersRounds) : [];
  const grandFinalReset = double && grandFinals.length >= 2;
  const matches = double
    ? planDoubleElimination(n, {
        grandFinalReset,
        oddDrops: 'reverse_half_shift',
      })
    : planSingleElimination(n);

  const sideOf = (
    set: SourceSet,
  ): { bracket: BracketSide; round: number } | null => {
    if (double && set.round > winnersRounds) {
      return { bracket: 'grand_final', round: set.round - winnersRounds };
    }
    if (set.round > 0) return { bracket: 'winners', round: set.round };
    return double && set.round < 0
      ? { bracket: 'losers', round: -set.round }
      : null;
  };

  // The shape of a match: its bracket and round, and the shapes of what
  // feeds it (a seed, or another match), as a hash so a deep bracket stays
  // small. Two matches of a round can be fed by the same teams, but not by
  // the same matches.
  // The round is left out: sources number the rounds of the losers bracket
  // differently (some hide the rounds that are all byes)
  const shapeOf = (kind: string, parts: string[]) =>
    createHash('sha1')
      .update(`${kind}(${[...parts].sort().join(',')})`)
      .digest('hex')
      .slice(0, 16);
  const planByKey = new Map(matches.map((m) => [m.key, m]));
  const planShapes = new Map<string, string>();
  // What a slot adds to the shape of its match. A match that has only one
  // team to play (a bye, or the loser of a bye) is no set at the source: its
  // winner comes straight from the slot that has a team, and its loser is
  // nobody.
  const partsOf = (feeder: Feeder): string[] => {
    if (feeder.kind === 'seed') return [`s${feeder.seed}`];
    if (feeder.kind !== 'winner' && feeder.kind !== 'loser') return [];
    const from = planByKey.get(feeder.match)!;
    const live = from.slots.filter((f) => partsOf(f).length > 0);
    if (live.length < 2) {
      return feeder.kind === 'winner' && live[0] ? partsOf(live[0]) : [];
    }
    return [shapeOfPlan(from)];
  };
  const shapeOfPlan = (m: PlannedMatch): string => {
    const known = planShapes.get(m.key);
    if (known) return known;
    // The reset is fed by the same teams as the grand final it repeats: its
    // shape says so
    const shape = m.resetOf
      ? shapeOf('reset', [shapeOfPlan(planByKey.get(m.resetOf)!)])
      : shapeOf(m.bracket, m.slots.flatMap(partsOf));
    planShapes.set(m.key, shape);
    return shape;
  };
  // Only a match with two teams to play is a set
  const planned = new Map(
    matches
      .filter((m) => m.resetOf || m.slots.every((f) => partsOf(f).length > 0))
      .map((m) => [shapeOfPlan(m), m]),
  );

  const byId = new Map(sets.map((s) => [s.id, s]));
  const seedNumbers = new Map(
    entrants
      .filter((e) => e.seed !== null)
      .map((e) => [e.seed!, seedOf.get(e.id)!]),
  );
  // Some sources list the losers of the first round as sets of a hidden
  // round (-2) that they never return: set k of that round is the loser of
  // set k of round 1, and nobody when that set is a bye
  const hiddenRound = /_-2_\d+$/;
  const hidden = (id: string) =>
    hiddenRound.test(id)
      ? byId.get(id.replace(/_-2_(\d+)$/, '_1_$1'))
      : undefined;
  const setShapes = new Map<string, string | null>();
  const shapeOfSet = (
    set: SourceSet,
    side: { bracket: BracketSide; round: number },
    seen = new Set<string>(),
  ): string | null => {
    if (setShapes.has(set.id)) return setShapes.get(set.id)!;
    if (seen.has(set.id)) return null;
    seen.add(set.id);
    const parts: string[] = [];
    for (const slot of set.slots) {
      const wanted = slot.prereq.kind === 'set' ? slot.prereq.id : null;
      const feeder = wanted ? (byId.get(wanted) ?? hidden(wanted)) : undefined;
      // A set the source does not list is a bye (the team went through
      // without playing): the slot already holds that team, which counts as
      // a seed. Without a team, only the hidden round can be missing.
      const byeThrough =
        wanted && !feeder && !hiddenRound.test(wanted) && !!slot.entrantId;
      if (wanted && !feeder && !hiddenRound.test(wanted) && !byeThrough) {
        return null;
      }
      if (feeder) {
        const feederSide = sideOf(feeder);
        const inner = feederSide && shapeOfSet(feeder, feederSide, seen);
        if (!inner) return null;
        parts.push(inner);
      } else if (slot.prereq.kind !== 'bye' && (!wanted || byeThrough)) {
        const seed =
          (slot.entrantId ? seedOf.get(slot.entrantId) : undefined) ??
          (slot.seed !== null ? seedNumbers.get(slot.seed) : undefined);
        if (seed === undefined) return null;
        parts.push(`s${seed}`);
      }
    }
    // Both slots coming from the same set: the reset of a grand final
    const again =
      set.slots.length === 2 &&
      set.slots.every((s) => s.prereq.kind === 'set') &&
      set.slots[0].prereq.id === set.slots[1].prereq.id;
    const shape = again
      ? shapeOf('reset', [parts[0]])
      : shapeOf(side.bracket, parts);
    setShapes.set(set.id, shape);
    return shape;
  };

  const placed = new Map<string, { set: SourceSet; match: PlannedMatch }>();
  const problems: BracketProblem[] = [];
  for (const set of sets) {
    const side = sideOf(set);
    const shape = side ? shapeOfSet(set, side) : null;
    const match = shape ? planned.get(shape) : undefined;
    if (!match) {
      problems.push({
        code: 'unknown_structure',
        message: `The set ${set.label ?? set.identifier ?? set.id} does not fit the bracket Oracup builds from the seeds`,
        params: { set: set.label ?? set.identifier ?? set.id },
      });
    } else if (placed.has(match.key)) {
      problems.push({
        code: 'duplicate_set',
        message: `Two sets are the match ${match.label}`,
        params: { set: set.label ?? set.identifier ?? set.id },
      });
    } else placed.set(match.key, { set, match });
  }
  if (problems.length) return { ok: false, problems };

  return {
    ok: true,
    seedOf,
    plan: finish(
      double ? 'double_elim' : 'single_elim',
      matches,
      [],
      grandFinalReset,
      [...placed.values()],
    ),
  };
}

// ---------------------------------------------------------------------------
// Round robin
// ---------------------------------------------------------------------------

function planGroups(
  phase: SourcePhase,
  entrants: SourceEntrant[],
  seedOf: Map<string, number>,
): StageResult {
  const groupsOf = [...phase.groups].sort((a, b) => naturally(a.name, b.name));
  const seated = new Set<string>();
  const problems: BracketProblem[] = [];
  const groups = groupsOf.map((group) => {
    const ids = new Set(
      group.sets.flatMap((s) => s.slots.map((slot) => slot.entrantId)),
    );
    ids.delete(null);
    const seeds = [...ids]
      .map((id) => seedOf.get(id!))
      .filter((seed): seed is number => seed !== undefined)
      .sort((a, b) => a - b);
    ids.forEach((id) => seated.add(id!));
    if (seeds.length < 2) {
      problems.push({
        code: 'group_too_small',
        message: `The group ${group.name} has fewer than 2 entrants`,
        params: { group: group.name },
      });
    }
    return seeds;
  });
  const loose = entrants.filter((e) => !seated.has(e.id));
  if (loose.length) {
    problems.push({
      code: 'entrant_without_group',
      message: `${loose.length} entrant(s) play in no group`,
      params: { entrants: loose.length },
    });
  }
  if (problems.length) return { ok: false, problems };

  const matches = planRoundRobin(groups).matches;
  const pair = (group: number, a: number, b: number) =>
    `${group}|${Math.min(a, b)}-${Math.max(a, b)}`;
  const planned = new Map(
    matches.map((m) => [
      pair(
        m.group!,
        ...(m.slots.map((f) => (f.kind === 'seed' ? f.seed : 0)) as [
          number,
          number,
        ]),
      ),
      m,
    ]),
  );

  const placed = new Map<string, { set: SourceSet; match: PlannedMatch }>();
  groupsOf.forEach((group, index) => {
    for (const set of group.sets) {
      const [first, second] = set.slots.map((s) =>
        s.entrantId ? seedOf.get(s.entrantId) : undefined,
      );
      // A set with a missing player is no match of the group
      if (first === undefined || second === undefined) continue;
      const match = planned.get(pair(index, first, second));
      const name = set.label ?? set.identifier ?? set.id;
      if (!match) {
        problems.push({
          code: 'unknown_structure',
          message: `The set ${name} does not fit the group ${group.name}`,
          params: { set: name },
        });
      } else if (placed.has(match.key)) {
        problems.push({
          code: 'duplicate_set',
          message: `Two sets are the match ${match.label}`,
          params: { set: name },
        });
      } else placed.set(match.key, { set, match });
    }
  });
  if (problems.length) return { ok: false, problems };

  return {
    ok: true,
    seedOf,
    plan: finish('round_robin', matches, groups, true, [...placed.values()]),
  };
}

// ---------------------------------------------------------------------------

function finish(
  format: StagePlan['format'],
  matches: PlannedMatch[],
  groups: number[][],
  grandFinalReset: boolean,
  placed: { set: SourceSet; match: PlannedMatch }[],
): StagePlan {
  const played: PlayedSet[] = [];
  for (const { set, match } of placed) {
    if (set.state !== 'completed' || !set.winnerEntrantId) continue;
    const [first, second] = set.slots;
    if (!first?.entrantId || !second?.entrantId) continue;
    const [winner, loser] =
      first.entrantId === set.winnerEntrantId
        ? [first, second]
        : [second, first];
    if (winner.entrantId !== set.winnerEntrantId) continue;
    played.push({
      setId: set.id,
      label: set.label,
      bracket: match.bracket,
      round: match.round,
      position: match.position,
      winnerEntrantId: winner.entrantId!,
      loserEntrantId: loser.entrantId!,
      winnerScore: winner.score,
      loserScore: loser.score,
    });
  }
  return {
    format,
    matches,
    groups,
    grandFinalReset,
    played,
    bestOf: bestOfRounds(played),
  };
}

// Games to win in a round: the most any winner won there. A round with no
// score (every set a disqualification) is a best of 1.
function bestOfRounds(played: PlayedSet[]): StagePlan['bestOf'] {
  const needed = new Map<
    string,
    { bracket: BracketSide; round: number; wins: number }
  >();
  for (const set of played) {
    const key = `${set.bracket}|${set.round}`;
    const entry = needed.get(key) ?? {
      bracket: set.bracket,
      round: set.round,
      wins: 1,
    };
    entry.wins = Math.max(entry.wins, set.winnerScore ?? 1);
    needed.set(key, entry);
  }
  return [...needed.values()].map(({ bracket, round, wins }) => ({
    bracket,
    round,
    bestOf: wins >= 3 ? 5 : wins === 2 ? 3 : 1,
  }));
}

// The score entered for a set: the games to win for the winner, whatever
// the source says (a disqualification has no score), and what the loser won
// short of that
export function setScores(
  set: Pick<PlayedSet, 'winnerScore' | 'loserScore'>,
  bestOf: number,
): [number, number] {
  const needed = Math.ceil(bestOf / 2);
  const loser = Math.min(set.loserScore ?? 0, needed - 1);
  return [needed, loser];
}
