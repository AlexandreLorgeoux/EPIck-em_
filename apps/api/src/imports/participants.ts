import { CsvError, parseCsv } from './csv.js';

// Teams and players from a file, in one shape whatever the format. See
// docs/import-participants.md for what a file looks like.

export type ImportFormat = 'csv' | 'json';

// Where a problem is: the line of a CSV file, or the path in a JSON one
export interface Where {
  line?: number;
  path?: string;
}

export type IssueCode =
  | 'file_empty'
  | 'invalid_csv'
  | 'invalid_json'
  | 'too_many_rows'
  | 'unknown_column'
  | 'unknown_key'
  | 'duplicate_column'
  | 'missing_column'
  | 'extra_cells'
  | 'name_missing'
  | 'name_length'
  | 'tag_length'
  | 'role_length'
  | 'seed_invalid'
  | 'seed_duplicate'
  | 'substitute_invalid'
  | 'field_key_invalid'
  | 'field_value_invalid'
  | 'duplicate_team'
  | 'duplicate_player'
  | 'conflicting_value'
  | 'wrong_kind'
  // Found by looking at what exists
  | 'team_managed'
  | 'player_has_account'
  | 'player_in_other_team'
  | 'entry_not_active'
  | 'seed_taken'
  | 'roster_starters'
  | 'roster_substitutes'
  | 'capacity_exceeded';

export interface ImportIssue extends Where {
  // The column, or the key, the problem is about
  field?: string;
  code: IssueCode;
  // For developers, in English; the web app words it in French from the
  // code and the params
  message: string;
  params?: Record<string, string | number>;
}

export interface ImportedPlayer extends Where {
  handle: string;
  substitute: boolean;
  role?: string;
}

export interface ImportedEntry extends Where {
  // A team with its players, or a player entering alone
  kind: 'team' | 'player';
  // The team name, or the player's handle
  name: string;
  tag?: string;
  seed?: number;
  fields: Record<string, string>;
  players: ImportedPlayer[];
}

export const MAX_ENTRIES = 1000;
export const NAME_LIMITS = { team: [2, 64], player: [2, 32] } as const;
const TAG_MAX = 8;
const ROLE_MAX = 32;
const FIELD_VALUE_MAX = 200;
const SEED_MAX = 9999;
const FIELD_KEY = /^[a-z][a-z0-9_]{0,31}$/;
const CSV_COLUMNS = ['team', 'tag', 'player', 'seed', 'substitute', 'role'];

const issue = (
  where: Where,
  code: IssueCode,
  message: string,
  extra: { field?: string; params?: ImportIssue['params'] } = {},
): ImportIssue => ({ ...where, ...extra, code, message });

const bool = (value: string): boolean | null => {
  const v = value.trim().toLowerCase();
  if (['', 'false', '0', 'no', 'non'].includes(v)) return false;
  if (['true', '1', 'yes', 'oui', 'x'].includes(v)) return true;
  return null;
};

function seedOf(
  value: string | number | undefined,
  where: Where,
  field: string,
  issues: ImportIssue[],
): number | undefined {
  if (value === undefined || value === '') return undefined;
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isInteger(n) || n < 1 || n > SEED_MAX) {
    issues.push(
      issue(
        where,
        'seed_invalid',
        `seed must be a whole number from 1 to ${SEED_MAX}`,
        {
          field,
          params: { max: SEED_MAX },
        },
      ),
    );
    return undefined;
  }
  return n;
}

function fieldOf(
  key: string,
  value: unknown,
  where: Where,
  issues: ImportIssue[],
): string | undefined {
  if (!FIELD_KEY.test(key)) {
    issues.push(
      issue(
        where,
        'field_key_invalid',
        `${key} is not a valid field name: use lowercase letters, digits and _`,
        { field: key },
      ),
    );
    return undefined;
  }
  if (typeof value !== 'string' && typeof value !== 'number') {
    issues.push(
      issue(where, 'field_value_invalid', `${key} must be text or a number`, {
        field: key,
      }),
    );
    return undefined;
  }
  const text = String(value).trim();
  if (text.length > FIELD_VALUE_MAX) {
    issues.push(
      issue(
        where,
        'field_value_invalid',
        `${key} must be at most ${FIELD_VALUE_MAX} characters`,
        {
          field: key,
          params: { max: FIELD_VALUE_MAX },
        },
      ),
    );
    return undefined;
  }
  return text === '' ? undefined : text;
}

export function parseParticipants(
  format: ImportFormat,
  content: string,
): { entries: ImportedEntry[]; issues: ImportIssue[] } {
  return format === 'csv' ? fromCsv(content) : fromJson(content);
}

