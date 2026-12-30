import { describe, expect, it } from '@jest/globals';
import { computeBracket, slotKey, type ReportedResult } from './bracket.js';
import { planDoubleElimination, scoringRound } from './double-elimination.js';
import type { Feeder, PlannedMatch } from './single-elimination.js';

const seeds = (n: number) =>
  new Map(Array.from({ length: n }, (_, i) => [i + 1, `team-${i + 1}`]));

const describeFeeder = (feeder: Feeder) => {
  switch (feeder.kind) {
    case 'seed':
      return `seed ${feeder.seed}`;
    case 'bye':
      return 'bye';
    case 'winner':
      return `W ${feeder.match}`;
    case 'loser':
      return `L ${feeder.match}`;
  }
};

const shape = (plan: PlannedMatch[]) =>
  plan.map((m) => [m.key, m.label, ...m.slots.map(describeFeeder)]);

const hasBye = (m: PlannedMatch) => m.slots.some((s) => s.kind === 'bye');

// Plays the whole stage: each time a match can be played, slot 1 wins,
// except where `slot2Wins` says otherwise. Returns every result and how
// many matches each participant lost.
function play(
  plan: PlannedMatch[],
  n: number,
  slot2Wins: (match: PlannedMatch) => boolean = () => false,
) {
  const results = new Map<string, ReportedResult>();
  for (;;) {
    const { slots, outcomes } = computeBracket(plan, seeds(n), results);
    const next = plan.find(
      (m) =>
        !results.has(m.key) &&
        outcomes.get(m.key)!.state === 'pending' &&
        [1, 2].every(
          (s) => slots.get(slotKey(m.key, s as 1 | 2))!.state === 'assigned',
        ),
    );
    if (!next) {
      const losses = new Map<string, number>();
      for (const outcome of outcomes.values()) {
        if (outcome.loser) {
          losses.set(outcome.loser, (losses.get(outcome.loser) ?? 0) + 1);
        }
      }
      return { slots, outcomes, results, losses };
    }
    results.set(next.key, { winner: slot2Wins(next) ? 2 : 1 });
  }
}

