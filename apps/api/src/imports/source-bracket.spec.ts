import { describe, expect, it } from '@jest/globals';
import { sourceEvent } from '../../test/source-fixtures.js';
import {
  checkPhases,
  planStage,
  rankEntrants,
  setScores,
} from './source-bracket.js';

const stageOf = (options: Parameters<typeof sourceEvent>[0]) => {
  const event = sourceEvent(options);
  return planStage(event.phases[0], event.entrants);
};

describe('rankEntrants', () => {
  it('ranks by seed, then puts the unseeded after them, by id', () => {
    const ranks = rankEntrants([
      { id: 'c', name: 'C', seed: null, players: [] },
      { id: 'b', name: 'B', seed: 7, players: [] },
      { id: 'a', name: 'A', seed: null, players: [] },
      { id: 'd', name: 'D', seed: 2, players: [] },
    ]);
    expect([...ranks]).toEqual([
      ['d', 1],
      ['b', 2],
      ['a', 3],
      ['c', 4],
    ]);
  });
});

describe('single elimination', () => {
  it.each([2, 3, 4, 5, 6, 7, 8, 11, 16, 23])(
    'places every set of a bracket of %i, byes included',
    (entrants) => {
      const result = stageOf({ entrants });
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      // One match is played for each entrant but the champion
      expect(result.plan.played).toHaveLength(entrants - 1);
      expect(result.plan.format).toBe('single_elim');
    },
  );

  it('puts each played set on the match with the same teams', () => {
    const result = stageOf({ entrants: 4 });
    if (!result.ok) throw new Error('refused');
    const final = result.plan.played.find((s) => s.round === 2)!;
    expect(final).toMatchObject({
      bracket: 'winners',
      position: 1,
      winnerEntrantId: 'e01',
      loserEntrantId: 'e02',
    });
    const first = result.plan.played.filter((s) => s.round === 1);
    expect(first.map((s) => [s.position, s.winnerEntrantId])).toEqual(
      expect.arrayContaining([
        [1, 'e01'],
        [2, 'e02'],
      ]),
    );
  });

  it('keeps only the sets that were played', () => {
    const result = stageOf({ entrants: 8, played: 3 });
    if (!result.ok) throw new Error('refused');
    expect(result.plan.played).toHaveLength(3);
    expect(result.plan.matches).toHaveLength(7);
  });

  it('plans an event without seeds, by the order of its entrants', () => {
    const result = stageOf({ entrants: 6, unseeded: true });
    expect(result.ok).toBe(true);
  });

  it('refuses a set that is not on the bracket built from the seeds', () => {
    const event = sourceEvent({ entrants: 8 });
    const first = event.phases[0].groups[0].sets.find((s) => s.round === 1)!;
    // The same seed on both sides: no such match
    first.slots[1].entrantId = first.slots[0].entrantId;
    first.slots[1].seed = first.slots[0].seed;
    const result = planStage(event.phases[0], event.entrants);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.problems[0].code).toBe('unknown_structure');
  });

  it('refuses two sets for the same match', () => {
    const event = sourceEvent({ entrants: 4 });
    const sets = event.phases[0].groups[0].sets;
    sets.push({ ...sets[0], id: 'again' });
    const result = planStage(event.phases[0], event.entrants);
    expect(result).toMatchObject({
      ok: false,
      problems: [{ code: 'duplicate_set' }],
    });
  });

  it('refuses a phase with several brackets', () => {
    const event = sourceEvent({ entrants: 4 });
    const phase = event.phases[0];
    phase.groups.push({ ...phase.groups[0], id: 'group-2' });
    expect(planStage(phase, event.entrants)).toMatchObject({
      ok: false,
      problems: [{ code: 'several_groups' }],
    });
  });
});

