import { describe, expect, it } from '@jest/globals';
import { computeBracket, type ReportedResult } from './bracket.js';
import { resultWinner } from './result.js';
import {
  computeStandings,
  DEFAULT_POINTS,
  planRoundRobin,
  snakeGroups,
  type GroupMatch,
} from './round-robin.js';

const pairsOf = (plan: ReturnType<typeof planRoundRobin>) =>
  plan.matches.map((m) =>
    m.slots.map((s) => (s.kind === 'seed' ? s.seed : null)),
  );

describe('snakeGroups', () => {
  it('deals the seeds like a snake, so groups are balanced', () => {
    expect(snakeGroups(8, 2)).toEqual([
      [1, 4, 5, 8],
      [2, 3, 6, 7],
    ]);
    expect(snakeGroups(9, 3)).toEqual([
      [1, 6, 7],
      [2, 5, 8],
      [3, 4, 9],
    ]);
  });

  it('keeps one group for everybody', () => {
    expect(snakeGroups(5, 1)).toEqual([[1, 2, 3, 4, 5]]);
  });

  it('refuses groups of fewer than 2', () => {
    expect(() => snakeGroups(5, 3)).toThrow(
      'Each group needs at least 2 participants',
    );
    expect(() => snakeGroups(4, 0)).toThrow();
  });
});

describe('planRoundRobin', () => {
  it.each([2, 3, 4, 5, 6, 7, 8])(
    'makes everybody meet everybody once in a group of %i',
    (size) => {
      const seeds = Array.from({ length: size }, (_, i) => i + 1);
      const plan = planRoundRobin([seeds]);
      const met = pairsOf(plan).map(([a, b]) =>
        [a, b].sort((x, y) => x! - y!).join('-'),
      );
      expect(met).toHaveLength((size * (size - 1)) / 2);
      expect(new Set(met).size).toBe(met.length);
      // Nobody plays twice in a round
      for (const round of new Set(plan.matches.map((m) => m.round))) {
        const playing = plan.matches
          .filter((m) => m.round === round)
          .flatMap((m) => m.slots.map((s) => (s.kind === 'seed' ? s.seed : 0)));
        expect(new Set(playing).size).toBe(playing.length);
      }
      const rounds = size % 2 ? size : size - 1;
      expect(Math.max(...plan.matches.map((m) => m.round))).toBe(rounds);
    },
  );

  it('rests one participant per round in an odd group, each once', () => {
    const plan = planRoundRobin([[1, 2, 3, 4, 5]]);
    expect(plan.rests.map((r) => r.round)).toEqual([1, 2, 3, 4, 5]);
    expect(plan.rests.map((r) => r.seed).sort((a, b) => a - b)).toEqual([
      1, 2, 3, 4, 5,
    ]);
    expect(planRoundRobin([[1, 2, 3, 4]]).rests).toEqual([]);
  });

  it('plays every group in the same rounds and numbers matches round by round', () => {
    const plan = planRoundRobin(snakeGroups(8, 2));
    expect(plan.matches.map((m) => [m.label, m.key, m.round, m.group])).toEqual(
      [
        ['Match 1', 'r1m1', 1, 0],
        ['Match 2', 'r1m2', 1, 0],
        ['Match 3', 'r1m3', 1, 1],
        ['Match 4', 'r1m4', 1, 1],
        ['Match 5', 'r2m1', 2, 0],
        ['Match 6', 'r2m2', 2, 0],
        ['Match 7', 'r2m3', 2, 1],
        ['Match 8', 'r2m4', 2, 1],
        ['Match 9', 'r3m1', 3, 0],
        ['Match 10', 'r3m2', 3, 0],
        ['Match 11', 'r3m3', 3, 1],
        ['Match 12', 'r3m4', 3, 1],
      ],
    );
  });

  it('runs in computeBracket: every match is decided by its result, a draw included', () => {
    const plan = planRoundRobin([[1, 2, 3]]);
    const seeds = new Map([
      [1, 'alpha'],
      [2, 'bravo'],
      [3, 'charlie'],
    ]);
    const results = new Map<string, ReportedResult>(
      plan.matches.map((m, i) => [m.key, { winner: i === 0 ? 'draw' : 1 }]),
    );
    const { outcomes } = computeBracket(plan.matches, seeds, results);
    const states = plan.matches.map((m) => outcomes.get(m.key));
    expect(states[0]).toEqual({ state: 'decided', winner: null, loser: null });
    expect(states.every((o) => o?.state === 'decided')).toBe(true);
  });
});

describe('resultWinner and draws', () => {
  it('reads a tie as a draw only where the stage allows it', () => {
    expect(resultWinner([[2, 2]], null, true)).toBe('draw');
    expect(resultWinner([[2, 2]], null)).toBeNull();
    // A forfeit has no score: it needs a declared winner, never a draw
    expect(resultWinner([], null, true)).toBeNull();
    expect(resultWinner([[3, 1]], null, true)).toBe(1);
  });
});

