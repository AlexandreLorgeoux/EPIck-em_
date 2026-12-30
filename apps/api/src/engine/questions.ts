import { plannedMatches } from './stages.js';

// Pick'em questions (docs/database-schema.md): which templates a
// tournament can resolve, the options of each question, and whether it
// still takes answers. Pure, like the rest of the engine: the time is the
// server's, passed in.

export const QUESTION_TEMPLATES = [
  'tournament_winner',
  'finalists',
  'final_place',
  'last_round_matches',
  'most_chosen_stat',
] as const;
export type QuestionTemplateCode = (typeof QUESTION_TEMPLATES)[number];

// What a template needs, stored in question_template.requires
export interface QuestionRequirements {
  // The tournament ends with one order of all its participants
  singleRanking?: boolean;
  // It ends with a match between two finalists not known in advance
  finalMatch?: boolean;
  // Some matches are at least a best of this many rounds
  bestOf?: number;
  // The game records a statistic chosen in a list
  choiceStat?: boolean;
}

export interface QuestionMatch {
  bracket: 'winners' | 'losers' | 'grand_final';
  round: number;
  bestOf: number;
  // Nobody plays a match with a bye
  bye: boolean;
  scheduledAt: Date | null;
  // It has a result (any version)
  played: boolean;
  // Who is known to play it
  participants: string[];
}

export interface QuestionStage {
  format: string;
  params: unknown;
  groups: number;
  // Who plays in the groups; 0 for a bracket
  members: number;
  // How many go through to the next stage, null for the last one
  advanceCount: number | null;
  matches: QuestionMatch[];
}

export interface ChoiceStat {
  id: string;
  name: string;
  options: string[];
}

export interface QuestionFacts {
  // In play order; empty before the bracket is generated
  stages: QuestionStage[];
  // Participants, best seed first
  participants: string[];
  // Statistics the results of this tournament will record
  choiceStats: ChoiceStat[];
}

// A range of places or counts; max null has no upper limit
export interface Range {
  min: number;
  max: number | null;
}

export type OptionPlan =
  { participant: string } | { range: Range } | { value: string };

const isElimination = (stage: QuestionStage) =>
  stage.format === 'single_elim' || stage.format === 'double_elim';

const matchesOf = (facts: QuestionFacts) =>
  facts.stages.flatMap((stage) =>
    stage.matches.filter((m) => !m.bye).map((match) => ({ stage, match })),
  );

// An FFA lobby is ranked by placement: it has no rounds, nor statistics
const duelsOf = (facts: QuestionFacts) =>
  matchesOf(facts)
    .filter(({ stage }) => stage.format !== 'ffa')
    .map(({ match }) => match);

// Matches that can go to their last round
const longMatches = (facts: QuestionFacts, bestOf = 3) =>
  duelsOf(facts).filter((m) => m.bestOf >= bestOf && m.bestOf % 2 === 1);

// Participants of the last stage: those sent by the stage before, if any
const lastStageSize = (facts: QuestionFacts) =>
  facts.stages.at(-2)?.advanceCount ?? facts.participants.length;

export function meets(
  requires: QuestionRequirements,
  facts: QuestionFacts,
): boolean {
  const last = facts.stages.at(-1);
  if (!last || facts.participants.length < 2) return false;
  // Groups with nothing after them give one order per group, not one
  if (requires.singleRanking && !isElimination(last) && last.groups !== 1) {
    return false;
  }
  if (requires.finalMatch && !(isElimination(last) && lastStageSize(facts) > 2))
    return false;
  if (requires.bestOf && !longMatches(facts, requires.bestOf).length) {
    return false;
  }
  if (
    requires.choiceStat &&
    !(duelsOf(facts).length && facts.choiceStats.length)
  ) {
    return false;
  }
  return true;
}

/**
 * The places a participant can finish at. Those an elimination bracket
 * does not separate (out in the same round) are one range: "3 to 4".
 */
