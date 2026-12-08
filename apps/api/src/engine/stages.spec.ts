import { describe, expect, it } from '@jest/globals';
import { computeBracket, slotKey } from './bracket.js';
import { planDoubleElimination } from './double-elimination.js';
import { planSingleElimination } from './single-elimination.js';
import {
  autoPlacements,
  placementKey,
  plannedMatches,
  planFinalStage,
  stageComplete,
} from './stages.js';

// First-round slots as "1A", "2B"...: rank then group letter
const origins = (plan: ReturnType<typeof planFinalStage>) =>
  plan
    .filter((m) => m.bracket === 'winners' && m.round === 1)
    .map((m) =>
      m.slots.map((s) =>
        s.kind === 'rank'
          ? `${s.rank}${String.fromCharCode(64 + s.group)}`
          : s.kind,
      ),
    );

describe('autoPlacements', () => {
  it('takes the first of every group, then the second', () => {
    expect(autoPlacements(3, 2)).toEqual([
      { group: 1, rank: 1 },
      { group: 2, rank: 1 },
      { group: 3, rank: 1 },
      { group: 1, rank: 2 },
      { group: 2, rank: 2 },
      { group: 3, rank: 2 },
    ]);
  });

  it('keeps two teams of a group apart in the first round, with 2 or 4 groups', () => {
    const plan = (groups: number) =>
      planFinalStage(
        planSingleElimination(groups * 2),
        autoPlacements(groups, 2),
        1,
      );
    expect(origins(plan(2))).toEqual([
      ['1A', '2B'],
      ['1B', '2A'],
    ]);
    expect(origins(plan(4))).toEqual([
      ['1A', '2D'],
      ['1D', '2A'],
      ['1B', '2C'],
      ['1C', '2B'],
    ]);
  });
});

describe('planFinalStage', () => {
  it('names a rank in every first-round slot and keeps the byes', () => {
    // 3 qualified: the best one has a bye
    const plan = planFinalStage(
      planSingleElimination(3),
      autoPlacements(1, 3),
      1,
    );
    expect(origins(plan)).toEqual([
      ['1A', 'bye'],
      ['2A', '3A'],
    ]);
  });

  it('numbers its matches after the stage before', () => {
    const plan = planFinalStage(
      planDoubleElimination(4, { grandFinalReset: true }),
      autoPlacements(2, 2),
      13,
    );
    expect(plan.map((m) => m.label)).toEqual(
      Array.from({ length: plan.length }, (_, i) => `Match ${13 + i}`),
    );
    // Later rounds still read the matches of the final
    expect(plan.find((m) => m.key === 'r2m1')?.slots).toEqual([
      { kind: 'winner', match: 'r1m1' },
      { kind: 'winner', match: 'r1m2' },
    ]);
  });
});

describe('computeBracket with ranks', () => {
  const plan = planFinalStage(
    planSingleElimination(4),
    autoPlacements(2, 2),
    1,
  );

  it('leaves the slots open until the stage before is complete', () => {
    const { slots, outcomes } = computeBracket(plan, new Map());
    expect(slots.get(slotKey('r1m1', 1))).toEqual({
      participant: null,
      state: 'open',
      resolvedFrom: 'none',
    });
    expect(outcomes.get('r1m1')?.state).toBe('pending');
  });

  it('places who finished at each rank', () => {
    const qualified = new Map([
      [placementKey(1, 1), 'A1'],
      [placementKey(1, 2), 'A2'],
      [placementKey(2, 1), 'B1'],
      [placementKey(2, 2), 'B2'],
    ]);
    const { slots } = computeBracket(plan, new Map(), new Map(), qualified);
    expect(slots.get(slotKey('r1m1', 1))).toEqual({
      participant: 'A1',
      state: 'assigned',
      resolvedFrom: 'stage_rank',
    });
    expect(slots.get(slotKey('r1m1', 2))?.participant).toBe('B2');
    expect(slots.get(slotKey('r1m2', 1))?.participant).toBe('B1');
  });
});

describe('stageComplete', () => {
  it('needs every planned match decided, a skipped reset included', () => {
    expect(stageComplete(['decided', 'skipped'], 2)).toBe(true);
    expect(stageComplete(['decided', 'pending'], 2)).toBe(false);
    expect(stageComplete(['decided', 'stale'], 2)).toBe(false);
  });

  it('waits for the Swiss rounds not paired yet', () => {
    const swiss = { format: 'swiss', params: { rounds: 3 } };
    // 5 teams: 2 matches a round, one team has the bye
    expect(plannedMatches(swiss, 2, 5)).toBe(6);
    expect(stageComplete(['decided', 'decided'], 6)).toBe(false);
    expect(plannedMatches({ format: 'round_robin', params: {} }, 6, 4)).toBe(6);
  });
});
