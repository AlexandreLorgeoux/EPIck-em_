import type { PointsScale } from './round-robin.js';
import { matchKey, type PlannedMatch } from './single-elimination.js';

// Swiss system (docs/tournament-formats.md): every round pairs
// participants on the same points who have not met yet. Rounds are made
// one at a time, from the standings of the round before. Pure, like the
// rest of the engine.

// A win is worth 1 point: the points are the wins, byes included
export const SWISS_POINTS: PointsScale = { win: 1, draw: 0, loss: 0 };

// Enough rounds for a single participant to win them all
export const defaultSwissRounds = (participants: number) =>
  Math.max(1, Math.ceil(Math.log2(participants)));

// Past this, someone would have to meet an opponent twice
export const maxSwissRounds = (participants: number) =>
  Math.max(1, participants - 1);

export interface SwissEntry {
  seed: number;
  // Points before the round: wins, byes included
  points: number;
  // Seeds already met
  met: ReadonlySet<number>;
  hadBye: boolean;
}

export interface SwissRound {
  pairs: [number, number][];
  // Seed that sits out the round with a win, odd counts only
  bye: number | null;
}

// Bounds the search: a pairing is found in a few steps in practice, and
// an impossible round must fail fast rather than hang the request
const MAX_STEPS = 200_000;

/**
 * The pairs of the next round. Participants are ranked by points, then
 * seed; inside a group on the same points, the top half meets the bottom
 * half (1st against the middle one), and a participant left alone drops to
 * the next group. Nobody meets the same opponent twice: when the preferred
 * opponent is already met, the next one is tried, back-tracking if needed.
 * With an odd count, the lowest ranked participant who has not had a bye
 * gets one. Throws when no pairing without a rematch is left.
 */
export function pairSwiss(entries: readonly SwissEntry[]): SwissRound {
  if (entries.length < 2) {
    throw new Error('A Swiss round needs at least 2 participants');
  }
  const ranked = [...entries].sort(
    (a, b) => b.points - a.points || a.seed - b.seed,
  );
  let steps = 0;

  const pairUp = (list: SwissEntry[]): [number, number][] | null => {
    if (!list.length) return [];
    if (++steps > MAX_STEPS) return null;
    const [first, ...rest] = list;
    const group = rest.filter((e) => e.points === first.points);
    // With first, the group has group.length + 1 participants: the middle
    // one is at index floor((length + 1) / 2) - 1 among the others
    const ideal = Math.floor((group.length + 1) / 2) - 1;
    const candidates = [
      ...group.slice(Math.max(0, ideal)),
      ...group.slice(0, Math.max(0, ideal)).reverse(),
      ...rest.filter((e) => e.points !== first.points),
    ];
    for (const opponent of candidates) {
      if (first.met.has(opponent.seed)) continue;
      const others = pairUp(rest.filter((e) => e !== opponent));
      if (others) return [[first.seed, opponent.seed], ...others];
    }
    return null;
  };

  const byeOptions =
    ranked.length % 2 ? [...ranked].reverse().filter((e) => !e.hadBye) : [null];
  for (const bye of byeOptions) {
    const pairs = pairUp(ranked.filter((e) => e !== bye));
    if (pairs) return { pairs, bye: bye?.seed ?? null };
  }
  throw new Error('No pairing without a rematch is left for this round');
}

// The matches of a Swiss round, numbered after the matches of the rounds
// before. A Swiss stage is one group: everybody is in it.
export function planSwissRound(
  round: number,
  pairs: readonly [number, number][],
  firstNumber: number,
): PlannedMatch[] {
  return pairs.map(([first, second], i) => ({
    key: matchKey(round, i + 1),
    bracket: 'winners',
    round,
    position: i + 1,
    label: `Match ${firstNumber + i}`,
    group: 0,
    slots: [
      { kind: 'seed', seed: first },
      { kind: 'seed', seed: second },
    ],
  }));
}