describe('planDoubleElimination', () => {
  it('plans 4 participants: winners, losers and grand final with a reset', () => {
    expect(shape(planDoubleElimination(4, { grandFinalReset: true }))).toEqual([
      ['r1m1', 'Match 1', 'seed 1', 'seed 4'],
      ['r1m2', 'Match 2', 'seed 2', 'seed 3'],
      ['r2m1', 'Match 3', 'W r1m1', 'W r1m2'],
      ['lr1m1', 'Match 4', 'L r1m1', 'L r1m2'],
      ['lr2m1', 'Match 5', 'W lr1m1', 'L r2m1'],
      ['gr1m1', 'Match 6', 'W r2m1', 'W lr2m1'],
      ['gr2m1', 'Match 7', 'W r2m1', 'W lr2m1'],
    ]);
    const reset = planDoubleElimination(4, { grandFinalReset: true }).at(-1);
    expect(reset?.resetOf).toBe('gr1m1');
  });

  it('plans the grand final without a reset when the stage says so', () => {
    const plan = planDoubleElimination(4, { grandFinalReset: false });
    expect(plan.filter((m) => m.bracket === 'grand_final')).toHaveLength(1);
    expect(plan.some((m) => m.resetOf)).toBe(false);
  });

  it('drops the losers of 8 participants in reversed order first', () => {
    const plan = planDoubleElimination(8, { grandFinalReset: false });
    expect(shape(plan.filter((m) => m.bracket === 'losers'))).toEqual([
      ['lr1m1', 'Match 8', 'L r1m1', 'L r1m2'],
      ['lr1m2', 'Match 9', 'L r1m3', 'L r1m4'],
      // The loser of the top semi-final meets the bottom half
      ['lr2m1', 'Match 10', 'W lr1m1', 'L r2m2'],
      ['lr2m2', 'Match 11', 'W lr1m2', 'L r2m1'],
      ['lr3m1', 'Match 12', 'W lr2m1', 'W lr2m2'],
      ['lr4m1', 'Match 13', 'W lr3m1', 'L r3m1'],
    ]);
  });

  it('swaps halves in the second drop round', () => {
    const plan = planDoubleElimination(16, { grandFinalReset: false });
    const drop = plan.filter((m) => m.bracket === 'losers' && m.round === 4);
    expect(drop.map((m) => describeFeeder(m.slots[1]))).toEqual([
      'L r3m2',
      'L r3m1',
    ]);
    const firstDrop = plan.filter(
      (m) => m.bracket === 'losers' && m.round === 2,
    );
    expect(firstDrop.map((m) => describeFeeder(m.slots[1]))).toEqual([
      'L r2m4',
      'L r2m3',
      'L r2m2',
      'L r2m1',
    ]);
  });

  it('plays 2 participants twice, with no losers bracket', () => {
    expect(shape(planDoubleElimination(2, { grandFinalReset: false }))).toEqual(
      [
        ['r1m1', 'Match 1', 'seed 1', 'seed 2'],
        ['gr1m1', 'Match 2', 'W r1m1', 'L r1m1'],
      ],
    );
  });

  it.each([5, 13])(
    'removes losers bracket matches left without opponent for %i participants',
    (n) => {
      const plan = planDoubleElimination(n, { grandFinalReset: false });
      expect(plan.filter((m) => m.bracket !== 'winners' && hasBye(m))).toEqual(
        [],
      );
      // No feeder points to a removed match
      const keys = new Set(plan.map((m) => m.key));
      for (const feeder of plan.flatMap((m) => m.slots)) {
        if (feeder.kind === 'winner' || feeder.kind === 'loser') {
          expect(keys.has(feeder.match)).toBe(true);
        }
      }
      // Rounds of the losers bracket start at 1, without gaps
      const rounds = [
        ...new Set(
          plan.filter((m) => m.bracket === 'losers').map((m) => m.round),
        ),
      ];
      expect(rounds).toEqual(rounds.map((_, i) => i + 1));
    },
  );

  it.each([
    [4, 6],
    [5, 8],
    [8, 14],
    [13, 24],
  ])(
    'has %i participants play %i matches before any reset (2n - 2)',
    (n, played) => {
      const plan = planDoubleElimination(n, { grandFinalReset: true });
      const real = plan.filter((m) => !hasBye(m) && !m.resetOf);
      expect(real).toHaveLength(played);
    },
  );

  it('rejects fewer than 2 participants', () => {
    expect(() => planDoubleElimination(1, { grandFinalReset: true })).toThrow();
  });
});

