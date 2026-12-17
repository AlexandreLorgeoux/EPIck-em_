import { describe, expect, it } from '@jest/globals';
import {
  MAX_ENTRIES,
  parseParticipants,
  sortIssues,
  validateEntries,
} from './participants.js';

const csv = (...lines: string[]) => parseParticipants('csv', lines.join('\n'));
const codes = (issues: { code: string }[]) => issues.map((i) => i.code);

describe('a CSV file of teams', () => {
  it('groups the lines of a team and reads its seed, tag and fields', () => {
    const { entries, issues } = csv(
      'team,tag,seed,player,substitute,role,field:country',
      'Alpha,ALP,1,a1,false,IGL,FR',
      'Alpha,,,a2,true,,',
      'Bravo,,2,b1,,,BE',
    );
    expect(issues).toEqual([]);
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({
      kind: 'team',
      name: 'Alpha',
      tag: 'ALP',
      seed: 1,
      line: 2,
      fields: { country: 'FR' },
    });
    expect(entries[0].players).toEqual([
      { line: 2, handle: 'a1', substitute: false, role: 'IGL' },
      { line: 3, handle: 'a2', substitute: true, role: undefined },
    ]);
    expect(entries[1].players[0].handle).toBe('b1');
  });

  it('groups team names whatever their case', () => {
    const { entries } = csv('team,player', 'Alpha,a1', 'ALPHA,a2');
    expect(entries).toHaveLength(1);
    expect(entries[0].players).toHaveLength(2);
  });

  it('reads semicolons, quotes and yes/no answers', () => {
    const { entries, issues } = csv(
      'team;player;substitute',
      '"Alpha, the team";a1;oui',
    );
    expect(issues).toEqual([]);
    expect(entries[0].name).toBe('Alpha, the team');
    expect(entries[0].players[0].substitute).toBe(true);
  });

  it('keeps a team line with no player: the team has an empty roster', () => {
    const { entries } = csv('team,player', 'Alpha,');
    expect(entries[0].players).toEqual([]);
  });

  it('reads the players of a solo tournament, one entry each', () => {
    const { entries } = csv('player,seed', 'nova,1', 'orion,2');
    expect(entries.map((e) => [e.kind, e.name, e.seed])).toEqual([
      ['player', 'nova', 1],
      ['player', 'orion', 2],
    ]);
  });
});

describe('the problems of a CSV file, each on its line', () => {
  it('names unknown and repeated columns on the header', () => {
    const { issues } = csv('team,player,colour,player', 'Alpha,a1,red,a2');
    expect(issues.map((i) => [i.code, i.line, i.field])).toEqual([
      ['unknown_column', 1, 'colour'],
      ['duplicate_column', 1, 'player'],
    ]);
  });

  it('wants a player or a team column', () => {
    expect(codes(csv('seed', '1').issues)).toEqual(['missing_column']);
  });

  it('refuses a file that is empty', () => {
    expect(codes(csv('').issues)).toEqual(['file_empty']);
  });

  it('refuses a quote that never closes, at its line', () => {
    const { issues } = csv('team,player', 'Alpha,"a1');
    expect(issues[0]).toMatchObject({ code: 'invalid_csv', line: 2 });
  });

  it('reports a bad seed and a bad answer, each on its line', () => {
    const { issues } = csv(
      'team,player,seed,substitute',
      'Alpha,a1,zero,maybe',
      'Bravo,b1,10000,',
    );
    expect(issues.map((i) => [i.line, i.code, i.field])).toEqual([
      [2, 'seed_invalid', 'seed'],
      [2, 'substitute_invalid', 'substitute'],
      [3, 'seed_invalid', 'seed'],
    ]);
  });

  it('refuses a field name that is not lowercase letters, digits and _', () => {
    const { issues } = csv('team,player,field:country', 'Alpha,a1,FR');
    expect(issues).toEqual([]);
    const bad = csv('team,player,field:1st', 'Alpha,a1,FR', 'Bravo,b1,BE');
    expect(bad.issues.map((i) => [i.line, i.code])).toEqual([
      [1, 'field_key_invalid'],
    ]);
  });

  it('refuses a line with more values than the header has columns', () => {
    expect(csv('team,player', 'Alpha,a1,extra').issues[0]).toMatchObject({
      code: 'extra_cells',
      line: 2,
    });
  });

  it('refuses a line that has no team and no player', () => {
    expect(csv('team,player,seed', ',,3').issues[0]).toMatchObject({
      code: 'name_missing',
      line: 2,
    });
  });

  it('points at the line that contradicts the first one of its team', () => {
    const { issues } = csv(
      'team,tag,seed,player',
      'Alpha,ALP,1,a1',
      'Alpha,AAA,2,a2',
    );
    expect(issues.map((i) => [i.line, i.code, i.field])).toEqual([
      [3, 'conflicting_value', 'tag'],
      [3, 'conflicting_value', 'seed'],
    ]);
  });

  it('stops at a file that is too long', () => {
    const lines = Array.from({ length: MAX_ENTRIES + 1 }, (_, i) => `p${i}`);
    expect(codes(csv('player', ...lines).issues)).toEqual(['too_many_rows']);
  });
});

