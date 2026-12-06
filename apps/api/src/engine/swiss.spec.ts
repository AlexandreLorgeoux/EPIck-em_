import { describe, expect, it } from '@jest/globals';
import { computeStandings, type GroupMatch } from './round-robin.js';
import {
  defaultSwissRounds,
  maxSwissRounds,
  pairSwiss,
  planSwissRound,
  SWISS_POINTS,
  type SwissEntry,
} from './swiss.js';

const fresh = (count: number): SwissEntry[] =>
  Array.from({ length: count }, (_, i) => ({
    seed: i + 1,
    points: 0,
    met: new Set<number>(),
    hadBye: false,
  }));

// Plays `rounds` rounds where the better seed always wins, as the
// service would: pair, then add the results to the entries
function play(count: number, rounds: number) {
  const entries = fresh(count).map((e) => ({ ...e, met: new Set<number>() }));
  const bySeed = new Map(entries.map((e) => [e.seed, e]));
  const history: ReturnType<typeof pairSwiss>[] = [];
  for (let round = 1; round <= rounds; round++) {
    const next = pairSwiss(entries);
    history.push(next);
    for (const [a, b] of next.pairs) {
      bySeed.get(a)!.met.add(b);
      bySeed.get(b)!.met.add(a);
      bySeed.get(Math.min(a, b))!.points++;
    }
    if (next.bye !== null) {
      bySeed.get(next.bye)!.points++;
      bySeed.get(next.bye)!.hadBye = true;
    }
  }
  return history;
}

describe('Swiss rounds', () => {
  it('plays ⌈log2(n)⌉ rounds by default, n - 1 at most', () => {
    expect([2, 3, 8, 9, 16].map(defaultSwissRounds)).toEqual([1, 2, 3, 4, 4]);
    expect([2, 3, 8].map(maxSwissRounds)).toEqual([1, 2, 7]);
  });
});

describe('pairSwiss', () => {
  it('pairs the top half against the bottom half in round 1', () => {
    expect(pairSwiss(fresh(8))).toEqual({
      pairs: [
        [1, 5],
        [2, 6],
        [3, 7],
        [4, 8],
      ],
      bye: null,
    });
  });

  it('pairs participants on the same points', () => {
    const [, second] = play(8, 2);
    // Winners 1-4 meet each other, losers 5-8 meet each other
    expect(second.pairs).toEqual([
      [1, 3],
      [2, 4],
      [5, 7],
      [6, 8],
    ]);
  });

  it('gives the bye to the lowest ranked, once per participant', () => {
    const history = play(5, 4);
    expect(history[0]).toEqual({
      pairs: [
        [1, 3],
        [2, 4],
      ],
      bye: 5,
    });
    const byes = history.map((r) => r.bye);
    expect(new Set(byes).size).toBe(byes.length);
    expect(byes.every((b) => b !== null)).toBe(true);
  });

  it.each([
    [4, 3],
    [6, 5],
    [7, 6],
    [8, 7],
    [16, 6],
  ])('never pairs the same teams twice (%i teams, %i rounds)', (n, rounds) => {
    const history = play(n, rounds);
    const met = history.flatMap((r) =>
      r.pairs.map(([a, b]) => [a, b].sort((x, y) => x - y).join('-')),
    );
    expect(new Set(met).size).toBe(met.length);
    // Everybody plays once per round, or has the bye
    for (const round of history) {
      const playing = [...round.pairs.flat(), round.bye].filter(
        (s) => s !== null,
      );
      expect(new Set(playing).size).toBe(n);
    }
  });

  it('drops to another opponent when the preferred one is already met', () => {
    const entries = fresh(4);
    entries[0] = { ...entries[0], points: 1, met: new Set([2]) };
    entries[1] = { ...entries[1], points: 1, met: new Set([1]) };
    entries[2] = { ...entries[2], met: new Set([4]) };
    entries[3] = { ...entries[3], met: new Set([3]) };
    expect(pairSwiss(entries).pairs).toEqual([
      [1, 3],
      [2, 4],
    ]);
  });

  it('says so when no pairing without a rematch is left', () => {
    const entries = fresh(2).map((e) => ({
      ...e,
      met: new Set([e.seed === 1 ? 2 : 1]),
    }));
    expect(() => pairSwiss(entries)).toThrow('No pairing without a rematch');
  });
});

describe('planSwissRound', () => {
  it('numbers the matches after the rounds before', () => {
    const matches = planSwissRound(
      2,
      [
        [1, 3],
        [2, 4],
      ],
      3,
    );
    expect(matches.map((m) => [m.key, m.label, m.round, m.group])).toEqual([
      ['r2m1', 'Match 3', 2, 0],
      ['r2m2', 'Match 4', 2, 0],
    ]);
  });
});

describe('Swiss standings', () => {
  const won = (winner: string, loser: string): GroupMatch => ({
    participants: [winner, loser],
    decided: true,
    winner,
    score: [1, 0],
  });

  it('counts a bye as a win and ranks by Buchholz on the same points', () => {
    // After 2 rounds of 5. Echo's bye is a win, but over nobody: the
    // lowest Buchholz of the teams on 1 point
    const rows = computeStandings(
      ['alpha', 'bravo', 'charlie', 'delta', 'echo'],
      [
        won('alpha', 'charlie'),
        won('bravo', 'delta'),
        won('alpha', 'bravo'),
        won('charlie', 'delta'),
      ],
      SWISS_POINTS,
      { byes: new Map([['echo', 1]]), buchholz: true },
    );
    expect(
      rows.map((r) => [r.participant, r.points, r.buchholz, r.tiebreak]),
    ).toEqual([
      ['alpha', 2, 2, null],
      // Level on everything with Charlie: the better seed stays ahead
      ['bravo', 1, 2, 'seed'],
      ['charlie', 1, 2, 'buchholz'],
      ['echo', 1, 0, null],
      ['delta', 0, 2, null],
    ]);
    const echo = rows.find((r) => r.participant === 'echo')!;
    expect([echo.played, echo.wins, echo.roundsWon]).toEqual([1, 1, 0]);
  });

  it('uses head-to-head when the Buchholz score is level too', () => {
    const rows = computeStandings(
      ['alpha', 'bravo', 'charlie', 'delta'],
      [won('charlie', 'alpha'), won('bravo', 'delta'), won('alpha', 'delta')],
      SWISS_POINTS,
      { buchholz: true },
    );
    expect(
      rows.map((r) => [r.participant, r.points, r.buchholz, r.tiebreak]),
    ).toEqual([
      ['charlie', 1, 1, 'head_to_head'],
      ['alpha', 1, 1, 'buchholz'],
      ['bravo', 1, 0, null],
      ['delta', 0, 2, null],
    ]);
  });
});
