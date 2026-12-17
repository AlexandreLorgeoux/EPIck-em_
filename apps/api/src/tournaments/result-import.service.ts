import {
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import {
  matchScore,
  roundsWinner,
  type RoundScores,
} from '../engine/result.js';
import type { Prisma } from '../generated/prisma/client.js';
import {
  parseResults,
  sortResultIssues,
  validateResults,
  type ImportedResult,
  type ImportedRound,
  type ResultIssue,
  type ResultWhere,
} from '../imports/results.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { BracketRecomputeService } from './bracket-recompute.service.js';
import { ImportResultsDto } from './dto/import-results.dto.js';
import type { RecordResultDto, RoundDto } from './dto/record-result.dto.js';
import { MatchResultsService } from './match-results.service.js';
import { TournamentEventsService } from './tournament-events.service.js';

type Tx = Prisma.TransactionClient;

// What a row of the file does, shown before the admin confirms
export interface ResultChange extends ResultWhere {
  matchId: string;
  stage: number;
  bracket: string;
  round: number;
  match: number;
  label: string;
  teams: (string | null)[];
  scores: [number, number];
  winnerSlot: 1 | 2 | null;
  // A first result, or a new version of one that exists
  change: 'record' | 'correct';
  previous: { version: number; scores: [number, number] } | null;
  reason?: string;
}

export interface ResultImportPlan {
  valid: boolean;
  issues: ResultIssue[];
  summary: { results: number; recorded: number; corrected: number } | null;
  changes: ResultChange[];
}

// Thrown to end the transaction without keeping what it wrote: a preview
// runs the whole import for real, then forgets it
class Rollback extends Error {
  constructor(readonly plan: ResultImportPlan) {
    super('rollback');
  }
}

const TX = { timeout: 120_000, maxWait: 10_000 } as const;
const scoreOf = (
  round: { scores: { slotPosition: number; score: number }[] },
  slot: number,
) => round.scores.find((s) => s.slotPosition === slot)?.score ?? 0;

// Loads match results from a file (ticket #117). Each line goes through the
// normal way of entering a result (the checks, the raw write, the audit entry
// and the recomputation of the bracket), one after the other in a single
// transaction, so the result of a round can feed the next one. One refusal
// anywhere forgets the whole file.
@Injectable()
export class ResultImportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly recompute: BracketRecomputeService,
    private readonly results: MatchResultsService,
    private readonly events: TournamentEventsService,
  ) {}

  // What the import would do, and every problem: nothing is kept
  async preview(actor: AuthUser, tournamentId: string, dto: ImportResultsDto) {
    const { plan } = await this.run(actor, tournamentId, dto, false);
    return plan;
  }

  async apply(actor: AuthUser, tournamentId: string, dto: ImportResultsDto) {
    const { plan, version } = await this.run(actor, tournamentId, dto, true);
    if (!plan.valid) {
      throw new UnprocessableEntityException({
        statusCode: 422,
        error: 'Unprocessable Entity',
        message: `The file has ${plan.issues.length} problem(s): nothing was imported`,
        issues: plan.issues,
      });
    }
    // Committed: everyone watching refetches the results and the ranking
    this.events.publish(tournamentId, version!, [
      { type: 'bracket' },
      { type: 'leaderboard' },
      ...plan.changes.map((c) => ({
        type: 'match-result' as const,
        data: { matchId: c.matchId },
      })),
    ]);
    return plan.summary;
  }

  private async run(
    actor: AuthUser,
    tournamentId: string,
    dto: ImportResultsDto,
    commit: boolean,
  ): Promise<{ plan: ResultImportPlan; version?: bigint }> {
    const tournament = await this.prisma.tournament.findUnique({
      where: { id: tournamentId },
      select: { ownerUserId: true, game: { select: { id: true } } },
    });
    if (!tournament)
      throw new NotFoundException(`No tournament ${tournamentId}`);
    if (tournament.ownerUserId !== actor.id) {
      throw new ForbiddenException(
        'Only the owner of this tournament can import into it',
      );
    }
    if (
      !(await this.prisma.match.count({ where: { stage: { tournamentId } } }))
    ) {
      throw new ConflictException(
        'This tournament has no bracket yet: there is no match to enter a result for',
      );
    }

    const parsed = parseResults(dto.format, dto.content);
    const issues: ResultIssue[] = [...parsed.issues];
    if (!parsed.results.length) {
      return {
        plan: {
          valid: false,
          issues: sortResultIssues(issues),
          summary: null,
          changes: [],
        },
      };
    }
    const duplicates = validateResults(parsed.results);
    issues.push(...duplicates);
    // A match listed twice is said once: the later line is not played
    const repeated = new Set(duplicates.map((d) => `${d.line}/${d.path}`));
    const toPlay = parsed.results.filter(
      (r) => !repeated.has(`${r.line}/${r.path}`),
    );

    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.recompute.lock(tx, tournamentId);
        const changes = await this.playAll(
          tx,
          actor,
          tournamentId,
          tournament.game.id,
          toPlay,
          issues,
        );
        const recorded = changes.filter((c) => c.change === 'record').length;
        const summary = {
          results: changes.length,
          recorded,
          corrected: changes.length - recorded,
        };
        const plan: ResultImportPlan = {
          valid: issues.length === 0,
          issues: sortResultIssues(issues),
          summary: issues.length ? null : summary,
          changes: issues.length ? [] : changes,
        };
        // A preview, or a file with a problem: forget everything it wrote
        if (!commit || !plan.valid) throw new Rollback(plan);

        const entry = await tx.scoreAuditLog.create({
          data: {
            tournamentId,
            actorUserId: actor.id,
            action: 'results_imported',
            newValue: { format: dto.format, ...summary },
          },
        });
        return { plan, version: entry.id };
      }, TX);
    } catch (error) {
      if (error instanceof Rollback) return { plan: error.plan };
      throw error;
    }
  }

  // Enters the results in the order of the file; one that waits for an
  // earlier match (its teams are not known yet) is tried again after the
  // others, so the file can list the matches in any order
  private async playAll(
    tx: Tx,
    actor: AuthUser,
    tournamentId: string,
    gameId: string,
    results: ImportedResult[],
    issues: ResultIssue[],
  ) {
    const done = new Map<ImportedResult, ResultChange>();
    const waiting = new Map<ImportedResult, ResultIssue>();
    let pending = [...results];
    while (pending.length) {
      const next: ImportedResult[] = [];
      for (const row of pending) {
        const outcome = await this.playOne(
          tx,
          actor,
          tournamentId,
          gameId,
          row,
        );
        if (outcome.kind === 'done') {
          done.set(row, outcome.change);
          waiting.delete(row);
        } else if (outcome.kind === 'wait') {
          waiting.set(row, outcome.issue);
          next.push(row);
        } else issues.push(outcome.issue);
      }
      // No progress: what still waits will not be played
      if (next.length === pending.length) break;
      pending = next;
    }
    for (const issue of waiting.values()) issues.push(issue);

    return results.filter((r) => done.has(r)).map((r) => done.get(r)!);
  }

  private async playOne(
    tx: Tx,
    actor: AuthUser,
    tournamentId: string,
    gameId: string,
    row: ImportedResult,
  ): Promise<
    | { kind: 'done'; change: ResultChange }
    | { kind: 'wait'; issue: ResultIssue }
    | { kind: 'refused'; issue: ResultIssue }
  > {
    const where: ResultWhere = { line: row.line, path: row.path };
    const found = await tx.match.findFirst({
      where: {
        stage: { tournamentId, position: row.stage },
        bracket: row.bracket,
        bracketRound: row.round,
        position: row.match,
      },
      select: { id: true },
    });
    if (!found) {
      return {
        kind: 'refused',
        issue: {
          ...where,
          code: 'unknown_match',
          message: `No match at stage ${row.stage}, ${row.bracket} bracket, round ${row.round}, match ${row.match}`,
          params: {
            stage: row.stage,
            bracket: row.bracket,
            round: row.round,
            match: row.match,
          },
        },
      };
    }

    const match = await tx.match.findUniqueOrThrow({
      where: { id: found.id },
      select: {
        label: true,
        results: {
          orderBy: { version: 'desc' },
          take: 1,
          select: {
            version: true,
            declaredWinnerSlot: true,
            rounds: {
              orderBy: { number: 'asc' },
              select: {
                scores: { select: { slotPosition: true, score: true } },
              },
            },
          },
        },
        slots: {
          orderBy: { position: 'asc' },
          select: {
            assignment: {
              select: {
                registration: {
                  select: {
                    team: { select: { name: true } },
                    player: { select: { handle: true } },
                  },
                },
              },
            },
          },
        },
      },
    });
    const winnerSlot =
      row.winner !== undefined ? row.winner : roundsWinner([row.scores]);
    const previous = match.results[0];
    const before = previous
      ? {
          version: previous.version,
          scores: matchScore(
            previous.rounds.map((r): RoundScores => [
              scoreOf(r, 1),
              scoreOf(r, 2),
            ]),
          ),
        }
      : null;
    // The same result again is not a new version
    if (
      before &&
      before.scores[0] === row.scores[0] &&
      before.scores[1] === row.scores[1] &&
      previous.declaredWinnerSlot === winnerSlot
    ) {
      return {
        kind: 'refused',
        issue: {
          ...where,
          code: 'unchanged',
          message: `${match.label} already has this result`,
          params: { label: match.label, version: before.version },
        },
      };
    }

    const change: ResultChange = {
      ...where,
      matchId: found.id,
      stage: row.stage,
      bracket: row.bracket,
      round: row.round,
      match: row.match,
      label: match.label,
      teams: match.slots.map(
        (s) =>
          s.assignment?.registration?.team?.name ??
          s.assignment?.registration?.player?.handle ??
          null,
      ),
      scores: row.scores,
      winnerSlot,
      change: previous ? 'correct' : 'record',
      previous: before && {
        version: before.version,
        scores: [...before.scores] as [number, number],
      },
      reason: row.reason,
    };

    const rounds = row.rounds
      ? await this.translateRounds(tx, gameId, row.rounds, where)
      : undefined;
    if (rounds && 'issue' in rounds)
      return { kind: 'refused', issue: rounds.issue };

    const dto = {
      scores: row.scores,
      winnerSlot,
      reason: row.reason,
      ...(rounds && { rounds: rounds.rounds }),
    } as RecordResultDto;

    // A savepoint, so a refusal leaves the transaction as it was
    await tx.$executeRawUnsafe('SAVEPOINT import_row');
    try {
      await this.results.recordWithin(tx, found.id, dto, actor);
      await tx.$executeRawUnsafe('RELEASE SAVEPOINT import_row');
      return { kind: 'done', change };
    } catch (error) {
      await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT import_row');
      if (!(error instanceof HttpException)) throw error;
      const refused = refusal(error, where);
      return {
        kind: refused.code === 'not_ready' ? 'wait' : 'refused',
        issue: refused,
      };
    }
  }

  // The statistics are named in the file (the statistic by its name, the
  // player by their handle); the normal way of entering a result wants ids
  private async translateRounds(
    tx: Tx,
    gameId: string,
    rounds: ImportedRound[],
    where: ResultWhere,
  ): Promise<{ rounds: RoundDto[] } | { issue: ResultIssue }> {
    const stats = await tx.gameStat.findMany({
      where: { gameId },
      select: { id: true, name: true },
    });
    const statId = new Map(stats.map((s) => [s.name.toLowerCase(), s.id]));
    const handles = [
      ...new Set(
        rounds.flatMap((r) =>
          r.stats.flatMap((s) =>
            [
              s.player,
              typeof s.value === 'string' ? s.value : undefined,
            ].filter((h): h is string => !!h),
          ),
        ),
      ),
    ];
    const players = handles.length
      ? await tx.player.findMany({
          where: {
            OR: handles.map((h) => ({
              handle: { equals: h, mode: 'insensitive' as const },
            })),
          },
          select: { id: true, handle: true },
        })
      : [];
    const playerId = new Map(
      players.map((p) => [p.handle.toLowerCase(), p.id]),
    );

    const out: RoundDto[] = [];
    for (const [i, round] of rounds.entries()) {
      const translated: NonNullable<RoundDto['stats']> = [];
      for (const [j, s] of round.stats.entries()) {
        const at = {
          ...where,
          path: where.path
            ? `${where.path}.rounds[${i}].stats[${j}]`
            : undefined,
        };
        const id = statId.get(s.stat.toLowerCase());
        if (!id) {
          return {
            issue: {
              ...at,
              code: 'unknown_stat',
              field: 'stat',
              message: `The game has no statistic named ${s.stat}`,
              params: { stat: s.stat },
            },
          };
        }
        const named = (handle: string) => playerId.get(handle.toLowerCase());
        const player = s.player ? named(s.player) : undefined;
        if (s.player && !player) {
          return {
            issue: {
              ...at,
              code: 'unknown_player',
              field: 'player',
              message: `No player named ${s.player}`,
              params: { handle: s.player },
            },
          };
        }
        // A player statistic (MVP) holds a player: its value is a handle
        let value: number | string = s.value;
        if (typeof s.value === 'string' && named(s.value))
          value = named(s.value)!;
        translated.push({ statId: id, slot: s.slot, playerId: player, value });
      }
      out.push({ scores: round.scores, stats: translated } as RoundDto);
    }
    return { rounds: out };
  }
}

// What the normal way of entering a result said, as a problem of the file:
// its own words, and the field it is about
function refusal(error: HttpException, where: ResultWhere): ResultIssue {
  const body = error.getResponse() as {
    message?: string | string[];
    errors?: Record<string, string[]>;
  };
  const [field, messages] = Object.entries(body.errors ?? {})[0] ?? [];
  const message =
    messages?.[0] ??
    (Array.isArray(body.message) ? body.message[0] : body.message) ??
    error.message;
  return {
    ...where,
    code: /cannot be played yet/.test(message)
      ? ('not_ready' as const)
      : 'rejected',
    field: field && columnOf(field),
    message,
  };
}

// The field of the API, as the file names it
const columnOf = (field: string) =>
  field === 'winnerSlot'
    ? 'winner'
    : field.startsWith('rounds')
      ? 'rounds'
      : field;
