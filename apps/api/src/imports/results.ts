import { CsvError, parseCsv } from './csv.js';

// Match results from a file, in one shape whatever the format. See
// docs/import-results.md for what a file looks like.

export type ResultFormat = 'csv' | 'json';
export const BRACKETS = ['winners', 'losers', 'grand_final'] as const;
export type BracketName = (typeof BRACKETS)[number];

export interface ResultWhere {
  line?: number;
  path?: string;
}

export type ResultIssueCode =
  | 'file_empty'
  | 'invalid_csv'
  | 'invalid_json'
  | 'too_many_rows'
  | 'unknown_column'
  | 'unknown_key'
  | 'duplicate_column'
  | 'missing_column'
  | 'extra_cells'
  | 'missing_value'
  | 'number_invalid'
  | 'bracket_invalid'
  | 'winner_invalid'
  | 'reason_length'
  | 'rounds_invalid'
  | 'stat_invalid'
  | 'duplicate_row'
  // Found by looking at the tournament
  | 'unknown_match'
  | 'unknown_stat'
  | 'unknown_player'
  | 'unchanged'
  | 'not_ready'
  // Anything the normal way of entering a result refuses: its own words
  | 'rejected';

export interface ResultIssue extends ResultWhere {
  // The column or key the problem is about
  field?: string;
  code: ResultIssueCode;
  // English, for developers: the web app words each code in French, and
  // shows the words of the API for `rejected`
  message: string;
  params?: Record<string, string | number>;
}

// One value of a statistic, named as the admin reads it: the statistic by
// its name, the team by its slot, the player by their handle
export interface ImportedStat {
  stat: string;
  slot?: 1 | 2;
  player?: string;
  value: number | string;
}

export interface ImportedRound {
  scores: [number, number];
  stats: ImportedStat[];
}

export interface ImportedResult extends ResultWhere {
  stage: number;
  bracket: BracketName;
  round: number;
  match: number;
  scores: [number, number];
  // Left out: the higher score wins
  winner?: 1 | 2 | null;
  // Said when a result already exists and changes: a new version
  reason?: string;
  rounds?: ImportedRound[];
}

export const MAX_RESULTS = 500;
const CSV_COLUMNS = [
  'stage',
  'bracket',
  'round',
  'match',
  'score1',
  'score2',
  'winner',
  'reason',
];
const SCORE_MAX = 1_000_000;
const REASON = [3, 500] as const;

// A cell or a JSON value as text; anything that is neither text nor a
// number reads as empty
const asText = (value: unknown) =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : '';

const issue = (
  where: ResultWhere,
  code: ResultIssueCode,
  message: string,
  extra: { field?: string; params?: ResultIssue['params'] } = {},
): ResultIssue => ({ ...where, ...extra, code, message });

function whole(
  value: unknown,
  where: ResultWhere,
  field: string,
  limits: { min: number; max: number },
  issues: ResultIssue[],
): number | undefined {
  const n = typeof value === 'number' ? value : Number(String(value).trim());
  if (
    String(value).trim() === '' ||
    !Number.isInteger(n) ||
    n < limits.min ||
    n > limits.max
  ) {
    issues.push(
      issue(
        where,
        'number_invalid',
        `${field} must be a whole number from ${limits.min} to ${limits.max}`,
        { field, params: limits },
      ),
    );
    return undefined;
  }
  return n;
}

export function parseResults(
  format: ResultFormat,
  content: string,
): { results: ImportedResult[]; issues: ResultIssue[] } {
  return format === 'csv' ? fromCsv(content) : fromJson(content);
}

function reasonOf(
  value: unknown,
  where: ResultWhere,
  issues: ResultIssue[],
): string | undefined {
  if (value === undefined || value === null) return undefined;
  const text = typeof value === 'string' ? value.trim() : '';
  if (text === '') return undefined;
  if (text.length < REASON[0] || text.length > REASON[1]) {
    issues.push(
      issue(
        where,
        'reason_length',
        `reason must be between ${REASON[0]} and ${REASON[1]} characters`,
        { field: 'reason', params: { min: REASON[0], max: REASON[1] } },
      ),
    );
    return undefined;
  }
  return text;
}

function bracketOf(
  value: unknown,
  where: ResultWhere,
  issues: ResultIssue[],
): BracketName {
  const text = asText(value).trim().toLowerCase();
  if (text === '') return 'winners';
  if ((BRACKETS as readonly string[]).includes(text))
    return text as BracketName;
  issues.push(
    issue(
      where,
      'bracket_invalid',
      `bracket must be one of: ${BRACKETS.join(', ')}`,
      {
        field: 'bracket',
      },
    ),
  );
  return 'winners';
}

