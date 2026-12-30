import { describe, expect, it } from '@jest/globals';
import { planDoubleElimination } from './double-elimination.js';
import {
  concernedMatches,
  countRanges,
  finalPlaces,
  meets,
  questionLock,
  questionOptions,
  type QuestionFacts,
  type QuestionMatch,
  type QuestionStage,
} from './questions.js';
import {
  planSingleElimination,
  type PlannedMatch,
} from './single-elimination.js';

const ids = (count: number) =>
  Array.from({ length: count }, (_, i) => `p${i + 1}`);

const match = (over: Partial<QuestionMatch> = {}): QuestionMatch => ({
  bracket: 'winners',
  round: 1,
  bestOf: 1,
  bye: false,
  scheduledAt: null,
  played: false,
  participants: [],
  ...over,
});

const stage = (over: Partial<QuestionStage> = {}): QuestionStage => ({
  format: 'single_elim',
  params: {},
  groups: 0,
  members: 0,
  advanceCount: null,
  matches: [match()],
  ...over,
});

const planned = (plan: PlannedMatch[], bestOf = 1) =>
  plan.map((m) =>
    match({
      bracket: m.bracket,
      round: m.round,
      bestOf,
      bye: m.slots.some((s) => s.kind === 'bye'),
    }),
  );

const single = (count: number, bestOf = 1): QuestionFacts => ({
  stages: [stage({ matches: planned(planSingleElimination(count), bestOf) })],
  participants: ids(count),
  choiceStats: [],
});

const double = (count: number): QuestionFacts => ({
  stages: [
    stage({
      format: 'double_elim',
      matches: planned(planDoubleElimination(count, { grandFinalReset: true })),
    }),
  ],
  participants: ids(count),
  choiceStats: [],
});

const groups = (count: number, teams: number): QuestionFacts => ({
  stages: [stage({ format: 'round_robin', groups: count, members: teams })],
  participants: ids(teams),
  choiceStats: [],
});

const spans = (facts: QuestionFacts) =>
  finalPlaces(facts).map(({ min, max }) =>
    min === max ? `${min}` : `${min}-${max}`,
  );

describe('meets', () => {
  it('needs a bracket', () => {
    expect(
      meets({}, { stages: [], participants: ids(4), choiceStats: [] }),
    ).toBe(false);
  });

  it('needs one order of everybody for a winner or a place', () => {
    expect(meets({ singleRanking: true }, single(4))).toBe(true);
    expect(meets({ singleRanking: true }, groups(1, 4))).toBe(true);
    expect(meets({ singleRanking: true }, groups(2, 8))).toBe(false);
  });

  it('needs a final whose teams are not known in advance', () => {
    expect(meets({ finalMatch: true }, single(4))).toBe(true);
    expect(meets({ finalMatch: true }, single(2))).toBe(false);
    expect(meets({ finalMatch: true }, groups(1, 4))).toBe(false);
  });

  it('needs matches of several rounds, not lobbies', () => {
    expect(meets({ bestOf: 3 }, single(4))).toBe(false);
    expect(meets({ bestOf: 3 }, single(4, 3))).toBe(true);
  });

  it('needs a statistic to choose in a list, in duels', () => {
    const choiceStats = [{ id: 's', name: 'Carte', options: ['A', 'B'] }];
    expect(meets({ choiceStat: true }, single(4))).toBe(false);
    expect(meets({ choiceStat: true }, { ...single(4), choiceStats })).toBe(
      true,
    );
    expect(
      meets(
        { choiceStat: true },
        { ...single(4), stages: [stage({ format: 'ffa' })], choiceStats },
      ),
    ).toBe(false);
  });
});

