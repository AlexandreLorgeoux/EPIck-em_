import { describe, expect, it } from '@jest/globals';
import { planOf, type PlannedStage } from './bracket-plan.js';

const stage = (over: Partial<PlannedStage>): PlannedStage => ({
  format: 'single_elim',
  seedingMode: 'auto',
  advanceCount: null,
  params: {},
  pools: 0,
  bestOf: 1,
  ...over,
});

describe('planOf', () => {
  it('has no plan without stages', () => {
    expect(planOf([])).toBeNull();
  });

  it('keeps the format, the seeding and the best-of', () => {
    expect(planOf([stage({ seedingMode: 'manual', bestOf: 3 })])).toEqual({
      format: 'single_elim',
      seeding: 'manual',
      bestOf: 3,
    });
  });

  it('keeps the grand final reset of a double elimination', () => {
    expect(
      planOf([
        stage({ format: 'double_elim', params: { grandFinalReset: false } }),
      ]),
    ).toMatchObject({ format: 'double_elim', grandFinalReset: false });
  });

  it('keeps the groups and points of a round robin, then its final', () => {
    expect(
      planOf([
        stage({
          format: 'round_robin',
          pools: 2,
          advanceCount: 4,
          params: { points: { win: 3, draw: 1, loss: 0 } },
        }),
        stage({
          format: 'double_elim',
          seedingMode: 'manual',
          bestOf: 5,
          params: { grandFinalReset: true },
        }),
      ]),
    ).toEqual({
      format: 'round_robin',
      seeding: 'auto',
      bestOf: 1,
      groups: 2,
      points: { win: 3, draw: 1, loss: 0 },
      finalStage: {
        format: 'double_elim',
        seeding: 'manual',
        bestOf: 5,
        perGroup: 2,
        grandFinalReset: true,
      },
    });
  });

  it('keeps the rounds of a Swiss stage', () => {
    expect(
      planOf([stage({ format: 'swiss', params: { rounds: 4 } })]),
    ).toMatchObject({ format: 'swiss', rounds: 4 });
  });

  it('keeps the rounds, lobbies, points and cuts of an FFA stage', () => {
    expect(
      planOf([
        stage({
          format: 'ffa',
          params: {
            rounds: 3,
            lobbySize: 8,
            points: [10, 6, 3],
            cuts: [{ afterRound: 2, keep: 8 }],
            lobbies: 4,
          },
        }),
      ]),
    ).toEqual({
      format: 'ffa',
      seeding: 'auto',
      bestOf: 1,
      rounds: 3,
      lobbySize: 8,
      placementPoints: [10, 6, 3],
      cuts: [{ afterRound: 2, keep: 8 }],
    });
  });

  it('leaves out settings it cannot read', () => {
    expect(
      planOf([stage({ format: 'swiss', params: { rounds: 'four' } })]),
    ).toEqual({ format: 'swiss', seeding: 'auto', bestOf: 1 });
  });
});
