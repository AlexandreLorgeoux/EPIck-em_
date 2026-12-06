import { describe, expect, it } from '@jest/globals';
import { BadRequestException } from '@nestjs/common';
import {
  checkRounds,
  roundStatRows,
  statField,
  statValue,
  type Roster,
  type StatDefinition,
} from './result-rounds.js';

// The field and message of the 400 a call throws
const errorOf = (call: () => unknown) => {
  try {
    call();
  } catch (caught) {
    const body = (caught as BadRequestException).getResponse() as {
      errors: Record<string, string[]>;
    };
    const [field, [message]] = Object.entries(body.errors)[0];
    return { field, message };
  }
  throw new Error('expected a 400');
};

const rounds = (...scores: [number, number][]) =>
  scores.map((s) => ({ scores: s }));

describe('checkRounds', () => {
  it('takes one round matching the score of a best of 1', () => {
    expect(() => checkRounds(rounds([13, 9]), [13, 9], 1, 'M1')).not.toThrow();
  });

  it('refuses several rounds in a best of 1', () => {
    expect(
      errorOf(() => checkRounds(rounds([1, 0], [1, 0]), [1, 0], 1, 'M1')),
    ).toEqual({
      field: 'rounds',
      message: 'M1 is a best of 1: enter one round',
    });
  });

  it('takes the games of a best of 3 that add up to the score', () => {
    expect(() =>
      checkRounds(rounds([13, 9], [7, 13], [13, 11]), [2, 1], 3, 'M1'),
    ).not.toThrow();
  });

  it('refuses rounds that do not add up to the score', () => {
    expect(
      errorOf(() => checkRounds(rounds([13, 9], [13, 7]), [2, 1], 3, 'M1')),
    ).toEqual({
      field: 'scores',
      message: 'scores must match the rounds: 2-0',
    });
  });

  it('refuses a tied game in a best-of, on that round', () => {
    expect(
      errorOf(() => checkRounds(rounds([13, 9], [12, 12]), [2, 0], 3, 'M1')),
    ).toEqual({
      field: 'rounds.1.scores',
      message: 'round 2 cannot end in a tie: enter the score that decided it',
    });
  });

  it('refuses a game played after the match was decided', () => {
    expect(
      errorOf(() =>
        checkRounds(rounds([13, 9], [13, 7], [2, 13]), [2, 1], 3, 'M1'),
      ),
    ).toEqual({
      field: 'rounds.2.scores',
      message: 'round 3 was not played: the match was over after round 2',
    });
  });

  it('refuses more rounds than the best-of', () => {
    expect(
      errorOf(() =>
        checkRounds(
          rounds([1, 0], [0, 1], [1, 0], [0, 1], [1, 0], [0, 1]),
          [3, 3],
          5,
          'M1',
        ),
      ).field,
    ).toBe('rounds');
  });
});

describe('roundStatRows', () => {
  const stat = (
    id: string,
    type: StatDefinition['type'],
    scope: StatDefinition['scope'],
    extra: Partial<StatDefinition> = {},
  ): StatDefinition => ({
    id,
    name: id.toUpperCase(),
    type,
    scope,
    options: [],
    hidden: false,
    ...extra,
  });
  const stats = new Map(
    [
      stat('map', 'choice', 'round', { options: ['Ascent', 'Bind'] }),
      stat('rounds', 'number', 'team'),
      stat('kills', 'number', 'player'),
      stat('mvp', 'player', 'round'),
      stat('old', 'number', 'round', { hidden: true }),
    ].map((s) => [s.id, s]),
  );
  const roster: Roster = new Map([
    ['p1', { handle: 'Nova', slot: 1 }],
    ['p2', { handle: 'Orion', slot: 2 }],
  ]);
  const rows = (values: Parameters<typeof roundStatRows>[1]) =>
    roundStatRows(0, values, stats, roster);

  it('puts each value in the column of its type, with its subject', () => {
    expect(
      rows([
        { statId: 'map', value: 'Bind' },
        { statId: 'rounds', slot: 2, value: 13 },
        { statId: 'kills', playerId: 'p1', value: 21 },
        { statId: 'mvp', value: 'p2' },
      ]),
    ).toEqual([
      expect.objectContaining({ statId: 'map', choiceValue: 'Bind' }),
      expect.objectContaining({
        statId: 'rounds',
        slotPosition: 2,
        numberValue: 13,
      }),
      expect.objectContaining({
        statId: 'kills',
        playerId: 'p1',
        numberValue: 21,
      }),
      expect.objectContaining({ statId: 'mvp', playerValueId: 'p2' }),
    ]);
  });

  it.each([
    [
      { statId: 'zzz', value: 1 },
      'statId is not a statistic of the game played',
    ],
    [{ statId: 'map', value: 'Haven' }, 'MAP must be one of its listed values'],
    [
      { statId: 'rounds', value: 3 },
      'ROUNDS is recorded per team: give the slot',
    ],
    [
      { statId: 'kills', slot: 1 as const, value: 3 },
      'KILLS is recorded per player: give the player',
    ],
    [
      { statId: 'kills', playerId: 'p9', value: 3 },
      'playerId is not a player of this match',
    ],
    [
      { statId: 'kills', playerId: 'p1', value: 2.5 },
      'KILLS must be a whole number',
    ],
    [{ statId: 'mvp', value: 'p9' }, 'MVP must be a player of this match'],
    [
      { statId: 'map', slot: 1 as const, value: 'Bind' },
      'MAP is recorded for the round, not for a team or player',
    ],
    [{ statId: 'old', value: 1 }, 'OLD is hidden: it is no longer recorded'],
  ])('refuses %j', (value, message) => {
    expect(errorOf(() => rows([value]))).toEqual({
      field: statField(0, value),
      message,
    });
  });

  it('refuses the same value twice', () => {
    expect(
      errorOf(() =>
        rows([
          { statId: 'rounds', slot: 1, value: 13 },
          { statId: 'rounds', slot: 1, value: 12 },
        ]),
      ),
    ).toEqual({
      field: 'rounds.0.stats.rounds.1',
      message: 'ROUNDS is entered twice',
    });
  });

  it('keeps a hidden statistic the previous version recorded', () => {
    expect(
      roundStatRows(
        0,
        [{ statId: 'old', value: 4 }],
        stats,
        roster,
        new Set(['old']),
      ),
    ).toEqual([expect.objectContaining({ numberValue: 4 })]);
  });

  it('gives back a saved value in the shape the form sends', () => {
    const [row] = rows([{ statId: 'kills', playerId: 'p1', value: 21 }]);
    expect(statValue(row)).toEqual({
      statId: 'kills',
      playerId: 'p1',
      value: 21,
    });
  });
});