function fromCsv(content: string) {
  const issues: ImportIssue[] = [];
  const entries: ImportedEntry[] = [];
  let records;
  try {
    records = parseCsv(content);
  } catch (error) {
    if (error instanceof CsvError) {
      issues.push(issue({ line: error.line }, 'invalid_csv', error.message));
      return { entries, issues };
    }
    throw error;
  }
  if (!records.length) {
    issues.push(issue({}, 'file_empty', 'The file is empty'));
    return { entries, issues };
  }

  // The header: known columns, and field:<name> for the extra answers
  const header = records[0].cells.map((c) => c.trim().toLowerCase());
  const known = new Set<string>();
  for (const column of header) {
    const isField = column.startsWith('field:');
    if (isField && !FIELD_KEY.test(column.slice(6))) {
      issues.push(
        issue(
          { line: 1 },
          'field_key_invalid',
          `${column.slice(6)} is not a valid field name: use lowercase letters, digits and _`,
          { field: column },
        ),
      );
    } else if (!CSV_COLUMNS.includes(column) && !isField) {
      issues.push(
        issue({ line: 1 }, 'unknown_column', `Unknown column ${column}`, {
          field: column,
        }),
      );
    } else if (known.has(column)) {
      issues.push(
        issue(
          { line: 1 },
          'duplicate_column',
          `Column ${column} appears twice`,
          { field: column },
        ),
      );
    }
    known.add(column);
  }
  if (!known.has('player') && !known.has('team')) {
    issues.push(
      issue(
        { line: 1 },
        'missing_column',
        'The file needs a player column, a team column, or both',
        { field: 'player' },
      ),
    );
  }
  const rows = records.slice(1);
  if (rows.length > MAX_ENTRIES) {
    issues.push(
      issue(
        {},
        'too_many_rows',
        `The file has more than ${MAX_ENTRIES} lines`,
        { params: { max: MAX_ENTRIES } },
      ),
    );
    return { entries, issues };
  }
  if (issues.length) return { entries, issues };

  const teams = new Map<string, ImportedEntry>();
  for (const record of rows) {
    const where = { line: record.line };
    if (record.cells.length > header.length) {
      issues.push(
        issue(
          where,
          'extra_cells',
          'This line has more values than the header has columns',
        ),
      );
      continue;
    }
    const cell = (column: string) =>
      record.cells[header.indexOf(column)]?.trim() ?? '';
    const team = cell('team');
    const handle = cell('player');
    const seed = seedOf(cell('seed'), where, 'seed', issues);
    const substitute = bool(cell('substitute'));
    if (substitute === null) {
      issues.push(
        issue(where, 'substitute_invalid', 'substitute must be true or false', {
          field: 'substitute',
        }),
      );
    }
    const fields: Record<string, string> = {};
    header.forEach((column, index) => {
      if (!column.startsWith('field:')) return;
      const value = fieldOf(
        column.slice(6),
        record.cells[index] ?? '',
        where,
        issues,
      );
      if (value !== undefined) fields[column.slice(6)] = value;
    });
    const player: ImportedPlayer | null = handle
      ? {
          ...where,
          handle,
          substitute: substitute === true,
          role: cell('role') || undefined,
        }
      : null;

    if (!team) {
      if (!player) {
        issues.push(
          issue(where, 'name_missing', 'This line has no team and no player', {
            field: 'player',
          }),
        );
        continue;
      }
      entries.push({
        ...where,
        kind: 'player',
        name: handle,
        seed,
        fields,
        players: [],
      });
      continue;
    }
    // Lines naming the same team are the rows of its roster
    const key = team.toLowerCase();
    const existing = teams.get(key);
    if (!existing) {
      const created: ImportedEntry = {
        ...where,
        kind: 'team',
        name: team,
        tag: cell('tag') || undefined,
        seed,
        fields,
        players: player ? [player] : [],
      };
      teams.set(key, created);
      entries.push(created);
      continue;
    }
    const clash = (field: string, a: unknown, b: unknown) => {
      if (a !== undefined && b !== undefined && a !== b) {
        issues.push(
          issue(
            where,
            'conflicting_value',
            `${field} differs from line ${existing.line} for the same team`,
            {
              field,
              params: { line: existing.line ?? 0 },
            },
          ),
        );
      }
    };
    clash('tag', existing.tag, cell('tag') || undefined);
    clash('seed', existing.seed, seed);
    for (const [name, value] of Object.entries(fields)) {
      clash(`field:${name}`, existing.fields[name], value);
    }
    existing.tag ??= cell('tag') || undefined;
    existing.seed ??= seed;
    Object.assign(existing.fields, { ...fields, ...existing.fields });
    if (player) existing.players.push(player);
  }
  return { entries, issues };
}

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function fromJson(content: string) {
  const issues: ImportIssue[] = [];
  const entries: ImportedEntry[] = [];
  let root: unknown;
  try {
    root = JSON.parse(content);
  } catch (error) {
    issues.push(
      issue(
        {},
        'invalid_json',
        `The file is not valid JSON: ${(error as Error).message}`,
      ),
    );
    return { entries, issues };
  }
  if (!isObject(root)) {
    issues.push(
      issue(
        {},
        'invalid_json',
        'The file must be an object with a teams list, a players list, or both',
      ),
    );
    return { entries, issues };
  }
  for (const key of Object.keys(root)) {
    if (key !== 'teams' && key !== 'players') {
      issues.push(
        issue({ path: key }, 'unknown_key', `Unknown key ${key}`, {
          field: key,
        }),
      );
    }
  }
  for (const key of ['teams', 'players'] as const) {
    if (root[key] !== undefined && !Array.isArray(root[key])) {
      issues.push(
        issue({ path: key }, 'invalid_json', `${key} must be a list`, {
          field: key,
        }),
      );
    }
  }
  const teams = Array.isArray(root.teams) ? root.teams : [];
  const players = Array.isArray(root.players) ? root.players : [];
  if (!teams.length && !players.length && !issues.length) {
    issues.push(
      issue({}, 'file_empty', 'The file lists no team and no player'),
    );
  }
  if (teams.length + players.length > MAX_ENTRIES) {
    issues.push(
      issue(
        {},
        'too_many_rows',
        `The file has more than ${MAX_ENTRIES} entries`,
        { params: { max: MAX_ENTRIES } },
      ),
    );
  }
  // A file that is not a list of entries is not read further; an unknown key
  // at the top is only said, so the rest is checked in the same pass
  if (issues.some((i) => i.code !== 'unknown_key')) return { entries, issues };

  const fieldsOf = (value: unknown, where: Where) => {
    const fields: Record<string, string> = {};
    if (value === undefined) return fields;
    if (!isObject(value)) {
      issues.push(
        issue(where, 'field_value_invalid', 'fields must be an object', {
          field: 'fields',
        }),
      );
      return fields;
    }
    for (const [key, raw] of Object.entries(value)) {
      const text = fieldOf(key, raw, where, issues);
      if (text !== undefined) fields[key] = text;
    }
    return fields;
  };
  const checkKeys = (item: Json, allowed: string[], path: string) => {
    for (const key of Object.keys(item)) {
      if (!allowed.includes(key)) {
        issues.push(
          issue(
            { path: `${path}.${key}` },
            'unknown_key',
            `Unknown key ${key}`,
            { field: key },
          ),
        );
      }
    }
  };
  const text = (value: unknown) =>
    typeof value === 'string' ? value.trim() : '';

  teams.forEach((raw, i) => {
    const path = `teams[${i}]`;
    if (!isObject(raw)) {
      issues.push(issue({ path }, 'invalid_json', 'A team must be an object'));
      return;
    }
    checkKeys(raw, ['name', 'tag', 'seed', 'fields', 'players'], path);
    const where = { path };
    const seed = seedOf(
      raw.seed as string | number | undefined,
      where,
      'seed',
      issues,
    );
    const listed = Array.isArray(raw.players) ? raw.players : [];
    if (raw.players !== undefined && !Array.isArray(raw.players)) {
      issues.push(
        issue(where, 'invalid_json', 'players must be a list', {
          field: 'players',
        }),
      );
    }
    const roster: ImportedPlayer[] = [];
    listed.forEach((p: unknown, j: number) => {
      const pwhere = { path: `${path}.players[${j}]` };
      if (!isObject(p)) {
        issues.push(
          issue(pwhere, 'invalid_json', 'A player must be an object'),
        );
        return;
      }
      checkKeys(p, ['handle', 'substitute', 'role'], pwhere.path);
      if (p.substitute !== undefined && typeof p.substitute !== 'boolean') {
        issues.push(
          issue(
            pwhere,
            'substitute_invalid',
            'substitute must be true or false',
            { field: 'substitute' },
          ),
        );
      }
      roster.push({
        ...pwhere,
        handle: text(p.handle),
        substitute: p.substitute === true,
        role: text(p.role) || undefined,
      });
    });
    entries.push({
      ...where,
      kind: 'team',
      name: text(raw.name),
      tag: text(raw.tag) || undefined,
      seed,
      fields: fieldsOf(raw.fields, where),
      players: roster,
    });
  });

  players.forEach((raw, i) => {
    const path = `players[${i}]`;
    if (!isObject(raw)) {
      issues.push(
        issue({ path }, 'invalid_json', 'A player must be an object'),
      );
      return;
    }
    checkKeys(raw, ['handle', 'seed', 'fields'], path);
    const where = { path };
    entries.push({
      ...where,
      kind: 'player',
      name: text(raw.handle),
      seed: seedOf(
        raw.seed as string | number | undefined,
        where,
        'seed',
        issues,
      ),
      fields: fieldsOf(raw.fields, where),
      players: [],
    });
  });
  return { entries, issues };
}