describe('double elimination', () => {
  it.each([4, 8, 16])('places every set of a bracket of %i', (entrants) => {
    const result = stageOf({ format: 'double_elim', entrants });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.plan.format).toBe('double_elim');
    expect(result.plan.grandFinalReset).toBe(true);
    // The better seed wins everything: the reset is not played
    expect(result.plan.played).toHaveLength(2 * (entrants - 1));
    expect(result.plan.played.some((s) => s.bracket === 'losers')).toBe(true);
    expect(result.plan.played.some((s) => s.bracket === 'grand_final')).toBe(
      true,
    );
  });

  it('plans a grand final without a reset when the source has none', () => {
    const event = sourceEvent({ format: 'double_elim', entrants: 4 });
    const sets = event.phases[0].groups[0].sets;
    event.phases[0].groups[0].sets = sets.filter(
      (s) => s.label !== 'Grand Final Reset',
    );
    const result = planStage(event.phases[0], event.entrants);
    expect(result.ok && result.plan.grandFinalReset).toBe(false);
  });
});

describe('round robin', () => {
  it('turns each group of the source into a group', () => {
    const result = stageOf({ format: 'round_robin', entrants: 6, groups: 2 });
    if (!result.ok) throw new Error('refused');
    expect(result.plan.groups).toEqual([
      [1, 4, 5],
      [2, 3, 6],
    ]);
    // 3 matches in each group of 3
    expect(result.plan.played).toHaveLength(6);
  });

  it('refuses an entrant who plays in no group', () => {
    const event = sourceEvent({
      format: 'round_robin',
      entrants: 6,
      groups: 2,
    });
    event.entrants.push({ id: 'e99', name: 'Absent', seed: 7, players: [] });
    expect(planStage(event.phases[0], event.entrants)).toMatchObject({
      ok: false,
      problems: [{ code: 'entrant_without_group' }],
    });
  });
});

describe('the best-of of a round', () => {
  it('is read from the games the winners won', () => {
    const result = stageOf({ entrants: 4 });
    if (!result.ok) throw new Error('refused');
    // Every winner won 2 games: first to 2, a best of 3
    expect(result.plan.bestOf).toEqual(
      expect.arrayContaining([
        { bracket: 'winners', round: 1, bestOf: 3 },
        { bracket: 'winners', round: 2, bestOf: 3 },
      ]),
    );
  });

  it('is a best of 1 when no score was given', () => {
    const event = sourceEvent({ entrants: 4 });
    for (const set of event.phases[0].groups[0].sets) {
      set.slots.forEach((s) => (s.score = null));
    }
    const result = planStage(event.phases[0], event.entrants);
    if (!result.ok) throw new Error('refused');
    expect(result.plan.bestOf.every((r) => r.bestOf === 1)).toBe(true);
  });
});

describe('setScores', () => {
  it('gives the winner the games to win and keeps what the loser won', () => {
    expect(setScores({ winnerScore: 2, loserScore: 1 }, 3)).toEqual([2, 1]);
    expect(setScores({ winnerScore: 3, loserScore: 0 }, 5)).toEqual([3, 0]);
  });

  it('fills a disqualification, which has no score', () => {
    expect(setScores({ winnerScore: null, loserScore: null }, 3)).toEqual([
      2, 0,
    ]);
  });

  it('never lets the loser reach the games to win', () => {
    expect(setScores({ winnerScore: 3, loserScore: 2 }, 3)).toEqual([2, 1]);
  });
});

describe('checkPhases', () => {
  const phase = (format: string, sourceFormat = 'X') => ({
    id: '1',
    name: 'Poules',
    format: format as 'other',
    sourceFormat,
    groups: [],
  });

  it('accepts no phase: the bracket is not made yet', () => {
    expect(checkPhases([])).toEqual([]);
  });

  it('accepts one phase of a known format', () => {
    expect(checkPhases([phase('double_elim')])).toEqual([]);
  });

  it('refuses a format it does not build, naming it', () => {
    expect(checkPhases([phase('other', 'MATCHMAKING')])).toEqual([
      expect.objectContaining({
        code: 'unsupported_format',
        params: { phase: 'Poules', format: 'MATCHMAKING' },
      }),
    ]);
    expect(checkPhases([phase('swiss', 'SWISS')])[0].code).toBe(
      'unsupported_format',
    );
  });

  it('refuses an event with several phases', () => {
    expect(checkPhases([phase('single_elim'), phase('single_elim')])).toEqual([
      expect.objectContaining({ code: 'several_phases', params: { count: 2 } }),
    ]);
  });
});
