import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { SourceError } from '../src/sources/source-error.js';
import {
  TOURNAMENT_SOURCES,
  type SourceEvent,
  type SourceTournamentSummary,
  type TournamentSource,
} from '../src/sources/source-types.js';
import { sourceEvent, type FixtureOptions } from './source-fixtures.js';
import { createTestApp, resetDatabase, signedInAs } from './test-app.js';

// A source that answers with invented events, so no test reaches the network
class FakeSource implements TournamentSource {
  readonly name = 'startgg' as const;
  readonly label = 'start.gg';
  isConfigured = true;
  events = new Map<string, SourceEvent>();
  calls: string[] = [];

  configured() {
    return this.isConfigured;
  }
  urlOf(ref: string) {
    return `https://www.start.gg/${ref}`;
  }
  async search(query: string): Promise<SourceTournamentSummary[]> {
    this.calls.push(`search:${query}`);
    if (query === 'inconnu') {
      throw new SourceError('not_found', 'start.gg has no such tournament');
    }
    return [
      {
        ref: 'tournament/coupe-test',
        name: 'Coupe Test',
        url: 'https://www.start.gg/tournament/coupe-test',
        startsAt: '2027-02-06T10:00:00.000Z',
        endsAt: null,
        venue: null,
        events: [...this.events.values()].map((e) => ({
          ref: e.ref,
          name: e.name,
          game: e.game?.name ?? null,
          entrants: e.entrants.length,
          startsAt: null,
          url: e.url,
          phases: e.phases.map((p) => ({
            name: p.name,
            format: p.format,
            sourceFormat: p.sourceFormat,
            supported: ['single_elim', 'double_elim', 'round_robin'].includes(
              p.format,
            ),
          })),
        })),
      },
    ];
  }
  async fetchEvent(ref: string) {
    this.calls.push(`event:${ref}`);
    const event = this.events.get(ref);
    if (!event)
      throw new SourceError('not_found', 'start.gg has no such event');
    return event;
  }
  // An event the source holds, under its own reference
  add(ref: string, options: FixtureOptions = {}) {
    const event = { ...sourceEvent(options), ref };
    event.url = this.urlOf(ref);
    this.events.set(ref, event);
    return event;
  }
}