// What can be said without looking at the database: names, duplicates,
// seeds, and whether the entries fit the kind of tournament
export function validateEntries(
  entries: ImportedEntry[],
  kind: 'team' | 'player',
): ImportIssue[] {
  const issues: ImportIssue[] = [];
  const teamNames = new Map<string, Where>();
  const handles = new Map<string, Where>();
  const seeds = new Map<number, ImportedEntry[]>();

  const checkName = (
    where: Where,
    value: string,
    what: 'team' | 'player',
    field: string,
  ) => {
    const [min, max] = NAME_LIMITS[what];
    if (!value) {
      issues.push(
        issue(where, 'name_missing', `The ${what} name is missing`, { field }),
      );
    } else if (value.length < min || value.length > max) {
      issues.push(
        issue(
          where,
          'name_length',
          `${field} must be between ${min} and ${max} characters`,
          { field, params: { min, max, length: value.length } },
        ),
      );
    }
  };
  const checkHandle = (
    player: ImportedPlayer | ImportedEntry,
    handle: string,
    field: string,
  ) => {
    checkName(player, handle, 'player', field);
    if (!handle) return;
    const key = handle.toLowerCase();
    const first = handles.get(key);
    if (first) {
      issues.push(
        issue(player, 'duplicate_player', `${handle} is listed twice`, {
          field,
          params: { handle },
        }),
      );
    } else handles.set(key, player);
  };

  for (const entry of entries) {
    if (entry.kind === 'team' && kind === 'player') {
      issues.push(
        issue(
          entry,
          'wrong_kind',
          'This is a solo tournament: list players alone, without a team',
          { field: 'team', params: { tournament: 'solo' } },
        ),
      );
      continue;
    }
    if (entry.kind === 'player' && kind === 'team') {
      issues.push(
        issue(
          entry,
          'wrong_kind',
          'This is a team tournament: every player needs a team',
          { field: 'team', params: { tournament: 'team' } },
        ),
      );
      continue;
    }
    if (entry.kind === 'team') {
      checkName(entry, entry.name, 'team', 'team');
      if (entry.name) {
        const key = entry.name.toLowerCase();
        if (teamNames.has(key)) {
          issues.push(
            issue(entry, 'duplicate_team', `${entry.name} is listed twice`, {
              field: 'team',
              params: { name: entry.name },
            }),
          );
        } else teamNames.set(key, entry);
      }
      if (entry.tag !== undefined && entry.tag.length > TAG_MAX) {
        issues.push(
          issue(
            entry,
            'tag_length',
            `tag must be at most ${TAG_MAX} characters`,
            { field: 'tag', params: { max: TAG_MAX } },
          ),
        );
      }
      for (const player of entry.players) {
        checkHandle(player, player.handle, 'player');
        if (player.role !== undefined && player.role.length > ROLE_MAX) {
          issues.push(
            issue(
              player,
              'role_length',
              `role must be at most ${ROLE_MAX} characters`,
              { field: 'role', params: { max: ROLE_MAX } },
            ),
          );
        }
      }
    } else {
      checkHandle(entry, entry.name, 'player');
    }
    if (entry.seed !== undefined) {
      seeds.set(entry.seed, [...(seeds.get(entry.seed) ?? []), entry]);
    }
  }
  // Two entries cannot hold the same seed: both are pointed at
  for (const [seed, holders] of seeds) {
    if (holders.length < 2) continue;
    for (const holder of holders) {
      issues.push(
        issue(
          holder,
          'seed_duplicate',
          `Seed ${seed} is given to ${holders.length} entries`,
          { field: 'seed', params: { seed } },
        ),
      );
    }
  }
  return issues;
}

// Problems in the order of the file, so the admin reads them top to bottom
export const sortIssues = (issues: ImportIssue[]) =>
  [...issues].sort(
    (a, b) =>
      (a.line ?? 0) - (b.line ?? 0) ||
      (a.path ?? '').localeCompare(b.path ?? '', 'en', { numeric: true }),
  );