describe('computeStandings', () => {
  const won = (
    winner: string,
    loser: string,
    score: [number, number] = [2, 0],
  ): GroupMatch => ({
    participants: [winner, loser],
    decided: true,
    winner,
    score,
  });
  const draw = (a: string, b: string, goals = 1): GroupMatch => ({
    participants: [a, b],
    decided: true,
    winner: null,
    score: [goals, goals],
  });
  const ranking = (rows: ReturnType<typeof computeStandings>) =>
    rows.map((r) => [r.participant, r.points, r.tiebreak]);

  it('counts wins, draws and losses with the points of the stage', () => {
    const rows = computeStandings(
      ['alpha', 'bravo', 'charlie'],
      [won('alpha', 'bravo', [3, 1]), draw('bravo', 'charlie', 2)],
      DEFAULT_POINTS,
    );
    expect(rows).toEqual([
      {
        participant: 'alpha',
        rank: 1,
        played: 1,
        wins: 1,
        draws: 0,
        losses: 0,
        roundsWon: 3,
        roundsLost: 1,
        points: 3,
        buchholz: null,
        tiebreak: null,
      },
      {
        participant: 'charlie',
        rank: 2,
        played: 1,
        wins: 0,
        draws: 1,
        losses: 0,
        roundsWon: 2,
        roundsLost: 2,
        points: 1,
        buchholz: null,
        // Same points as Bravo, a better round difference
        tiebreak: 'round_difference',
      },
      {
        participant: 'bravo',
        rank: 3,
        played: 2,
        wins: 0,
        draws: 1,
        losses: 1,
        roundsWon: 3,
        roundsLost: 5,
        points: 1,
        buchholz: null,
        tiebreak: null,
      },
    ]);
  });

  it('uses another points scale', () => {
    const rows = computeStandings(['alpha', 'bravo'], [won('alpha', 'bravo')], {
      win: 2,
      draw: 1,
      loss: 1,
    });
    expect(rows.map((r) => r.points)).toEqual([2, 1]);
  });

  it('separates two participants on the same points by their match', () => {
    // Bravo beat Alpha; both beat Charlie; Charlie beat Delta... Alpha and
    // Bravo have 6 points each, with the same round difference
    const rows = computeStandings(
      ['alpha', 'bravo', 'charlie', 'delta'],
      [
        won('bravo', 'alpha', [1, 0]),
        won('alpha', 'charlie', [1, 0]),
        won('alpha', 'delta', [2, 0]),
        won('bravo', 'charlie', [1, 0]),
        won('delta', 'bravo', [1, 0]),
        won('charlie', 'delta', [1, 0]),
      ],
      DEFAULT_POINTS,
    );
    expect(ranking(rows)).toEqual([
      ['bravo', 6, 'head_to_head'],
      ['alpha', 6, null],
      ['charlie', 3, 'head_to_head'],
      ['delta', 3, null],
    ]);
  });

  it('reads head-to-head among everybody on the same points', () => {
    // A three-way tie where each beat one other: head-to-head is level,
    // the round difference decides, then the rounds won
    const rows = computeStandings(
      ['alpha', 'bravo', 'charlie'],
      [
        won('alpha', 'bravo', [3, 0]),
        won('bravo', 'charlie', [2, 0]),
        won('charlie', 'alpha', [1, 0]),
      ],
      DEFAULT_POINTS,
    );
    expect(ranking(rows)).toEqual([
      ['alpha', 3, 'round_difference'],
      ['bravo', 3, 'rounds_won'],
      ['charlie', 3, null],
    ]);
  });

  it('uses rounds won, then the seed, when everything else is level', () => {
    const byRounds = computeStandings(
      ['alpha', 'bravo'],
      [draw('alpha', 'bravo', 0), draw('bravo', 'alpha', 2)],
      DEFAULT_POINTS,
    );
    // Level on everything: the better seed stays ahead
    expect(ranking(byRounds)).toEqual([
      ['alpha', 2, 'seed'],
      ['bravo', 2, null],
    ]);
    const rows = computeStandings(
      ['alpha', 'bravo', 'charlie'],
      [draw('bravo', 'charlie', 2), draw('alpha', 'charlie', 1)],
      DEFAULT_POINTS,
    );
    expect(ranking(rows)).toEqual([
      ['charlie', 2, null],
      ['bravo', 1, 'rounds_won'],
      ['alpha', 1, null],
    ]);
  });

  it('ignores matches not decided yet', () => {
    const pending: GroupMatch = {
      participants: ['alpha', 'bravo'],
      decided: false,
      winner: null,
      score: null,
    };
    const rows = computeStandings(
      ['alpha', 'bravo'],
      [pending],
      DEFAULT_POINTS,
    );
    expect(rows.map((r) => [r.participant, r.played, r.tiebreak])).toEqual([
      ['alpha', 0, 'seed'],
      ['bravo', 0, null],
    ]);
  });
});
