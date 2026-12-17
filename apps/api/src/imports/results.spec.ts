import { describe, expect, it } from '@jest/globals';
import {
  MAX_RESULTS,
  parseResults,
  sortResultIssues,
  validateResults,
} from './results.js';

const csv = (...lines: string[]) => parseResults('csv', lines.join('\n'));
const json = (value: unknown) => parseResults('json', JSON.stringify(value));
const codes = (issues: { code: string }[]) => issues.map((i) => i.code);

describe('a CSV file of results', () => {
  it('reads the match, the scores, the winner and the reason', () => {
    const { results, issues } = csv(
      'stage,bracket,round,match,score1,score2,winner,reason',
      '1,winners,1,2,3,1,1,',
      '1,losers,2,1,0,2,2,Score typed the wrong way round',
    );
    expect(issues).toEqual([]);
    expect(results).toEqual([
      {
        line: 2,
        stage: 1,
        bracket: 'winners',
        round: 1,
        match: 2,
        scores: [3, 1],
        winner: 1,
        reason: undefined,
      },
      {
        line: 3,
        stage: 1,
        bracket: 'losers',
        round: 2,
        match: 1,
        scores: [0, 2],
        winner: 2,
        reason: 'Score typed the wrong way round',
      },
    ]);
  });

  it('starts from the first stage and the winners bracket, and leaves the winner out', () => {
    const { results } = csv('round,match,score1,score2', '1,1,2,0');
    expect(results[0]).toMatchObject({
      stage: 1,
      bracket: 'winners',
      winner: undefined,
    });
  });

  it('reads a draw, and semicolons', () => {
    const { results } = csv('round;match;score1;score2;winner', '1;1;1;1;draw');
    expect(results[0].winner).toBeNull();
  });

  it('names unknown and missing columns on the header', () => {
    const { issues } = csv('round,match,score1,colour', '1,1,2,red');
    expect(issues.map((i) => [i.line, i.code, i.field])).toEqual([
      [1, 'unknown_column', 'colour'],
      [1, 'missing_column', 'score2'],
    ]);
  });

  it('points at a bad number, bracket, winner and reason, each on its line', () => {
    const { issues } = csv(
      'round,match,score1,score2,bracket,winner,reason',
      'x,1,2,0,,,',
      '1,1,-1,0,,,',
      '1,1,2,0,middle,,',
      '1,1,2,0,,3,',
      '1,1,2,0,,,no',
    );
    expect(issues.map((i) => [i.line, i.code, i.field])).toEqual([
      [2, 'number_invalid', 'round'],
      [3, 'number_invalid', 'score1'],
      [4, 'bracket_invalid', 'bracket'],
      [5, 'winner_invalid', 'winner'],
      [6, 'reason_length', 'reason'],
    ]);
  });

  it('refuses a missing score, an extra value, an empty file and too many lines', () => {
    expect(csv('round,match,score1,score2', '1,1,2,').issues[0]).toMatchObject({
      code: 'number_invalid',
      field: 'score2',
      line: 2,
    });
    expect(csv('round,match,score1,score2', '1,1,2,0,9').issues[0].code).toBe(
      'extra_cells',
    );
    expect(codes(csv('').issues)).toEqual(['file_empty']);
    const many = Array.from({ length: MAX_RESULTS + 1 }, () => '1,1,1,0');
    expect(codes(csv('round,match,score1,score2', ...many).issues)).toEqual([
      'too_many_rows',
    ]);
  });
});

describe('a JSON file of results', () => {
  it('reads scores, rounds and statistics by name', () => {
    const { results, issues } = json({
      results: [
        {
          stage: 1,
          round: 1,
          match: 1,
          scores: [2, 1],
          winner: 1,
          rounds: [
            {
              scores: [1, 0],
              stats: [
                { stat: 'Kills', slot: 1, player: 'nova', value: 12 },
                { stat: 'MVP', value: 'nova' },
              ],
            },
            { scores: [0, 1], stats: [] },
            { scores: [1, 0] },
          ],
        },
      ],
    });
    expect(issues).toEqual([]);
    expect(results[0].path).toBe('results[0]');
    expect(results[0].rounds).toHaveLength(3);
    expect(results[0].rounds?.[0].stats).toEqual([
      { stat: 'Kills', slot: 1, player: 'nova', value: 12 },
      { stat: 'MVP', slot: undefined, player: undefined, value: 'nova' },
    ]);
  });

  it('says where an unknown key, a bad score pair or a bad statistic is', () => {
    const { issues } = json({
      extra: 1,
      results: [
        { round: 1, match: 1, scores: [2], color: 'red' },
        {
          round: 1,
          match: 2,
          scores: [1, 0],
          rounds: [{ scores: [1, 0], stats: [{ stat: '' }] }],
        },
      ],
    });
    expect(sortResultIssues(issues).map((i) => [i.path, i.code])).toEqual([
      ['extra', 'unknown_key'],
      ['results[0]', 'number_invalid'],
      ['results[0].color', 'unknown_key'],
      ['results[1].rounds[0].stats[0]', 'stat_invalid'],
    ]);
  });

  it('refuses what is not JSON, has no results list, or is empty', () => {
    expect(codes(parseResults('json', '{oops').issues)).toEqual([
      'invalid_json',
    ]);
    expect(codes(json({ matches: [] }).issues)).toEqual(['invalid_json']);
    expect(codes(json({ results: [] }).issues)).toEqual(['file_empty']);
    expect(codes(json({ results: [3] }).issues)).toEqual(['invalid_json']);
  });

  it('refuses empty rounds', () => {
    const { issues } = json({
      results: [{ round: 1, match: 1, scores: [1, 0], rounds: [] }],
    });
    expect(codes(issues)).toEqual(['rounds_invalid']);
  });
});

describe('validateResults', () => {
  it('points at a match listed twice, with the first place', () => {
    const { results } = csv(
      'round,match,score1,score2',
      '1,1,2,0',
      '1,2,1,0',
      '1,1,0,2',
    );
    expect(validateResults(results)).toEqual([
      expect.objectContaining({
        line: 4,
        code: 'duplicate_row',
        params: { stage: 1, round: 1, match: 1, first: 2 },
      }),
    ]);
  });

  it('tells two brackets apart', () => {
    const { results } = csv(
      'bracket,round,match,score1,score2',
      'winners,1,1,2,0',
      'losers,1,1,2,0',
    );
    expect(validateResults(results)).toEqual([]);
  });
});