function winnerOf(
  value: unknown,
  where: ResultWhere,
  issues: ResultIssue[],
): 1 | 2 | null | undefined {
  const text = asText(value).trim().toLowerCase();
  if (text === '') return undefined;
  if (text === 'draw' || text === 'null') return null;
  if (text === '1' || text === '2') return Number(text) as 1 | 2;
  issues.push(
    issue(where, 'winner_invalid', 'winner must be 1, 2 or draw', {
      field: 'winner',
    }),
  );
  return undefined;
}

function fromCsv(content: string) {
  const issues: ResultIssue[] = [];
  const results: ImportedResult[] = [];
  let records;
  try {
    records = parseCsv(content);
  } catch (error) {
    if (error instanceof CsvError) {
      issues.push(issue({ line: error.line }, 'invalid_csv', error.message));
      return { results, issues };
    }
    throw error;
  }
  if (!records.length) {
    issues.push(issue({}, 'file_empty', 'The file is empty'));
    return { results, issues };
  }
  const header = records[0].cells.map((c) => c.trim().toLowerCase());
  const seen = new Set<string>();
  for (const column of header) {
    if (!CSV_COLUMNS.includes(column)) {
      issues.push(
        issue({ line: 1 }, 'unknown_column', `Unknown column ${column}`, {
          field: column,
        }),
      );
    } else if (seen.has(column)) {
      issues.push(
        issue(
          { line: 1 },
          'duplicate_column',
          `Column ${column} appears twice`,
          {
            field: column,
          },
        ),
      );
    }
    seen.add(column);
  }
  for (const needed of ['round', 'match', 'score1', 'score2']) {
    if (!seen.has(needed)) {
      issues.push(
        issue(
          { line: 1 },
          'missing_column',
          `The file needs a ${needed} column`,
          {
            field: needed,
          },
        ),
      );
    }
  }
  const rows = records.slice(1);
  if (rows.length > MAX_RESULTS) {
    issues.push(
      issue(
        {},
        'too_many_rows',
        `The file has more than ${MAX_RESULTS} lines`,
        {
          params: { max: MAX_RESULTS },
        },
      ),
    );
  }
  if (issues.length) return { results, issues };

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
    const stage =
      cell('stage') === ''
        ? 1
        : whole(cell('stage'), where, 'stage', { min: 1, max: 99 }, issues);
    const round = whole(
      cell('round'),
      where,
      'round',
      { min: 1, max: 999 },
      issues,
    );
    const match = whole(
      cell('match'),
      where,
      'match',
      { min: 1, max: 9999 },
      issues,
    );
    const score1 = whole(
      cell('score1'),
      where,
      'score1',
      { min: 0, max: SCORE_MAX },
      issues,
    );
    const score2 = whole(
      cell('score2'),
      where,
      'score2',
      { min: 0, max: SCORE_MAX },
      issues,
    );
    const bracket = bracketOf(cell('bracket'), where, issues);
    const winner = winnerOf(cell('winner'), where, issues);
    const reason = reasonOf(cell('reason'), where, issues);
    if (
      stage === undefined ||
      round === undefined ||
      match === undefined ||
      score1 === undefined ||
      score2 === undefined
    ) {
      continue;
    }
    results.push({
      ...where,
      stage,
      bracket,
      round,
      match,
      scores: [score1, score2],
      winner,
      reason,
    });
  }
  return { results, issues };
}

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const RESULT_KEYS = [
  'stage',
  'bracket',
  'round',
  'match',
  'scores',
  'winner',
  'reason',
  'rounds',
];

function pair(
  value: unknown,
  where: ResultWhere,
  field: string,
  issues: ResultIssue[],
): [number, number] | undefined {
  if (!Array.isArray(value) || value.length !== 2) {
    issues.push(
      issue(
        where,
        'number_invalid',
        `${field} must be two whole numbers, slot 1 first`,
        { field, params: { min: 0, max: SCORE_MAX } },
      ),
    );
    return undefined;
  }
  const a = whole(value[0], where, field, { min: 0, max: SCORE_MAX }, issues);
  const b = whole(value[1], where, field, { min: 0, max: SCORE_MAX }, issues);
  return a === undefined || b === undefined ? undefined : [a, b];
}