describe('a JSON file', () => {
  it('reads teams with their players, and players alone', () => {
    const { entries, issues } = parseParticipants(
      'json',
      JSON.stringify({
        teams: [
          {
            name: 'Alpha',
            tag: 'ALP',
            seed: 1,
            fields: { country: 'FR' },
            players: [{ handle: 'a1', substitute: true, role: 'IGL' }],
          },
        ],
        players: [{ handle: 'nova', seed: 2 }],
      }),
    );
    expect(issues).toEqual([]);
    expect(entries[0]).toMatchObject({
      kind: 'team',
      name: 'Alpha',
      path: 'teams[0]',
      seed: 1,
      fields: { country: 'FR' },
    });
    expect(entries[0].players[0]).toMatchObject({
      handle: 'a1',
      substitute: true,
      role: 'IGL',
      path: 'teams[0].players[0]',
    });
    expect(entries[1]).toMatchObject({
      kind: 'player',
      name: 'nova',
      path: 'players[0]',
      seed: 2,
    });
  });

  it('says where an unknown key is', () => {
    const { issues } = parseParticipants(
      'json',
      JSON.stringify({
        extra: 1,
        teams: [
          { name: 'Alpha', color: 'red', players: [{ handle: 'a1', age: 3 }] },
        ],
      }),
    );
    expect(issues.map((i) => [i.path, i.code])).toEqual([
      ['extra', 'unknown_key'],
      ['teams[0].color', 'unknown_key'],
      ['teams[0].players[0].age', 'unknown_key'],
    ]);
  });

  it('refuses what is not JSON, not an object, or empty', () => {
    expect(codes(parseParticipants('json', '{oops').issues)).toEqual([
      'invalid_json',
    ]);
    expect(codes(parseParticipants('json', '[]').issues)).toEqual([
      'invalid_json',
    ]);
    expect(codes(parseParticipants('json', '{}').issues)).toEqual([
      'file_empty',
    ]);
    expect(codes(parseParticipants('json', '{"teams": 3}').issues)).toEqual([
      'invalid_json',
    ]);
  });

  it('reports a bad seed, substitute flag and field by path', () => {
    const { issues } = parseParticipants(
      'json',
      JSON.stringify({
        teams: [
          {
            name: 'Alpha',
            seed: 0,
            fields: { Bad: 'x' },
            players: [{ handle: 'a1', substitute: 'yes' }],
          },
        ],
      }),
    );
    expect(sortIssues(issues).map((i) => [i.path, i.code])).toEqual([
      ['teams[0]', 'seed_invalid'],
      ['teams[0]', 'field_key_invalid'],
      ['teams[0].players[0]', 'substitute_invalid'],
    ]);
  });
});

describe('validateEntries', () => {
  const check = (text: string, kind: 'team' | 'player') =>
    validateEntries(csv(...text.split('\n')).entries, kind);

  it('accepts a clean team file', () => {
    expect(check('team,player,seed\nAlpha,a1,1\nBravo,b1,2', 'team')).toEqual(
      [],
    );
  });

  it('wants names of the right length', () => {
    const issues = check('team,tag,player\nA,TOOLONGTAG,x', 'team');
    expect(issues.map((i) => [i.line, i.code, i.field])).toEqual([
      [2, 'name_length', 'team'],
      [2, 'tag_length', 'tag'],
      [2, 'name_length', 'player'],
    ]);
  });

  it('wants a team name on a line that gives a player in a team tournament', () => {
    const issues = check('team,player\n,nova', 'team');
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ code: 'wrong_kind', line: 2 });
  });

  it('refuses teams in a solo tournament', () => {
    const issues = check('team,player\nAlpha,a1\nBravo,b1', 'player');
    expect(codes(issues)).toEqual(['wrong_kind', 'wrong_kind']);
  });

  it('points at a player listed twice, whatever the case, and a team listed twice', () => {
    const issues = check('team,player\nAlpha,nova\nBravo,NOVA', 'team');
    expect(issues).toEqual([
      expect.objectContaining({
        code: 'duplicate_player',
        line: 3,
        params: { handle: 'NOVA' },
      }),
    ]);
    const json = parseParticipants(
      'json',
      JSON.stringify({ teams: [{ name: 'Alpha' }, { name: 'alpha' }] }),
    );
    expect(codes(validateEntries(json.entries, 'team'))).toEqual([
      'duplicate_team',
    ]);
  });

  it('points at every entry that shares a seed', () => {
    const issues = check(
      'team,player,seed\nAlpha,a1,1\nBravo,b1,1\nCharlie,c1,2',
      'team',
    );
    expect(issues.map((i) => [i.line, i.code])).toEqual([
      [2, 'seed_duplicate'],
      [3, 'seed_duplicate'],
    ]);
  });
});

describe('sortIssues', () => {
  it('orders by line, then by path', () => {
    const sorted = sortIssues([
      { line: 3, code: 'name_missing', message: '' },
      { path: 'teams[10]', code: 'name_missing', message: '' },
      { path: 'teams[2]', code: 'name_missing', message: '' },
      { line: 1, code: 'name_missing', message: '' },
    ]);
    expect(sorted.map((i) => i.line ?? i.path)).toEqual([
      'teams[2]',
      'teams[10]',
      1,
      3,
    ]);
  });
});