export function finalPlaces(facts: QuestionFacts): Range[] {
  const last = facts.stages.at(-1)!;
  const size = lastStageSize(facts);
  const total = facts.participants.length;
  const places: Range[] = [];
  let next = 1;
  const take = (count: number) => {
    if (count < 1) return;
    places.push({ min: next, max: next + count - 1 });
    next += count;
  };
  if (isElimination(last)) {
    take(1);
    take(1);
    // Everybody else is out by losing in the bracket where a loss is the
    // last one, the later the better
    const side = last.format === 'double_elim' ? 'losers' : 'winners';
    const out = last.matches.filter((m) => m.bracket === side && !m.bye);
    const lastRound = Math.max(0, ...out.map((m) => m.round));
    // The loser of the last round of a single elimination is 2nd
    for (let r = side === 'losers' ? lastRound : lastRound - 1; r >= 1; r--) {
      take(out.filter((m) => m.round === r).length);
    }
  } else {
    for (let i = 0; i < size; i++) take(1);
  }
  // Out before the last stage
  take(total - size);
  return places;
}

const MAX_COUNTS = 6;

/**
 * Options for a count from 0 to `most`: each number while they are few,
 * five ranges otherwise. The last one is open-ended, as a best-of changed
 * later can add matches.
 */
export function countRanges(most: number): Range[] {
  const step = most <= MAX_COUNTS ? 1 : Math.ceil((most + 1) / 5);
  const ranges: Range[] = [];
  for (let min = 0; min <= most; min += step) {
    ranges.push({ min, max: min + step > most ? null : min + step - 1 });
  }
  return ranges;
}

// Swiss rounds not paired yet will be played like the last one
function longMatchCount(facts: QuestionFacts): number {
  const upcoming = facts.stages
    .filter((stage) => stage.format === 'swiss')
    .map((stage) =>
      (stage.matches.at(-1)?.bestOf ?? 1) >= 3
        ? plannedMatches(stage, stage.matches.length, stage.members) -
          stage.matches.length
        : 0,
    );
  return upcoming.reduce((sum, n) => sum + n, longMatches(facts).length);
}

export function questionOptions(
  template: QuestionTemplateCode,
  facts: QuestionFacts,
  statId?: string | null,
): OptionPlan[] {
  switch (template) {
    case 'tournament_winner':
    case 'finalists':
      return facts.participants.map((participant) => ({ participant }));
    case 'final_place':
      return finalPlaces(facts).map((range) => ({ range }));
    case 'last_round_matches':
      return countRanges(longMatchCount(facts)).map((range) => ({ range }));
    case 'most_chosen_stat':
      return (
        facts.choiceStats
          .find((s) => s.id === statId)
          ?.options.map((value) => ({ value })) ?? []
      );
  }
}

// The matches whose results bear on a question: the first one locks it
export function concernedMatches(
  template: QuestionTemplateCode,
  facts: QuestionFacts,
  participant?: string | null,
): QuestionMatch[] {
  switch (template) {
    case 'tournament_winner':
    case 'finalists':
      return matchesOf(facts).map(({ match }) => match);
    case 'final_place':
      return matchesOf(facts)
        .map(({ match }) => match)
        .filter((m) => participant && m.participants.includes(participant));
    case 'last_round_matches':
      return longMatches(facts);
    case 'most_chosen_stat':
      return duelsOf(facts);
  }
}

// cancelled: by an admin; closed: the time the admin chose has passed;
// started, played: the first match concerned has started or has a result
export type QuestionLockReason = 'cancelled' | 'closed' | 'started' | 'played';

export interface QuestionLock {
  // Null while the question takes answers
  reason: QuestionLockReason | null;
  // When it locks, if a time is known
  at: Date | null;
}

/**
 * Whether a question still takes answers. The admin can lock it earlier
 * than the first match concerned, never later: nobody answers knowing
 * part of the results.
 */
export function questionLock(
  question: { cancelled: boolean; locksAt: Date | null },
  concerned: Pick<QuestionMatch, 'scheduledAt' | 'played'>[],
  now: Date,
): QuestionLock {
  const start = firstStart(concerned);
  const { locksAt } = question;
  const at = locksAt && (!start || locksAt < start) ? locksAt : start;
  const reason = question.cancelled
    ? 'cancelled'
    : concerned.some((m) => m.played)
      ? 'played'
      : start && start <= now
        ? 'started'
        : locksAt && locksAt <= now
          ? 'closed'
          : null;
  return { reason, at };
}

export function firstStart(
  matches: Pick<QuestionMatch, 'scheduledAt'>[],
): Date | null {
  const starts = matches.flatMap((m) =>
    m.scheduledAt ? [m.scheduledAt.getTime()] : [],
  );
  return starts.length ? new Date(Math.min(...starts)) : null;
}