function fromJson(content: string) {
  const issues: ResultIssue[] = [];
  const results: ImportedResult[] = [];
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
    return { results, issues };
  }
  if (!isObject(root) || !Array.isArray(root.results)) {
    issues.push(
      issue(
        {},
        'invalid_json',
        'The file must be an object with a results list',
      ),
    );
    return { results, issues };
  }
  for (const key of Object.keys(root)) {
    if (key !== 'results') {
      issues.push(
        issue({ path: key }, 'unknown_key', `Unknown key ${key}`, {
          field: key,
        }),
      );
    }
  }
  if (!root.results.length) {
    issues.push(issue({}, 'file_empty', 'The file lists no result'));
  }
  if (root.results.length > MAX_RESULTS) {
    issues.push(
      issue(
        {},
        'too_many_rows',
        `The file has more than ${MAX_RESULTS} results`,
        { params: { max: MAX_RESULTS } },
      ),
    );
  }
  if (issues.some((i) => i.code !== 'unknown_key')) return { results, issues };

  root.results.forEach((raw: unknown, i: number) => {
    const where = { path: `results[${i}]` };
    if (!isObject(raw)) {
      issues.push(issue(where, 'invalid_json', 'A result must be an object'));
      return;
    }
    for (const key of Object.keys(raw)) {
      if (!RESULT_KEYS.includes(key)) {
        issues.push(
          issue(
            { path: `${where.path}.${key}` },
            'unknown_key',
            `Unknown key ${key}`,
            { field: key },
          ),
        );
      }
    }
    const stage =
      raw.stage === undefined
        ? 1
        : whole(raw.stage, where, 'stage', { min: 1, max: 99 }, issues);
    const round = whole(
      raw.round ?? '',
      where,
      'round',
      { min: 1, max: 999 },
      issues,
    );
    const match = whole(
      raw.match ?? '',
      where,
      'match',
      { min: 1, max: 9999 },
      issues,
    );
    const scores = pair(raw.scores, where, 'scores', issues);
    const bracket = bracketOf(raw.bracket, where, issues);
    const winner = winnerOf(raw.winner, where, issues);
    const reason = reasonOf(raw.reason, where, issues);
    let rounds: ImportedRound[] | undefined;
    if (raw.rounds !== undefined) {
      if (!Array.isArray(raw.rounds) || !raw.rounds.length) {
        issues.push(
          issue(
            where,
            'rounds_invalid',
            'rounds must be a list with at least one round',
            { field: 'rounds' },
          ),
        );
      } else {
        rounds = [];
        raw.rounds.forEach((r: unknown, j: number) => {
          const rwhere = { path: `${where.path}.rounds[${j}]` };
          if (!isObject(r)) {
            issues.push(
              issue(rwhere, 'rounds_invalid', 'A round must be an object', {
                field: 'rounds',
              }),
            );
            return;
          }
          const rscores = pair(r.scores, rwhere, 'scores', issues);
          const stats: ImportedStat[] = [];
          for (const [k, s] of (Array.isArray(r.stats)
            ? r.stats
            : []
          ).entries()) {
            const swhere = { path: `${rwhere.path}.stats[${k}]` };
            if (
              !isObject(s) ||
              typeof s.stat !== 'string' ||
              !s.stat.trim() ||
              (typeof s.value !== 'number' && typeof s.value !== 'string') ||
              (s.slot !== undefined && s.slot !== 1 && s.slot !== 2) ||
              (s.player !== undefined && typeof s.player !== 'string')
            ) {
              issues.push(
                issue(
                  swhere,
                  'stat_invalid',
                  'A statistic needs a stat name and a value, and a slot (1 or 2) or a player when it is about one',
                  { field: 'stats' },
                ),
              );
              continue;
            }
            stats.push({
              stat: s.stat.trim(),
              slot: s.slot as 1 | 2 | undefined,
              player: s.player?.trim() || undefined,
              value: s.value,
            });
          }
          if (r.stats !== undefined && !Array.isArray(r.stats)) {
            issues.push(
              issue(rwhere, 'stat_invalid', 'stats must be a list', {
                field: 'stats',
              }),
            );
          }
          if (rscores) rounds!.push({ scores: rscores, stats });
        });
      }
    }
    if (
      stage === undefined ||
      round === undefined ||
      match === undefined ||
      !scores
    )
      return;
    results.push({
      ...where,
      stage,
      bracket,
      round,
      match,
      scores,
      winner,
      reason,
      rounds,
    });
  });
  return { results, issues };
}

// What can be said without looking at the tournament: the same match twice
export function validateResults(results: ImportedResult[]): ResultIssue[] {
  const issues: ResultIssue[] = [];
  const seen = new Map<string, ResultWhere>();
  for (const r of results) {
    const key = `${r.stage}/${r.bracket}/${r.round}/${r.match}`;
    const first = seen.get(key);
    if (first) {
      issues.push(
        issue(
          r,
          'duplicate_row',
          `The same match is listed twice (first at ${first.line ?? first.path})`,
          {
            params: {
              stage: r.stage,
              round: r.round,
              match: r.match,
              first: first.line ?? 0,
            },
          },
        ),
      );
    } else seen.set(key, r);
  }
  return issues;
}

export const sortResultIssues = (issues: ResultIssue[]) =>
  [...issues].sort(
    (a, b) =>
      (a.line ?? 0) - (b.line ?? 0) ||
      (a.path ?? '').localeCompare(b.path ?? '', 'en', { numeric: true }),
  );
