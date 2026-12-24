import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestApp, resetDatabase, signedInAs } from './test-app.js';

const UNKNOWN_ID = '0190a7c0-0000-7000-8000-000000000000';

type Tournament = {
  id: string;
  slug: string;
  name: string;
  status: string;
  [field: string]: unknown;
};

describe('Tournament duplication (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let owner: string;

  const as = (cookie: string) => ({
    get: (url: string) =>
      request(app.getHttpServer()).get(url).set('Cookie', cookie),
    post: (url: string) =>
      request(app.getHttpServer()).post(url).set('Cookie', cookie),
    put: (url: string) =>
      request(app.getHttpServer()).put(url).set('Cookie', cookie),
  });

  const create = async (body: object = {}) =>
    (
      await as(owner)
        .post('/tournaments')
        .send({
          name: 'Winter Cup',
          game: 'Rocket League',
          description: 'Monthly cup.',
          rulesText: 'Best of 3 from the semi-finals.',
          venueMode: 'onsite',
          venue: 'Hall 3, Lyon',
          timezone: 'Europe/Berlin',
          startsAt: '2027-01-10T14:00:00Z',
          endsAt: '2027-01-10T20:00:00Z',
          ...body,
        })
        .expect(201)
    ).body as Tournament;

  // Four teams in two groups, then a best-of-3 final: started, with an
  // audit entry for its points
  const started = async () => {
    const t = await create();
    await as(owner)
      .put(`/tournaments/${t.id}/registration`)
      .send({ capacity: 16, registrationMode: 'approval' })
      .expect(200);
    await as(owner)
      .put(`/tournaments/${t.id}/scoring`)
      .send({ pointsCorrectPick: 5, exactScoreBonus: 1, roundIncrement: 2 })
      .expect(200);
    for (const name of ['Alpha', 'Bravo', 'Charlie', 'Delta']) {
      const team = await prisma.team.create({ data: { name } });
      await as(owner)
        .post(`/tournaments/${t.id}/teams`)
        .send({ teamId: team.id })
        .expect(201);
    }
    await as(owner)
      .post(`/tournaments/${t.id}/bracket`)
      .send({
        seeding: 'auto',
        format: 'round_robin',
        groups: 2,
        points: { win: 2, draw: 1, loss: 0 },
        finalStage: {
          format: 'single_elim',
          seeding: 'auto',
          perGroup: 1,
          bestOf: 3,
        },
      })
      .expect(201);
    return t;
  };

  // Everything a tournament holds besides its own row
  const holdings = (tournamentId: string) =>
    Promise.all([
      prisma.registration.count({ where: { tournamentId } }),
      prisma.stage.count({ where: { tournamentId } }),
      prisma.match.count({ where: { stage: { tournamentId } } }),
      prisma.scoreAuditLog.count({ where: { tournamentId } }),
      prisma.tournamentInvite.count({ where: { tournamentId } }),
    ]);

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    owner = (await signedInAs(app, 'admin')).cookie;
  });

  afterAll(async () => {
    await app.close();
  });

  it('copies the settings and the points into a new draft', async () => {
    const source = await started();
    const res = await as(owner)
      .post(`/tournaments/${source.id}/duplicate`)
      .send({})
      .expect(201);
    const copy = res.body as Tournament;

    expect(copy).toMatchObject({
      name: 'Copie de Winter Cup',
      slug: 'copie-de-winter-cup',
      status: 'draft',
      game: { name: 'Rocket League' },
      description: 'Monthly cup.',
      rulesText: 'Best of 3 from the semi-finals.',
      venueMode: 'onsite',
      venue: 'Hall 3, Lyon',
      timezone: 'Europe/Berlin',
      // A new edition: its dates are set again
      startsAt: null,
      endsAt: null,
    });
    expect(copy.id).not.toBe(source.id);

    const row = await prisma.tournament.findUniqueOrThrow({
      where: { id: copy.id },
    });
    expect(row).toMatchObject({
      capacity: 16,
      registrationMode: 'approval',
      duplicatedFromId: source.id,
      lifecycle: 'draft',
    });
    const scoring = await as(owner)
      .get(`/tournaments/${copy.id}/scoring`)
      .expect(200);
    expect(scoring.body).toMatchObject({
      pointsCorrectPick: 5,
      exactScoreBonus: 1,
      roundIncrement: 2,
      isDefault: false,
    });
  });

  it('leaves the participants, the bracket and the history behind', async () => {
    const source = await started();
    const copy = (
      await as(owner).post(`/tournaments/${source.id}/duplicate`).expect(201)
    ).body as Tournament;
    expect(await holdings(copy.id)).toEqual([0, 0, 0, 0, 0]);
  });

  it('never changes the source', async () => {
    const source = await started();
    const before = {
      row: await prisma.tournament.findUniqueOrThrow({
        where: { id: source.id },
      }),
      scoring: await prisma.scoringConfig.findUniqueOrThrow({
        where: { tournamentId: source.id },
      }),
      holdings: await holdings(source.id),
    };
    await as(owner).post(`/tournaments/${source.id}/duplicate`).expect(201);
    expect({
      row: await prisma.tournament.findUniqueOrThrow({
        where: { id: source.id },
      }),
      scoring: await prisma.scoringConfig.findUniqueOrThrow({
        where: { tournamentId: source.id },
      }),
      holdings: await holdings(source.id),
    }).toEqual(before);
  });

  it('takes the name the admin chose, with its own slug', async () => {
    const source = await create();
    const first = (
      await as(owner)
        .post(`/tournaments/${source.id}/duplicate`)
        .send({ name: 'Winter Cup' })
        .expect(201)
    ).body as Tournament;
    expect(first.name).toBe('Winter Cup');
    expect(first.slug).toBe('winter-cup-2');
  });

  it('keeps the default points when the source has none', async () => {
    const source = await create();
    const copy = (
      await as(owner).post(`/tournaments/${source.id}/duplicate`).expect(201)
    ).body as Tournament;
    const scoring = await as(owner)
      .get(`/tournaments/${copy.id}/scoring`)
      .expect(200);
    expect(scoring.body.isDefault).toBe(true);
  });

  it('cuts a long copy name to the longest a name may be', async () => {
    const name = 'N'.repeat(80);
    const source = await create({ name });
    const copy = (
      await as(owner).post(`/tournaments/${source.id}/duplicate`).expect(201)
    ).body as Tournament;
    expect(copy.name).toHaveLength(80);
    expect(copy.name.startsWith('Copie de N')).toBe(true);
  });

  it('refuses a name that is too short, on its field', async () => {
    const source = await create();
    const res = await as(owner)
      .post(`/tournaments/${source.id}/duplicate`)
      .send({ name: 'W' })
      .expect(400);
    expect(res.body.errors).toEqual({
      name: ['name must be between 3 and 80 characters'],
    });
  });

  it('refuses an admin who does not own the tournament', async () => {
    const source = await create();
    const other = await signedInAs(app, 'admin');
    const res = await as(other.cookie)
      .post(`/tournaments/${source.id}/duplicate`)
      .expect(403);
    expect(res.body.message).toBe(
      'Only the owner of this tournament can duplicate it',
    );
    expect(await prisma.tournament.count()).toBe(1);
  });

  it.each(['user', 'player'] as const)('refuses a %s', async (role) => {
    const source = await create();
    const { cookie } = await signedInAs(app, role);
    await as(cookie).post(`/tournaments/${source.id}/duplicate`).expect(403);
    expect(await prisma.tournament.count()).toBe(1);
  });

  it('says when the tournament does not exist', async () => {
    await as(owner).post(`/tournaments/${UNKNOWN_ID}/duplicate`).expect(404);
  });

  describe('stage plan', () => {
    it('gives the copy the stages of its source', async () => {
      const source = await started();
      const copy = (
        await as(owner).post(`/tournaments/${source.id}/duplicate`).expect(201)
      ).body as Tournament;
      const res = await as(owner)
        .get(`/tournaments/${copy.id}/bracket/plan`)
        .expect(200);
      expect(res.body).toEqual({
        source: { id: source.id, name: 'Winter Cup' },
        plan: {
          format: 'round_robin',
          seeding: 'auto',
          bestOf: 1,
          groups: 2,
          points: { win: 2, draw: 1, loss: 0 },
          finalStage: {
            format: 'single_elim',
            seeding: 'auto',
            bestOf: 3,
            perGroup: 1,
          },
        },
      });
    });

    it('has no plan for a new tournament', async () => {
      const t = await create();
      const res = await as(owner)
        .get(`/tournaments/${t.id}/bracket/plan`)
        .expect(200);
      expect(res.body).toEqual({ source: null, plan: null });
    });

    it("reads a started tournament's own stages", async () => {
      const t = await started();
      const res = await as(owner)
        .get(`/tournaments/${t.id}/bracket/plan`)
        .expect(200);
      expect(res.body.source).toBeNull();
      expect(res.body.plan).toMatchObject({ format: 'round_robin' });
    });

    it('is only for admins', async () => {
      const t = await create();
      const { cookie } = await signedInAs(app, 'user');
      await as(cookie).get(`/tournaments/${t.id}/bracket/plan`).expect(403);
    });
  });
});