describe('Source import API (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let adminCookie: string;
  let adminId: string;
  const source = new FakeSource();

  const as = (cookie: string) => ({
    get: (url: string) =>
      request(app.getHttpServer()).get(url).set('Cookie', cookie),
    post: (url: string) =>
      request(app.getHttpServer()).post(url).set('Cookie', cookie),
    put: (url: string) =>
      request(app.getHttpServer()).put(url).set('Cookie', cookie),
    patch: (url: string) =>
      request(app.getHttpServer()).patch(url).set('Cookie', cookie),
    delete: (url: string) =>
      request(app.getHttpServer()).delete(url).set('Cookie', cookie),
  });
  const admin = () => as(adminCookie);
  const REF = 'tournament/coupe-test/event/principal';
  const importEvent = (ref = REF) =>
    admin().post('/import/sources/startgg/events').send({ ref });

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp((builder) =>
      builder.overrideProvider(TOURNAMENT_SOURCES).useValue([source]),
    ));
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    source.isConfigured = true;
    source.events.clear();
    source.calls = [];
    const signedIn = await signedInAs(app, 'admin');
    adminCookie = signedIn.cookie;
    adminId = signedIn.user.id;
  });

  afterAll(async () => {
    await app.close();
  });

  describe('who can import', () => {
    it.each([
      ['get', '/import/sources'],
      ['post', '/import/sources/startgg/search'],
      ['post', '/import/sources/startgg/events'],
    ] as const)('%s %s refuses visitors with 401', async (method, url) => {
      await request(app.getHttpServer())[method](url).expect(401);
    });

    it.each(['user', 'player'] as const)(
      'refuses a %s with 403',
      async (role) => {
        const { cookie } = await signedInAs(app, role);
        await as(cookie).get('/import/sources').expect(403);
        await as(cookie)
          .post('/import/sources/startgg/events')
          .send({ ref: REF })
          .expect(403);
      },
    );

    it('lists the sources and whether the server can reach them', async () => {
      const res = await admin().get('/import/sources').expect(200);
      expect(res.body).toEqual([
        { name: 'startgg', label: 'start.gg', configured: true },
      ]);
      source.isConfigured = false;
      const again = await admin().get('/import/sources').expect(200);
      expect(again.body[0].configured).toBe(false);
    });

    it('says the import is not configured, without calling the source', async () => {
      source.isConfigured = false;
      const search = await admin()
        .post('/import/sources/startgg/search')
        .send({ query: 'coupe test' })
        .expect(503);
      expect(search.body.code).toBe('not_configured');
      const run = await importEvent().expect(503);
      expect(run.body.code).toBe('not_configured');
      expect(source.calls).toEqual([]);
      expect(await prisma.tournament.count()).toBe(0);
    });

    it('knows no other source', async () => {
      await admin()
        .post('/import/sources/challonge/search')
        .send({ query: 'coupe test' })
        .expect(404);
    });
  });

  describe('searching', () => {
    it('shows each event with its phases and what the import would do', async () => {
      source.add(REF, { entrants: 8 });
      source.add('tournament/coupe-test/event/swiss', { entrants: 8 });
      source.events.get('tournament/coupe-test/event/swiss')!.phases[0].format =
        'other';
      source.events.get(
        'tournament/coupe-test/event/swiss',
      )!.phases[0].sourceFormat = 'MATCHMAKING';

      const res = await admin()
        .post('/import/sources/startgg/search')
        .send({ query: 'https://www.start.gg/tournament/coupe-test' })
        .expect(200);
      const events = res.body.results[0].events;
      expect(events).toEqual([
        expect.objectContaining({
          ref: REF,
          entrants: 8,
          importable: true,
          problems: [],
          imported: null,
        }),
        expect.objectContaining({
          importable: false,
          problems: [
            expect.objectContaining({
              code: 'unsupported_format',
              params: { phase: 'Phase 1', format: 'MATCHMAKING' },
            }),
          ],
        }),
      ]);
    });

    it('marks an event that is already imported', async () => {
      source.add(REF);
      const imported = await importEvent().expect(201);
      const res = await admin()
        .post('/import/sources/startgg/search')
        .send({ query: 'coupe test' })
        .expect(200);
      expect(res.body.results[0].events[0].imported).toEqual({
        id: imported.body.tournament.id,
        slug: imported.body.tournament.slug,
        externalRef: REF,
      });
    });

    it('refuses a query that is too short, next to the field', async () => {
      const res = await admin()
        .post('/import/sources/startgg/search')
        .send({ query: 'ab' })
        .expect(400);
      expect(res.body.errors.query).toHaveLength(1);
    });

    it('passes on what the source says when it finds nothing', async () => {
      await admin()
        .post('/import/sources/startgg/search')
        .send({ query: 'inconnu' })
        .expect(404);
    });
  });

  describe('importing a bracket', () => {
    it('creates the tournament, read-only, with its source', async () => {
      source.add(REF, { entrants: 8 });
      const res = await importEvent().expect(201);
      expect(res.body.summary).toEqual({
        entrants: 8,
        matches: 7,
        results: 7,
        upcoming: false,
      });

      const tournament = await prisma.tournament.findUniqueOrThrow({
        where: { id: res.body.tournament.id },
        include: { source: true, game: true },
      });
      expect(tournament).toMatchObject({
        name: 'Coupe Test - Coupe Test',
        origin: 'imported',
        readOnly: true,
        lifecycle: 'published',
        ownerUserId: adminId,
        externalRef: REF,
        participantKind: 'player',
        venueMode: 'onsite',
        venue: 'Salle des fetes, Lyon',
        timezone: 'Europe/Paris',
      });
      expect(tournament.source).toMatchObject({
        kind: 'startgg',
        name: 'start.gg',
      });
      expect(tournament.game).toMatchObject({
        name: 'Jeu Test',
        participantKind: 'player',
      });
      expect(tournament.startsAt?.toISOString()).toBe(
        '2027-02-06T10:00:00.000Z',
      );
    });

    it('names its source as text with a link, and nothing else of it', async () => {
      source.add(REF);
      const { body } = await importEvent().expect(201);
      const page = await request(app.getHttpServer())
        .get(`/tournaments/${body.tournament.slug}`)
        .expect(200);
      expect(page.body).toMatchObject({
        origin: 'imported',
        readOnly: true,
        source: {
          name: 'startgg',
          label: 'start.gg',
          url: `https://www.start.gg/${REF}`,
        },
      });
      expect(page.body.status).toBe('finished');
    });

    it('seeds the entrants and plays every set as the source says', async () => {
      source.add(REF, { entrants: 8 });
      const { body } = await importEvent().expect(201);
      const id = body.tournament.id as string;

      const registrations = await prisma.registration.findMany({
        where: { tournamentId: id },
        include: { player: true },
        orderBy: { seed: 'asc' },
      });
      expect(registrations.map((r) => [r.seed, r.player?.handle])).toEqual(
        Array.from({ length: 8 }, (_, i) => [i + 1, `Joueur 0${i + 1}`]),
      );
      expect(registrations.every((r) => r.status === 'registered')).toBe(true);

      // The better seed won every set: the first seed is the champion
      const outcomes = await prisma.matchOutcome.findMany({
        where: { match: { stage: { tournamentId: id } } },
        include: { match: true },
      });
      expect(outcomes.filter((o) => o.state === 'decided')).toHaveLength(7);
      const final = outcomes.find(
        (o) => o.match.bracketRound === 3 && o.match.bracket === 'winners',
      )!;
      expect(final.winnerRegistrationId).toBe(registrations[0].id);

      // Each result comes from its source, entered like any other
      const results = await prisma.matchResult.findMany({
        where: { match: { stage: { tournamentId: id } } },
      });
      expect(results).toHaveLength(7);
      expect(results.every((r) => r.sourceId !== null)).toBe(true);
      expect(results.every((r) => r.reportedById === adminId)).toBe(true);
    });

    it('reads the best-of from the games won', async () => {
      source.add(REF, { entrants: 4 });
      const { body } = await importEvent().expect(201);
      const matches = await prisma.match.findMany({
        where: { stage: { tournamentId: body.tournament.id } },
      });
      // Winners won 2 games: first to 2
      expect(matches.every((m) => m.bestOf === 3)).toBe(true);
      const results = await prisma.matchResult.findMany({
        include: { rounds: { include: { scores: true } } },
      });
      for (const result of results) {
        const scores = result.rounds[0].scores
          .map((s) => s.score)
          .sort((a, b) => a - b);
        expect(scores[1]).toBe(2);
        expect(scores[0]).toBeLessThan(2);
      }
    });

    it('keeps what the source answered, as received', async () => {
      source.add(REF, { entrants: 4 });
      const { body } = await importEvent().expect(201);
      const run = await prisma.sourceImport.findFirstOrThrow({
        include: { records: true },
      });
      expect(run).toMatchObject({
        status: 'succeeded',
        tournamentId: body.tournament.id,
        requestedById: adminId,
        externalRef: REF,
        error: null,
      });
      expect(run.finishedAt).not.toBeNull();
      // The event and its four entrants
      expect(run.records.map((r) => r.entityType).sort()).toEqual([
        'entrant',
        'entrant',
        'entrant',
        'entrant',
        'event',
      ]);
      expect(run.records.every((r) => r.payloadHash.length === 64)).toBe(true);
      // The records cannot be changed: they are what the source said
      await expect(
        prisma.sourceRecord.update({
          where: { id: run.records[0].id },
          data: { payload: {} },
        }),
      ).rejects.toThrow(/append-only/);
      await expect(
        prisma.sourceRecord.delete({ where: { id: run.records[0].id } }),
      ).rejects.toThrow(/append-only/);
    });

    it('writes the import in the audit log', async () => {
      source.add(REF, { entrants: 4 });
      const { body } = await importEvent().expect(201);
      const entry = await prisma.scoreAuditLog.findFirstOrThrow({
        where: {
          tournamentId: body.tournament.id,
          action: 'tournament_imported',
        },
      });
      expect(entry.actorUserId).toBe(adminId);
      expect(entry.newValue).toMatchObject({
        source: 'startgg',
        ref: REF,
        entrants: 4,
        results: 3,
      });
    });

    it('refuses the same event twice', async () => {
      source.add(REF);
      const first = await importEvent().expect(201);
      const again = await importEvent().expect(409);
      expect(again.body).toMatchObject({
        code: 'already_imported',
        tournament: { id: first.body.tournament.id },
      });
      expect(await prisma.tournament.count()).toBe(1);
    });

    it('imports a bracket still being played, with what is known', async () => {
      source.add(REF, { entrants: 8, played: 3 });
      const { body } = await importEvent().expect(201);
      expect(body.summary).toMatchObject({ matches: 7, results: 3 });
      const page = await request(app.getHttpServer())
        .get(`/tournaments/${body.tournament.slug}`)
        .expect(200);
      expect(page.body.status).toBe('running');
    });

    it.each([3, 5, 6, 11])(
      'imports a bracket of %i entrants, byes included',
      async (entrants) => {
        source.add(REF, { entrants });
        const { body } = await importEvent().expect(201);
        expect(body.summary.results).toBe(entrants - 1);
        const page = await request(app.getHttpServer())
          .get(`/tournaments/${body.tournament.slug}`)
          .expect(200);
        expect(page.body.status).toBe('finished');
      },
    );

    it('imports a double elimination bracket, losers and grand final', async () => {
      source.add(REF, { format: 'double_elim', entrants: 8 });
      const { body } = await importEvent().expect(201);
      expect(body.summary.results).toBe(14);
      const stage = await prisma.stage.findFirstOrThrow({
        where: { tournamentId: body.tournament.id },
      });
      expect(stage.format).toBe('double_elim');
      expect(stage.params).toEqual({ grandFinalReset: true });
      const brackets = await prisma.match.groupBy({
        by: ['bracket'],
        where: { stageId: stage.id },
      });
      expect(brackets.map((b) => b.bracket).sort()).toEqual([
        'grand_final',
        'losers',
        'winners',
      ]);
      // The grand final was won from the winners side: no reset
      const skipped = await prisma.matchOutcome.count({
        where: { state: 'skipped', match: { stageId: stage.id } },
      });
      expect(skipped).toBe(1);
    });

    it('imports the groups of a round robin', async () => {
      source.add(REF, { format: 'round_robin', entrants: 6 });
      const { body } = await importEvent().expect(201);
      expect(body.summary).toMatchObject({ matches: 6, results: 6 });
      const pools = await prisma.pool.findMany({
        where: { stage: { tournamentId: body.tournament.id } },
        include: { members: true },
        orderBy: { position: 'asc' },
      });
      expect(pools.map((p) => [p.name, p.members.length])).toEqual([
        ['A', 3],
        ['B', 3],
      ]);
      const standings = await prisma.stageStanding.findMany({
        where: { stage: { tournamentId: body.tournament.id } },
      });
      expect(standings).toHaveLength(6);
      expect(standings.reduce((sum, s) => sum + s.wins, 0)).toBe(6);
    });

    it('imports a team event with its teams and players', async () => {
      source.add(REF, { entrants: 4, teamSize: 2 });
      const { body } = await importEvent().expect(201);
      const tournament = await prisma.tournament.findUniqueOrThrow({
        where: { id: body.tournament.id },
      });
      expect(tournament).toMatchObject({
        participantKind: 'team',
        teamMinStarters: 2,
        teamMaxStarters: 2,
      });
      const teams = await prisma.team.findMany({
        include: { members: { include: { player: true } }, captain: true },
        orderBy: { name: 'asc' },
      });
      expect(teams.map((t) => t.name)).toEqual([
        'Equipe 01',
        'Equipe 02',
        'Equipe 03',
        'Equipe 04',
      ]);
      expect(teams[0].members.map((m) => m.player.handle).sort()).toEqual([
        'Joueur 01-1',
        'Joueur 01-2',
      ]);
      expect(teams[0].captain?.handle).toBe('Joueur 01-1');
      expect(
        await prisma.registration.count({
          where: { tournamentId: body.tournament.id, teamId: { not: null } },
        }),
      ).toBe(4);
    });

    it('takes a player seen in an earlier import for the same player', async () => {
      source.add(REF, { entrants: 4 });
      source.add('tournament/coupe-test/event/autre', { entrants: 4 });
      await importEvent().expect(201);
      expect(await prisma.player.count()).toBe(4);
      await importEvent('tournament/coupe-test/event/autre').expect(201);
      expect(await prisma.player.count()).toBe(4);
      expect(await prisma.source.count({ where: { kind: 'startgg' } })).toBe(1);
      expect(await prisma.registration.count()).toBe(8);
    });

    it('imports an event without seeds, in a fixed order', async () => {
      source.add(REF, { entrants: 4, unseeded: true });
      const { body } = await importEvent().expect(201);
      expect(body.summary.results).toBe(3);
    });
  });

  describe('an event without a bracket yet', () => {
    it('is imported as upcoming, with its entrants', async () => {
      source.add(REF, { entrants: 6, noBracket: true });
      const { body } = await importEvent().expect(201);
      expect(body.summary).toEqual({
        entrants: 6,
        matches: 0,
        results: 0,
        upcoming: true,
      });
      expect(
        await prisma.stage.count({
          where: { tournamentId: body.tournament.id },
        }),
      ).toBe(0);
      expect(
        await prisma.registration.count({
          where: { tournamentId: body.tournament.id },
        }),
      ).toBe(6);
      const page = await request(app.getHttpServer())
        .get(`/tournaments/${body.tournament.slug}`)
        .expect(200);
      expect(page.body.status).toBe('published');
      await request(app.getHttpServer())
        .get(`/tournaments/${body.tournament.id}/bracket`)
        .expect(404);
    });

    it('is imported with no entrants at all', async () => {
      source.add(REF, { entrants: 0, noBracket: true });
      const { body } = await importEvent().expect(201);
      expect(body.summary).toMatchObject({ entrants: 0, upcoming: true });
    });
  });

  describe('what it refuses', () => {
    const issues = (res: { body: { issues: { code: string }[] } }) =>
      res.body.issues.map((i) => i.code);

    it('a phase format it does not build, naming it', async () => {
      const event = source.add(REF);
      event.phases[0].format = 'other';
      event.phases[0].sourceFormat = 'MATCHMAKING';
      const res = await importEvent().expect(422);
      expect(res.body.code).toBe('import_refused');
      expect(res.body.issues).toEqual([
        expect.objectContaining({
          code: 'unsupported_format',
          params: { phase: 'Phase 1', format: 'MATCHMAKING' },
        }),
      ]);
      expect(await prisma.tournament.count()).toBe(0);
    });

    it('a Swiss phase, which is not imported yet', async () => {
      const event = source.add(REF);
      event.phases[0].format = 'swiss';
      event.phases[0].sourceFormat = 'SWISS';
      expect(issues(await importEvent().expect(422))).toEqual([
        'unsupported_format',
      ]);
    });

    it('an event with several phases', async () => {
      const event = source.add(REF);
      event.phases.push({ ...event.phases[0], id: 'phase-2' });
      expect(issues(await importEvent().expect(422))).toEqual([
        'several_phases',
      ]);
    });

    it('a bracket that is not the one built from the seeds', async () => {
      const event = source.add(REF, { entrants: 8 });
      const sets = event.phases[0].groups[0].sets;
      const first = sets.find((s) => s.round === 1)!;
      first.slots[1].entrantId = first.slots[0].entrantId;
      const res = await importEvent().expect(422);
      expect(issues(res)).toContain('unknown_structure');
      expect(await prisma.tournament.count()).toBe(0);
    });

    it('a result that does not fit the match, and keeps nothing', async () => {
      const event = source.add(REF, { entrants: 4 });
      // The final won by someone who did not play it
      const final = event.phases[0].groups[0].sets.find((s) => s.round === 2)!;
      final.winnerEntrantId = 'e04';
      final.slots[0].entrantId = 'e04';
      await importEvent().expect(422);
      expect(await prisma.tournament.count()).toBe(0);
      expect(await prisma.registration.count()).toBe(0);
      expect(await prisma.matchResult.count()).toBe(0);
    });

    it('an event too big to import', async () => {
      source.add(REF, { entrants: 300, noBracket: true });
      const res = await importEvent().expect(422);
      expect(res.body.issues[0].params).toEqual({ entrants: 300, max: 256 });
    });

    it('an event the source does not have', async () => {
      await importEvent().expect(404);
      expect(await prisma.tournament.count()).toBe(0);
    });

    it('keeps the failed run, to see why', async () => {
      const event = source.add(REF);
      event.phases[0].format = 'other';
      event.phases[0].sourceFormat = 'MATCHMAKING';
      await importEvent().expect(422);
      const run = await prisma.sourceImport.findFirstOrThrow();
      expect(run).toMatchObject({ status: 'failed', tournamentId: null });
      expect(run.error).toMatch(/MATCHMAKING/);
      expect(run.rowErrors).toEqual([
        expect.objectContaining({ code: 'unsupported_format' }),
      ]);
    });
  });

  describe('a read-only tournament', () => {
    let id: string;
    let matchId: string;

    beforeEach(async () => {
      source.add(REF, { entrants: 8, played: 4 });
      const { body } = await importEvent().expect(201);
      id = body.tournament.id;
      matchId = (
        await prisma.match.findFirstOrThrow({
          where: { stage: { tournamentId: id }, outcome: { state: 'pending' } },
        })
      ).id;
    });

    it.each([
      ['patch', (t: string) => `/tournaments/${t}`, { name: 'Autre nom' }],
      ['post', (t: string) => `/tournaments/${t}/publish`, {}],
      ['delete', (t: string) => `/tournaments/${t}`, undefined],
      ['post', (t: string) => `/tournaments/${t}/bracket`, { seeding: 'auto' }],
      [
        'put',
        (t: string) => `/tournaments/${t}/bracket/best-of`,
        { round: 1, bestOf: 3 },
      ],
      ['post', (t: string) => `/tournaments/${t}/bracket/rounds`, {}],
      ['put', (t: string) => `/tournaments/${t}/seeding`, { teamIds: [] }],
      ['post', (t: string) => `/tournaments/${t}/teams`, { teamId: 'x' }],
      ['put', (t: string) => `/tournaments/${t}/registration`, {}],
      ['post', (t: string) => `/tournaments/${t}/registrations`, {}],
      ['post', (t: string) => `/tournaments/${t}/invites`, {}],
      [
        'post',
        (t: string) => `/tournaments/${t}/import/participants`,
        { format: 'csv', content: 'name\nA' },
      ],
      [
        'post',
        (t: string) => `/tournaments/${t}/import/results`,
        { format: 'csv', content: 'round,match,score1,score2' },
      ],
    ] as const)(
      'refuses %s %s: entrants, bracket and settings come from the source',
      async (method, path, body) => {
        const call = admin()[method](path(id));
        const res = await (body === undefined ? call : call.send(body));
        expect(res.status).toBe(409);
        expect(res.body.code).toBe('read_only');
      },
    );

    it.each([
      ['post', `/result`, { scores: [2, 0], winnerSlot: 1 }],
      ['post', `/placements`, { placements: [] }],
      ['put', `/schedule`, { scheduledAt: '2027-02-06T10:00:00.000Z' }],
    ] as const)(
      'refuses %s on a match: the results and the schedule are the source’s',
      async (method, path, body) => {
        const res = await admin()
          [method](`/matches/${matchId}${path}`)
          .send(body);
        expect(res.status).toBe(409);
        expect(res.body.code).toBe('read_only');
      },
    );

    it('still lets the admin set the points of the predictions', async () => {
      const res = await admin()
        .put(`/tournaments/${id}/scoring`)
        .send({ pointsCorrectPick: 5, exactScoreBonus: 1, roundIncrement: 2 })
        .expect(200);
      expect(res.body).toMatchObject({ pointsCorrectPick: 5 });
    });

    it('still lets everyone read it, and users predict on it', async () => {
      await request(app.getHttpServer()).get(`/tournaments/${id}`).expect(200);
      await request(app.getHttpServer())
        .get(`/tournaments/${id}/bracket`)
        .expect(200);
      const { cookie } = await signedInAs(app, 'user');
      const res = await as(cookie)
        .post('/predictions')
        .send({ matchId, pickedSlot: 1 });
      // Predictions are not a change to the tournament
      expect(res.status).not.toBe(409);
    });

    it('lets the admin copy it into a tournament of their own', async () => {
      const res = await admin()
        .post(`/tournaments/${id}/duplicate`)
        .send({})
        .expect(201);
      expect(res.body).toMatchObject({ origin: 'internal', readOnly: false });
      expect(res.body.source).toBeNull();
      // The copy is theirs to edit
      await admin()
        .patch(`/tournaments/${res.body.id}`)
        .send({ name: 'Ma copie' })
        .expect(200);
    });

    it('leaves the tournaments made here as they were', async () => {
      const created = await admin()
        .post('/tournaments')
        .send({ name: 'Winter Cup', game: 'Rocket League' })
        .expect(201);
      expect(created.body).toMatchObject({
        origin: 'internal',
        readOnly: false,
        source: null,
      });
      await admin()
        .patch(`/tournaments/${created.body.id}`)
        .send({ name: 'Winter Cup 2' })
        .expect(200);
    });
  });
});
