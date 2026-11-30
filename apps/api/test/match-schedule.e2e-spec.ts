import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestApp, resetDatabase, signedInAs } from './test-app.js';

const UNKNOWN_ID = '0190a7c0-0000-7000-8000-000000000000';

type Match = {
  id: string;
  label: string;
  scheduledAt: string | null;
  predictionLock: string | null;
  slots: { team: { id: string } | null }[];
};
type Bracket = { rounds: { round: number; matches: Match[] }[] };

const inMinutes = (minutes: number) =>
  new Date(Date.now() + minutes * 60_000).toISOString();

// Ticket #65: when a match starts, and so when its predictions lock
describe('Match schedule (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let admin: { cookie: string; user: { id: string } };

  const server = () => app.getHttpServer();
  const schedule = (matchId: string, scheduledAt: unknown, cookie?: string) => {
    const req = request(server()).put(`/matches/${matchId}/schedule`);
    if (cookie) req.set('Cookie', cookie);
    return req.send({ scheduledAt });
  };

  // 3 teams: Match 1 is Seed 1's bye, Match 2 is Seed 2 against Seed 3,
  // the final waits for its teams
  const running = async () => {
    const as = (url: string) =>
      request(server()).post(url).set('Cookie', admin.cookie);
    const t = (
      await as('/tournaments')
        .send({ name: 'Winter Cup', game: 'Rocket League' })
        .expect(201)
    ).body as { id: string };
    const teamIds: string[] = [];
    for (let i = 1; i <= 3; i++) {
      const team = await prisma.team.create({ data: { name: `Seed ${i}` } });
      await as(`/tournaments/${t.id}/teams`).send({ teamId: team.id });
      teamIds.push(team.id);
    }
    await request(server())
      .put(`/tournaments/${t.id}/seeding`)
      .set('Cookie', admin.cookie)
      .send({ teamIds })
      .expect(200);
    const bracket = (
      await as(`/tournaments/${t.id}/bracket`)
        .send({ seeding: 'manual' })
        .expect(201)
    ).body as Bracket;
    const [bye, open] = bracket.rounds[0].matches;
    return { id: t.id, bye, open, final: bracket.rounds[1].matches[0] };
  };

  const matchIn = (bracket: Bracket, id: string) =>
    bracket.rounds.flatMap((r) => r.matches).find((m) => m.id === id)!;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    admin = await signedInAs(app, 'admin');
  });

  afterAll(async () => {
    await app.close();
  });

  it('sets, changes and clears a start time, returned in UTC', async () => {
    const { open, final } = await running();
    const res = await schedule(
      open.id,
      '2099-12-05T15:00:00+01:00',
      admin.cookie,
    ).expect(200);
    expect(matchIn(res.body, open.id).scheduledAt).toBe(
      '2099-12-05T14:00:00.000Z',
    );
    // A match whose teams are not known yet can be planned too
    await schedule(final.id, '2099-12-06T14:00:00Z', admin.cookie).expect(200);
    const cleared = await schedule(open.id, null, admin.cookie).expect(200);
    expect(matchIn(cleared.body, open.id).scheduledAt).toBeNull();
  });

  it('only lets admins change it', async () => {
    const { open } = await running();
    await schedule(open.id, inMinutes(60)).expect(401);
    for (const role of ['user', 'player'] as const) {
      const { cookie } = await signedInAs(app, role);
      await schedule(open.id, inMinutes(60), cookie).expect(403);
    }
    const stored = await prisma.match.findUniqueOrThrow({
      where: { id: open.id },
    });
    expect(stored.scheduledAt).toBeNull();
  });

  it('explains a wrong date, and an unknown match', async () => {
    const { open } = await running();
    for (const value of ['tomorrow', '2099-12-05T14:00:00', 42, undefined]) {
      const res = await schedule(open.id, value, admin.cookie).expect(400);
      expect(res.body.errors.scheduledAt[0]).toMatch(/with a time zone/);
    }
    const past = await schedule(open.id, inMinutes(-1), admin.cookie).expect(
      400,
    );
    expect(past.body.errors.scheduledAt).toEqual([
      'scheduledAt must be in the future: predictions lock at that time',
    ]);
    await schedule(UNKNOWN_ID, inMinutes(60), admin.cookie).expect(404);
  });

  it('refuses a bye and a played match', async () => {
    const { bye, open } = await running();
    const byeRes = await schedule(bye.id, inMinutes(60), admin.cookie).expect(
      409,
    );
    expect(byeRes.body.message).toBe(
      'Match 1 has a bye: it is not played, so it has no start time',
    );
    await request(server())
      .post(`/matches/${open.id}/result`)
      .set('Cookie', admin.cookie)
      .send({ scores: [2, 0], winnerSlot: 1 })
      .expect(201);
    const played = await schedule(open.id, inMinutes(60), admin.cookie).expect(
      409,
    );
    expect(played.body.message).toBe(
      'Match 2 is played: its start time can no longer change',
    );
  });

  it('locks predictions at the start, and never reopens them', async () => {
    const { open } = await running();
    const { cookie } = await signedInAs(app, 'user');
    const predict = () =>
      request(server())
        .post('/predictions')
        .set('Cookie', cookie)
        .send({ matchId: open.id, teamId: open.slots[0].team!.id });

    const start = new Date(Date.now() + 1500).toISOString();
    await schedule(open.id, start, admin.cookie).expect(200);
    await predict().expect(201);
    await prisma.prediction.deleteMany();
    await new Promise((resolve) => setTimeout(resolve, 1600));

    const late = await predict().expect(409);
    expect(late.body).toMatchObject({
      code: 'prediction_locked',
      reason: 'started',
    });
    // Moving or clearing the start would reopen them: refused
    for (const value of [inMinutes(60), null]) {
      const res = await schedule(open.id, value, admin.cookie).expect(409);
      expect(res.body.message).toBe(
        'Match 2 has started: its start time can no longer change',
      );
    }
    const bracket = await request(server())
      .get(
        `/tournaments/${(await prisma.stage.findFirstOrThrow()).tournamentId}/bracket`,
      )
      .expect(200);
    expect(matchIn(bracket.body, open.id).predictionLock).toBe('started');
  });

  it('logs who changed the time, from what to what', async () => {
    const { id, open } = await running();
    await schedule(open.id, '2099-12-05T14:00:00Z', admin.cookie).expect(200);
    await schedule(open.id, null, admin.cookie).expect(200);
    // A refused change logs nothing
    await schedule(open.id, inMinutes(-5), admin.cookie).expect(400);
    const entries = await prisma.scoreAuditLog.findMany({
      orderBy: { id: 'asc' },
    });
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({
      tournamentId: id,
      matchId: open.id,
      actorUserId: admin.user.id,
      action: 'schedule_changed',
      oldValue: { scheduledAt: null },
      newValue: { scheduledAt: '2099-12-05T14:00:00.000Z' },
    });
    expect(entries[1]).toMatchObject({
      oldValue: { scheduledAt: '2099-12-05T14:00:00.000Z' },
      newValue: { scheduledAt: null },
    });
  });
});