describe('double elimination in computeBracket', () => {
  it.each(Array.from({ length: 16 }, (_, i) => i + 2))(
    'puts every participant but the champion out after 2 losses (%i participants)',
    (n) => {
      const plan = planDoubleElimination(n, { grandFinalReset: true });
      // Upsets here and there, so losers bracket sides win too
      const { outcomes, losses } = play(
        plan,
        n,
        (m) => (m.round + m.position) % 3 === 0,
      );
      for (const m of plan) {
        expect(['decided', 'skipped']).toContain(outcomes.get(m.key)!.state);
      }
      const champion = [...outcomes.entries()]
        .filter(([key]) => key.startsWith('g'))
        .map(([, o]) => o.winner)
        .filter(Boolean)
        .at(-1)!;
      for (let seed = 1; seed <= n; seed++) {
        const team = `team-${seed}`;
        const lost = losses.get(team) ?? 0;
        if (team === champion) {
          expect(lost).toBeLessThanOrEqual(1);
        } else {
          expect(lost).toBe(2);
        }
      }
    },
  );

  it('sends the loser of a winners bracket match to its losers bracket slot', () => {
    const plan = planDoubleElimination(4, { grandFinalReset: true });
    const { slots } = computeBracket(
      plan,
      seeds(4),
      new Map([['r1m1', { winner: 2 }]]),
    );
    expect(slots.get(slotKey('lr1m1', 1))).toEqual({
      participant: 'team-1',
      state: 'assigned',
      resolvedFrom: 'feeder',
    });
    expect(slots.get(slotKey('r2m1', 1))?.participant).toBe('team-4');
  });

  it('skips the reset when the winners bracket side wins the grand final', () => {
    const plan = planDoubleElimination(4, { grandFinalReset: true });
    const { outcomes, slots } = play(plan, 4);
    expect(outcomes.get('gr1m1')).toMatchObject({
      state: 'decided',
      winner: 'team-1',
    });
    expect(outcomes.get('gr2m1')).toEqual({
      state: 'skipped',
      winner: null,
      loser: null,
    });
    expect(slots.get(slotKey('gr2m1', 1))?.state).toBe('open');
  });

  it('plays the reset when the losers bracket side wins the grand final', () => {
    const plan = planDoubleElimination(4, { grandFinalReset: true });
    const { outcomes, slots } = play(plan, 4, (m) => m.key === 'gr1m1');
    expect(outcomes.get('gr1m1')?.winner).toBe('team-4');
    // Same two participants, same sides, played again
    expect(
      [1, 2].map((s) => slots.get(slotKey('gr2m1', s as 1 | 2))?.participant),
    ).toEqual(['team-1', 'team-4']);
    expect(outcomes.get('gr2m1')).toMatchObject({
      state: 'decided',
      winner: 'team-1',
    });
  });

  it('waits for the grand final before telling whether the reset is played', () => {
    const plan = planDoubleElimination(4, { grandFinalReset: true });
    const { outcomes } = computeBracket(plan, seeds(4));
    expect(outcomes.get('gr2m1')?.state).toBe('pending');
  });

  it('keeps a losers bracket slot open while its winners match is stale', () => {
    const plan = planDoubleElimination(4, { grandFinalReset: false });
    const { slots } = computeBracket(
      plan,
      seeds(4),
      new Map([['r1m1', { winner: 1, entrants: ['team-9', 'team-4'] }]]),
    );
    expect(slots.get(slotKey('lr1m1', 1))?.state).toBe('open');
  });
});

describe('scoringRound', () => {
  it('makes later matches worth more, the grand final most', () => {
    // 8 participants: 3 winners rounds, 4 losers rounds
    expect(
      [1, 2, 3].map((round) => scoringRound({ bracket: 'winners', round }, 3)),
    ).toEqual([1, 2, 3]);
    expect(
      [1, 2, 3, 4].map((round) =>
        scoringRound({ bracket: 'losers', round }, 3),
      ),
    ).toEqual([1, 2, 2, 3]);
    expect(scoringRound({ bracket: 'grand_final', round: 2 }, 3)).toBe(4);
  });
});

describe('oddDrops', () => {
  const dropsOf = (oddDrops?: 'half_shift' | 'reverse_half_shift') =>
    planDoubleElimination(16, { grandFinalReset: true, oddDrops })
      .filter((m) => m.key.startsWith('lr4'))
      .map((m) =>
        m.slots
          .filter((f) => f.kind === 'loser')
          .map((f) => (f.kind === 'loser' ? f.match : '')),
      );

  it('shifts the losers of an odd round by half, by default', () => {
    expect(dropsOf()).toEqual([['r3m2'], ['r3m1']]);
  });

  it('reverses them first when asked, as an imported bracket does', () => {
    expect(dropsOf('reverse_half_shift')).toEqual([['r3m1'], ['r3m2']]);
  });

  it('leaves the even rounds alone', () => {
    const even = (oddDrops?: 'half_shift' | 'reverse_half_shift') =>
      planDoubleElimination(16, { grandFinalReset: true, oddDrops })
        .filter((m) => m.key.startsWith('lr2'))
        .map((m) => m.slots);
    expect(even('reverse_half_shift')).toEqual(even());
  });
});