describe('finalPlaces', () => {
  it('groups those out in the same round of a single elimination', () => {
    expect(spans(single(2))).toEqual(['1', '2']);
    expect(spans(single(8))).toEqual(['1', '2', '3-4', '5-8']);
    // Two byes: only two teams lose in round 1
    expect(spans(single(6))).toEqual(['1', '2', '3-4', '5-6']);
  });

  it('follows the losers bracket of a double elimination', () => {
    expect(spans(double(2))).toEqual(['1', '2']);
    expect(spans(double(8))).toEqual(['1', '2', '3', '4', '5-6', '7-8']);
  });

  it('covers every place once, whatever the byes', () => {
    for (let count = 2; count <= 40; count++) {
      for (const facts of [single(count), double(count)]) {
        const places = finalPlaces(facts);
        expect(places.at(-1)!.max).toBe(count);
        places.slice(1).forEach((place, i) => {
          expect(place.min).toBe(places[i].max! + 1);
        });
      }
    }
  });

  it('gives one place each in standings', () => {
    expect(spans(groups(1, 4))).toEqual(['1', '2', '3', '4']);
  });

  it('puts together those who miss the final stage', () => {
    const facts: QuestionFacts = {
      ...single(4),
      participants: ids(10),
      stages: [
        stage({ format: 'swiss', groups: 1, members: 10, advanceCount: 4 }),
        ...single(4).stages,
      ],
    };
    expect(spans(facts)).toEqual(['1', '2', '3-4', '5-10']);
  });
});

describe('countRanges', () => {
  it('lists each number while they are few', () => {
    expect(countRanges(2)).toEqual([
      { min: 0, max: 0 },
      { min: 1, max: 1 },
      { min: 2, max: null },
    ]);
  });

  it('makes ranges without a gap otherwise', () => {
    expect(countRanges(12)).toEqual([
      { min: 0, max: 2 },
      { min: 3, max: 5 },
      { min: 6, max: 8 },
      { min: 9, max: 11 },
      { min: 12, max: null },
    ]);
  });
});

describe('questionOptions', () => {
  it('counts the Swiss rounds not paired yet', () => {
    const facts: QuestionFacts = {
      participants: ids(4),
      choiceStats: [],
      stages: [
        stage({
          format: 'swiss',
          params: { rounds: 3 },
          groups: 1,
          members: 4,
          matches: [match({ bestOf: 3 }), match({ bestOf: 3 })],
        }),
      ],
    };
    // 6 matches in all: 0 to 6
    expect(questionOptions('last_round_matches', facts)).toHaveLength(7);
  });

  it('offers the values of the chosen statistic', () => {
    const facts = {
      ...single(4),
      choiceStats: [{ id: 's', name: 'Carte', options: ['A', 'B'] }],
    };
    expect(questionOptions('most_chosen_stat', facts, 's')).toEqual([
      { value: 'A' },
      { value: 'B' },
    ]);
    expect(questionOptions('most_chosen_stat', facts, 'x')).toEqual([]);
  });
});

describe('concernedMatches', () => {
  it('takes only the matches of the team for its place, never a bye', () => {
    const facts: QuestionFacts = {
      ...single(3),
      stages: [
        stage({
          matches: [
            match({ bye: true, participants: ['p1'] }),
            match({ participants: ['p2', 'p3'] }),
            match({ round: 2, participants: ['p1'] }),
          ],
        }),
      ],
    };
    expect(concernedMatches('final_place', facts, 'p1')).toEqual([
      match({ round: 2, participants: ['p1'] }),
    ]);
    expect(concernedMatches('tournament_winner', facts)).toHaveLength(2);
  });
});

describe('questionLock', () => {
  const now = new Date('2026-12-30T14:00:00Z');
  const at = (minutes: number) => new Date(now.getTime() + minutes * 60_000);
  const open = { cancelled: false, locksAt: null };

  it('locks at the first match concerned by default, to the second', () => {
    const matches = [
      match({ scheduledAt: at(60) }),
      match({ scheduledAt: at(30) }),
    ];
    expect(questionLock(open, matches, now)).toEqual({
      reason: null,
      at: at(30),
    });
    expect(questionLock(open, [match({ scheduledAt: now })], now).reason).toBe(
      'started',
    );
  });

  it('stays open without a time, until a result', () => {
    expect(questionLock(open, [match()], now)).toEqual({
      reason: null,
      at: null,
    });
    expect(
      questionLock(open, [match(), match({ played: true })], now).reason,
    ).toBe('played');
  });

  it('locks at the chosen time, but never after the first match', () => {
    const matches = [match({ scheduledAt: at(30) })];
    const locks = (minutes: number) =>
      questionLock({ cancelled: false, locksAt: at(minutes) }, matches, now);
    expect(locks(10)).toEqual({ reason: null, at: at(10) });
    expect(locks(90)).toEqual({ reason: null, at: at(30) });
    expect(locks(0).reason).toBe('closed');
  });

  it('takes no answer once cancelled', () => {
    expect(questionLock({ ...open, cancelled: true }, [], now).reason).toBe(
      'cancelled',
    );
  });
});
