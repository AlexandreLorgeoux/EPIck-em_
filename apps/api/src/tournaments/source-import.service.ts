import {
  ConflictException,
  HttpException,
  Injectable,
  UnprocessableEntityException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import type { AuthUser } from '../auth/auth-user.js';
import { slugify } from '../common/slug.js';
import { DEFAULT_POINTS } from '../engine/round-robin.js';
import type { Prisma } from '../generated/prisma/client.js';
import {
  checkPhases,
  planStage,
  rankEntrants,
  setScores,
  type BracketProblem,
  type PlayedSet,
  type StagePlan,
} from '../imports/source-bracket.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SourceError } from '../sources/source-error.js';
import { SourceRegistry } from '../sources/source-registry.js';
import type {
  SourceEntrant,
  SourceEvent,
  SourceTournamentSummary,
  TournamentSource,
} from '../sources/source-types.js';
import { BracketRecomputeService } from './bracket-recompute.service.js';
import { BracketService } from './bracket.service.js';
import type { RecordResultDto } from './dto/record-result.dto.js';
import type {
  ImportEventDto,
  SearchSourceDto,
} from './dto/source-import.dto.js';
import { MatchResultsService } from './match-results.service.js';
import { TournamentsService } from './tournaments.service.js';

type Tx = Prisma.TransactionClient;

// A bracket is rebuilt and each result recomputed one by one: past this size
// the import would not finish in time. A bigger event is refused, not cut.
export const MAX_ENTRANTS = 256;
const NAME_MAX = 80;
const TX = { timeout: 120_000, maxWait: 10_000 } as const;
const RECORDS_PER_INSERT = 500;

const sha256 = (payload: unknown) =>
  createHash('sha256').update(JSON.stringify(payload)).digest('hex');

const zoneOf = (timeZone: string | null) => {
  try {
    return timeZone
      ? new Intl.DateTimeFormat('en-US', { timeZone }).resolvedOptions()
          .timeZone
      : undefined;
  } catch {
    return undefined;
  }
};

// Something the import cannot build, said with the problems found so the
// web app can explain each one
const refused = (problems: BracketProblem[]) =>
  new UnprocessableEntityException({
    statusCode: 422,
    error: 'Unprocessable Entity',
    message: `This event cannot be imported: ${problems[0].message}`,
    code: 'import_refused',
    issues: problems,
  });

// Imports a tournament from another source (ticket #143): looks it up,
// shows what it holds, and builds it here, read-only, with its results.
// Knows the sources only through TournamentSource.
@Injectable()
export class SourceImportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sourceList: SourceRegistry,
    private readonly tournaments: TournamentsService,
    private readonly bracket: BracketService,
    private readonly recompute: BracketRecomputeService,
    private readonly results: MatchResultsService,
  ) {}

  sources() {
    return this.sourceList.list();
  }

  // The tournaments found, each event with what the import would do of it
  async search(name: string, dto: SearchSourceDto) {
    const source = this.reachable(name);
    const found = await source.search(dto.query);
    const refs = found.flatMap((t) => t.events.map((e) => e.ref));
    const already = refs.length
      ? await this.prisma.tournament.findMany({
          where: { externalRef: { in: refs }, source: { kind: source.name } },
          select: { id: true, slug: true, externalRef: true },
        })
      : [];
    const imported = new Map(already.map((t) => [t.externalRef, t]));
    return {
      source: source.name,
      results: found.map((t: SourceTournamentSummary) => ({
        ...t,
        events: t.events.map((event) => {
          const problems = checkPhases(event.phases);
          return {
            ...event,
            importable: problems.length === 0,
            problems,
            imported: imported.get(event.ref) ?? null,
          };
        }),
      })),
    };
  }

  async importEvent(actor: AuthUser, name: string, dto: ImportEventDto) {
    const source = this.reachable(name);
    const existing = await this.prisma.tournament.findFirst({
      where: { externalRef: dto.ref, source: { kind: source.name } },
      select: { id: true, slug: true },
    });
    if (existing) {
      throw new ConflictException({
        statusCode: 409,
        error: 'Conflict',
        message: 'This event is already imported',
        code: 'already_imported',
        tournament: existing,
      });
    }

    const event = await source.fetchEvent(dto.ref);
    const problems = this.problemsOf(event);
    const planned = problems.length ? null : this.plan(event);
    if (planned && !planned.ok) problems.push(...planned.problems);

    const record = await this.record(actor, source, event);
    if (problems.length) {
      await this.fail(record.id, problems[0].message, problems);
      throw refused(problems);
    }

    try {
      const stage = planned && planned.ok ? planned.plan : null;
      return await this.prisma.$transaction(
        (tx) => this.build(tx, actor, record, event, stage),
        TX,
      );
    } catch (error) {
      const issues =
        error instanceof HttpException
          ? (error.getResponse() as { issues?: BracketProblem[] }).issues
          : undefined;
      await this.fail(
        record.id,
        error instanceof Error ? error.message : 'The import failed',
        issues,
      );
      throw error;
    }
  }

  private reachable(name: string): TournamentSource {
    const source = this.sourceList.get(name);
    if (!source.configured()) {
      throw new SourceError(
        'not_configured',
        `The ${source.label} import is not configured on this server`,
      );
    }
    return source;
  }

  // What stops the event before anything is read of it
  private problemsOf(event: SourceEvent): BracketProblem[] {
    if (event.entrants.length > MAX_ENTRANTS) {
      return [
        {
          code: 'too_few_entrants',
          message: `The event has ${event.entrants.length} entrants: ${MAX_ENTRANTS} at most can be imported`,
          params: { entrants: event.entrants.length, max: MAX_ENTRANTS },
        },
      ];
    }
    return checkPhases(event.phases);
  }

  private plan(event: SourceEvent) {
    return event.phases.length
      ? planStage(event.phases[0], event.entrants)
      : null;
  }

  // The run, and what the source answered, kept as received. Kept even when
  // the import fails, to see why.
  private async record(
    actor: AuthUser,
    source: TournamentSource,
    event: SourceEvent,
  ) {
    const sourceRow = await this.sourceRow(source);
    const run = await this.prisma.sourceImport.create({
      data: {
        sourceId: sourceRow.id,
        requestedById: actor.id,
        externalRef: event.ref,
      },
    });
    const rows = event.records.map((r) => ({
      importId: run.id,
      sourceId: sourceRow.id,
      entityType: r.entityType,
      externalId: r.externalId,
      payload: r.payload as Prisma.InputJsonValue,
      payloadHash: sha256(r.payload),
    }));
    for (let i = 0; i < rows.length; i += RECORDS_PER_INSERT) {
      // The same payload twice adds nothing
      await this.prisma.sourceRecord.createMany({
        data: rows.slice(i, i + RECORDS_PER_INSERT),
        skipDuplicates: true,
      });
    }
    return { id: run.id, sourceId: sourceRow.id, kind: source.name };
  }

  private async sourceRow(source: TournamentSource) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('source-row'))`;
      return (
        (await tx.source.findFirst({ where: { kind: source.name } })) ??
        (await tx.source.create({
          data: { kind: source.name, name: source.label },
        }))
      );
    });
  }

  private async fail(
    importId: string,
    error: string,
    rowErrors?: BracketProblem[],
  ) {
    await this.prisma.sourceImport.update({
      where: { id: importId },
      data: {
        status: 'failed',
        finishedAt: new Date(),
        error: error.slice(0, 500),
        rowErrors: rowErrors as unknown as Prisma.InputJsonValue,
      },
    });
  }

  // The tournament, its entrants, its bracket and its results, in one
  // transaction: all of it, or nothing
  private async build(
    tx: Tx,
    actor: AuthUser,
    run: { id: string; sourceId: string; kind: string },
    event: SourceEvent,
    stage: StagePlan | null,
  ) {
    const solo = event.teamSize === null;
    const game = await this.game(tx, event, solo, run.kind);
    const startsAt = event.tournament.startsAt;
    const endsAt =
      startsAt && event.tournament.endsAt && event.tournament.endsAt >= startsAt
        ? event.tournament.endsAt
        : null;
    const title = `${event.tournament.name} - ${event.name}`;
    const name = (title.length <= NAME_MAX ? title : event.name || title).slice(
      0,
      NAME_MAX,
    );
    const venue = event.tournament.venue;

    const tournament = await tx.tournament.create({
      data: {
        name,
        slug: await this.tournaments.freeSlug(name),
        gameId: game.id,
        ownerUserId: actor.id,
        // Public from the start: it is only followed, never joined
        lifecycle: 'published',
        origin: 'imported',
        readOnly: true,
        sourceId: run.sourceId,
        externalRef: event.ref,
        participantKind: solo ? 'player' : 'team',
        teamMinStarters: event.teamSize ?? 1,
        teamMaxStarters: event.teamSize ?? 1,
        teamMaxSubstitutes: 0,
        startsAt,
        endsAt,
        timezone: zoneOf(event.tournament.timezone),
        venueMode: venue ? 'onsite' : 'online',
        venue,
      },
    });

    const ranks = rankEntrants(event.entrants);
    const registrations = await this.entrants(
      tx,
      tournament.id,
      run.sourceId,
      event,
      ranks,
    );

    let matches = 0;
    let recorded = 0;
    if (stage) {
      await this.recompute.lock(tx, tournament.id);
      const built = await this.stage(
        tx,
        tournament.id,
        event.phases[0].name,
        stage,
        registrations,
        ranks,
      );
      matches = stage.matches.length;
      await this.recompute.recompute(tx, tournament.id);
      recorded = await this.play(
        tx,
        actor,
        run.sourceId,
        stage,
        built,
        registrations,
      );
    }

    await tx.scoreAuditLog.create({
      data: {
        tournamentId: tournament.id,
        actorUserId: actor.id,
        action: 'tournament_imported',
        newValue: {
          source: run.kind,
          ref: event.ref,
          entrants: event.entrants.length,
          matches,
          results: recorded,
        },
      },
    });
    await tx.sourceImport.update({
      where: { id: run.id },
      data: {
        status: 'succeeded',
        finishedAt: new Date(),
        tournamentId: tournament.id,
      },
    });

    return {
      tournament: { id: tournament.id, slug: tournament.slug, name },
      summary: {
        entrants: event.entrants.length,
        matches,
        results: recorded,
        // No bracket yet at the source: followed from its page, filled later
        upcoming: stage === null,
      },
    };
  }

  private game(tx: Tx, event: SourceEvent, solo: boolean, kind: string) {
    const name = event.game?.name ?? 'Autre jeu';
    const slug = slugify(name) || 'game';
    return tx.game.upsert({
      where: { slug },
      update: {},
      create: {
        slug,
        name,
        participantKind: solo ? 'player' : 'team',
        maxTeamSize: event.teamSize ?? 1,
        externalRef: event.game ? `${kind}:videogame:${event.game.ref}` : null,
      },
    });
  }

  // The players, the teams and their registrations. A player seen in an
  // earlier import is the same player, found by what the source calls them.
  private async entrants(
    tx: Tx,
    tournamentId: string,
    sourceId: string,
    event: SourceEvent,
    ranks: Map<string, number>,
  ) {
    const refOf = (entrant: SourceEntrant, index: number) =>
      entrant.players[index]?.id
        ? `player:${entrant.players[index].id}`
        : `entrant:${entrant.id}:${index}`;
    // Everyone who plays, once
    const people = new Map<string, string>();
    for (const entrant of event.entrants) {
      const names = entrant.players.length
        ? entrant.players
        : [{ id: '', name: entrant.name }];
      names.forEach((p, i) => people.set(refOf(entrant, i), p.name));
    }
    const found = await tx.player.findMany({
      where: { sourceId, externalRef: { in: [...people.keys()] } },
      select: { id: true, externalRef: true },
    });
    const playerId = new Map(found.map((p) => [p.externalRef!, p.id]));
    const created = await tx.player.createManyAndReturn({
      data: [...people]
        .filter(([ref]) => !playerId.has(ref))
        .map(([externalRef, handle]) => ({ handle, sourceId, externalRef })),
      select: { id: true, externalRef: true },
    });
    created.forEach((p) => playerId.set(p.externalRef!, p.id));

    const ordered = [...event.entrants].sort(
      (a, b) => ranks.get(a.id)! - ranks.get(b.id)!,
    );
    const registration = new Map<string, string>();
    if (event.teamSize === null) {
      const rows = await tx.registration.createManyAndReturn({
        data: ordered.map((e) => ({
          tournamentId,
          playerId: playerId.get(refOf(e, 0))!,
          seed: ranks.get(e.id)!,
          status: 'registered' as const,
          sourceId,
        })),
        select: { id: true, playerId: true },
      });
      const byPlayer = new Map(rows.map((r) => [r.playerId, r.id]));
      for (const e of ordered) {
        registration.set(e.id, byPlayer.get(playerId.get(refOf(e, 0))!)!);
      }
      return registration;
    }

    const teams = await tx.team.createManyAndReturn({
      data: ordered.map((e) => ({
        name: e.name,
        sourceId,
        externalRef: `entrant:${e.id}`,
        captainPlayerId: e.players.length ? playerId.get(refOf(e, 0)) : null,
      })),
      select: { id: true, externalRef: true },
    });
    const teamId = new Map(teams.map((t) => [t.externalRef!, t.id]));
    const joinedOn = new Date();
    await tx.teamMember.createMany({
      data: ordered.flatMap((e) =>
        e.players.map((_, i) => ({
          teamId: teamId.get(`entrant:${e.id}`)!,
          playerId: playerId.get(refOf(e, i))!,
          joinedOn,
        })),
      ),
      skipDuplicates: true,
    });
    const rows = await tx.registration.createManyAndReturn({
      data: ordered.map((e) => ({
        tournamentId,
        teamId: teamId.get(`entrant:${e.id}`)!,
        seed: ranks.get(e.id)!,
        status: 'registered' as const,
        sourceId,
      })),
      select: { id: true, teamId: true },
    });
    const byTeam = new Map(rows.map((r) => [r.teamId, r.id]));
    for (const e of ordered) {
      registration.set(e.id, byTeam.get(teamId.get(`entrant:${e.id}`)!)!);
    }
    return registration;
  }

  // The stage, its groups and its matches, as the engine planned them
  private async stage(
    tx: Tx,
    tournamentId: string,
    name: string,
    plan: StagePlan,
    registrations: Map<string, string>,
    ranks: Map<string, number>,
  ) {
    const created = await tx.stage.create({
      data: {
        tournamentId,
        position: 1,
        name: name.slice(0, 80),
        format: plan.format,
        seedingMode: 'manual',
        params:
          plan.format === 'double_elim'
            ? { grandFinalReset: plan.grandFinalReset }
            : plan.format === 'round_robin'
              ? { points: { ...DEFAULT_POINTS } }
              : {},
      },
    });

    const registrationOfSeed = new Map(
      [...ranks].map(([entrantId, seed]) => [
        seed,
        registrations.get(entrantId)!,
      ]),
    );
    const pools = await tx.pool.createManyAndReturn({
      data: plan.groups.map((_, i) => ({
        stageId: created.id,
        name: String.fromCharCode(65 + i),
        position: i + 1,
      })),
      select: { id: true, position: true },
    });
    const poolId = (group: number | undefined) =>
      group === undefined
        ? null
        : pools.find((p) => p.position === group + 1)!.id;
    await tx.poolMember.createMany({
      data: plan.groups.flatMap((seeds, group) =>
        seeds.map((seed, i) => ({
          poolId: poolId(group)!,
          registrationId: registrationOfSeed.get(seed)!,
          position: i + 1,
          assignedBy: 'manual' as const,
        })),
      ),
    });

    await this.bracket.saveMatches(tx, created.id, plan.matches, 1, poolId);
    // Games to win, as the source's scores show them
    for (const round of plan.bestOf) {
      await tx.match.updateMany({
        where: {
          stageId: created.id,
          bracket: round.bracket,
          bracketRound: round.round,
        },
        data: { bestOf: round.bestOf },
      });
    }
    const matches = await tx.match.findMany({
      where: { stageId: created.id },
      select: { id: true, bracket: true, bracketRound: true, position: true },
    });
    return new Map(
      matches.map((m) => [
        `${m.bracket}|${m.bracketRound}|${m.position}`,
        m.id,
      ]),
    );
  }

  // Enters the results the source has, through the normal way of entering
  // one. A set whose teams are not known yet waits for the sets before it,
  // so the order does not matter.
  private async play(
    tx: Tx,
    actor: AuthUser,
    sourceId: string,
    plan: StagePlan,
    matchIds: Map<string, string>,
    registrations: Map<string, string>,
  ) {
    const bestOf = new Map(
      plan.bestOf.map((r) => [`${r.bracket}|${r.round}`, r.bestOf]),
    );
    let pending = [...plan.played];
    let recorded = 0;
    const problems = new Map<string, BracketProblem>();
    while (pending.length) {
      const waiting: PlayedSet[] = [];
      for (const set of pending) {
        const outcome = await this.playSet(
          tx,
          actor,
          sourceId,
          set,
          matchIds.get(`${set.bracket}|${set.round}|${set.position}`)!,
          bestOf.get(`${set.bracket}|${set.round}`) ?? 1,
          registrations,
        );
        if (outcome === 'done') {
          recorded++;
          problems.delete(set.setId);
        } else {
          waiting.push(set);
          problems.set(set.setId, outcome);
        }
      }
      // No progress: what still waits will not be played
      if (waiting.length === pending.length) break;
      pending = waiting;
    }
    if (pending.length) throw refused([...problems.values()]);
    return recorded;
  }

  private async playSet(
    tx: Tx,
    actor: AuthUser,
    sourceId: string,
    set: PlayedSet,
    matchId: string,
    bestOf: number,
    registrations: Map<string, string>,
  ): Promise<'done' | BracketProblem> {
    const unknown = (message: string): BracketProblem => ({
      code: 'unknown_structure',
      message,
      params: { set: set.label ?? set.setId },
    });
    const slots = await tx.matchSlot.findMany({
      where: { matchId },
      orderBy: { position: 'asc' },
      select: {
        position: true,
        assignment: { select: { registrationId: true, state: true } },
      },
    });
    // The teams are not known yet: the sets before this one come first
    if (slots.some((s) => s.assignment?.state !== 'assigned')) {
      return unknown(
        `The set ${set.label ?? set.setId} is played before the sets that lead to it`,
      );
    }
    const winner = registrations.get(set.winnerEntrantId);
    const loser = registrations.get(set.loserEntrantId);
    const winnerSlot = slots.find(
      (s) => s.assignment?.registrationId === winner,
    )?.position;
    const loserSlot = slots.find((s) => s.assignment?.registrationId === loser);
    if (!winnerSlot || !loserSlot) {
      return unknown(
        `The teams of the set ${set.label ?? set.setId} are not those of the match`,
      );
    }

    const [won, lost] = setScores(set, bestOf);
    const dto = {
      scores: winnerSlot === 1 ? [won, lost] : [lost, won],
      winnerSlot: winnerSlot as 1 | 2,
    } as RecordResultDto;
    // A savepoint, so a refusal leaves the transaction as it was
    await tx.$executeRawUnsafe('SAVEPOINT import_set');
    try {
      await this.results.recordWithin(tx, matchId, dto, actor, sourceId);
      await tx.$executeRawUnsafe('RELEASE SAVEPOINT import_set');
      return 'done';
    } catch (error) {
      await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT import_set');
      if (!(error instanceof HttpException)) throw error;
      return unknown(error.message);
    }
  }
}
