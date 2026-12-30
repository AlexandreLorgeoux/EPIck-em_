import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { PasswordService } from '../src/auth/password.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import {
  demoAccounts,
  DEMO_ADMIN_EMAIL,
  DEMO_USER_EMAIL,
} from '../src/seed/demo-accounts.js';
import { seedDemo, type FullDemoSummary } from '../src/seed/demo.js';
import { BracketRecomputeService } from '../src/tournaments/bracket-recompute.service.js';
import { createTestApp, resetDatabase, signedInAs } from './test-app.js';

// The demo of the online platform (ticket #88): a tournament of each
// format, partly played, filled with predictions, and a seed that starts
// over without duplicating anything
describe('Demo seed (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let summary: FullDemoSummary;

  const server = () => app.getHttpServer();
  const bySlug = (slug: string) =>
    prisma.tournament.findUniqueOrThrow({
      where: { slug },
      include: { stages: { orderBy: { position: 'asc' } } },
    });
  const slugOf = (index: number) => summary.tournaments[index].slug;

  // What a second run must give again, whatever the new ids
  const counts = async () => ({
    tournaments: await prisma.tournament.count(),
    games: await prisma.game.count(),
    teams: await prisma.team.count(),
    players: await prisma.player.count(),
    users: await prisma.user.count(),
    results: await prisma.matchResult.count(),
    predictions: await prisma.prediction.count(),
    questions: await prisma.question.count(),
    answers: await prisma.answer.count(),
    audit: await prisma.scoreAuditLog.count(),
  });

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDatabase(prisma);
    summary = await seedDemo(app);
    // The whole demo: close to the default 10 s on a slow machine
  }, 20_000);

  afterAll(async () => {
    await app.close();
  });

  it("asks Pick'em questions, answered or still open", async () => {
    const res = await Promise.all(
      [slugOf(0), slugOf(1)].map(async (slug) => {
        const { id } = await bySlug(slug);
        return (await request(server()).get(`/tournaments/${id}/questions`))
          .body as { template: string; answered: boolean; lock: object }[];
      }),
    );
    expect(res[0]).toMatchObject([
      { template: 'final_place', answered: false, lock: { reason: null } },
    ]);
    expect(res[1].map((q) => q.template)).toEqual([
      'tournament_winner',
      'finalists',
      'most_chosen_stat',
    ]);
    expect(res[1].every((q) => q.answered)).toBe(true);
  });

  it('creates a running tournament of each format', async () => {
    expect(summary.removed).toBe(0);
    const formats = [];
    for (const { slug } of summary.tournaments) {
      const res = await request(server())
        .get(`/tournaments/${slug}`)
        .expect(200);
      expect(res.body.status).toBe('running');
      formats.push((await bySlug(slug)).stages.map((s) => s.format));
    }
    expect(formats).toEqual([
      ['single_elim'],
      ['round_robin', 'double_elim'],
      ['swiss'],
      ['ffa'],
    ]);
    expect(summary.tournaments.map((t) => t.results)).toEqual([2, 14, 6, 3]);
  });

  it('uses invented games, teams and players only', async () => {
    const games = await prisma.game.findMany({ orderBy: { name: 'asc' } });
    expect(games.map((g) => g.name)).toEqual([
      'Arène Turbo',
      'Chute Libre',
      'Givre et Gloire',
    ]);
    expect(await prisma.team.count()).toBe(28);
    expect(await prisma.player.count()).toBe(40);
    const users = await prisma.user.findMany();
    for (const user of users) {
      expect(user.email).toMatch(/@demo\.oracup\.test$/);
      expect(user.isSynthetic).toBe(true);
    }
  });

  it('plays the groups, then starts the final with one match live', async () => {
    const { id, stages } = await bySlug(slugOf(1));
    const [groups, final] = stages;
    const now = new Date();
    const matches = await prisma.match.findMany({
      where: { stage: { tournamentId: id } },
      include: { outcome: true, predictions: true },
    });
    const ofStage = (stageId: string) =>
      matches.filter((m) => m.stageId === stageId);
    expect(ofStage(groups.id).every((m) => m.outcome?.resultId != null)).toBe(
      true,
    );
    const live = matches.filter(
      (m) =>
        m.scheduledAt && m.scheduledAt <= now && m.outcome?.resultId == null,
    );
    expect(live).toHaveLength(1);
    expect(live[0].stageId).toBe(final.id);
    expect(live[0].predictions.length).toBeGreaterThan(0);
    // Its predictions wait for the result
    expect(live[0].predictions.every((p) => p.status === 'pending')).toBe(true);
    // Results come with the game's statistics (ticket #74)
    expect(
      await prisma.roundStat.count({
        where: { round: { matchResult: { match: { stageId: final.id } } } },
      }),
    ).toBeGreaterThan(0);
  });

  it('plays the Swiss and FFA stages round by round', async () => {
    const swiss = await bySlug(slugOf(2));
    const rounds = await prisma.match.groupBy({
      by: ['bracketRound'],
      where: { stage: { tournamentId: swiss.id } },
      _count: true,
    });
    expect(rounds.map((r) => r._count)).toEqual([4, 4]);

    const ffa = await bySlug(slugOf(3));
    const placements = await prisma.roundScore.findMany({
      where: {
        round: { matchResult: { match: { stage: { tournamentId: ffa.id } } } },
      },
    });
    // 3 lobbies of 6 teams, each place given once
    expect(placements).toHaveLength(18);
    expect(placements.every((p) => p.placement != null)).toBe(true);
  });

  it('fills the predictions, some resolved and some pending', async () => {
    const statuses = await prisma.prediction.groupBy({
      by: ['status'],
      _count: true,
    });
    const count = (status: string) =>
      statuses.find((s) => s.status === status)?._count ?? 0;
    expect(count('correct')).toBeGreaterThan(0);
    expect(count('wrong')).toBeGreaterThan(0);
    expect(count('pending')).toBeGreaterThan(0);

    const leaderboard = await request(server()).get('/leaderboard').expect(200);
    expect(leaderboard.body.total).toBe(13);
  });

  it('opens the demo accounts, the spectator with predictions', async () => {
    for (const [email, password] of [
      [DEMO_ADMIN_EMAIL, 'oracup-admin-demo'],
      [DEMO_USER_EMAIL, 'oracup-spectateur-demo'],
    ]) {
      await request(server())
        .post('/auth/login')
        .send({ email, password })
        .expect(200);
    }
    const spectator = await prisma.user.findUniqueOrThrow({
      where: { email: DEMO_USER_EMAIL },
      include: { predictions: true },
    });
    const statuses = new Set(spectator.predictions.map((p) => p.status));
    expect(statuses.has('pending')).toBe(true);
    expect(statuses.has('correct') || statuses.has('wrong')).toBe(true);
  });

  it('needs the passwords from the environment in production', async () => {
    const accounts = await demoAccounts(prisma, app.get(PasswordService), {
      NODE_ENV: 'production',
      DEMO_USER_PASSWORD: 'short',
    });
    expect(accounts).toEqual([
      { email: DEMO_ADMIN_EMAIL, skipped: 'DEMO_ADMIN_PASSWORD is not set' },
      {
        email: DEMO_USER_EMAIL,
        skipped: 'DEMO_USER_PASSWORD must be at least 8 characters',
      },
    ]);
  });

  it('rebuilds the same derived rows from the raw data', async () => {
    const { id } = await bySlug(slugOf(1));
    const ofTournament = { match: { stage: { tournamentId: id } } };
    const derived = async () => ({
      outcomes: await prisma.matchOutcome.findMany({
        where: ofTournament,
        orderBy: { matchId: 'asc' },
      }),
      slots: await prisma.slotAssignment.findMany({
        where: { matchSlot: ofTournament },
        orderBy: { matchSlotId: 'asc' },
      }),
      standings: await prisma.stageStanding.findMany({
        where: { stage: { tournamentId: id } },
        orderBy: [{ stageId: 'asc' }, { registrationId: 'asc' }],
      }),
      predictions: await prisma.prediction.findMany({
        where: ofTournament,
        orderBy: { id: 'asc' },
        select: { id: true, status: true, points: true },
      }),
    });
    const incremental = await derived();
    const recompute = app.get(BracketRecomputeService);
    await prisma.$transaction((tx) => recompute.rebuild(tx, id));
    expect(await derived()).toEqual(incremental);
  });

  it('starts over on a second run, other tournaments untouched', async () => {
    // A tournament of a real admin, with a result, must survive the reset
    const { cookie } = await signedInAs(app, 'admin');
    const as = (path: string, body: object) =>
      request(server()).post(path).set('Cookie', cookie).send(body);
    const own = await as('/tournaments', {
      name: 'Tournoi du club',
      game: 'Arène Turbo',
    }).expect(201);
    for (const name of ['Club Alpha', 'Club Bravo']) {
      const team = await prisma.team.create({ data: { name } });
      await as(`/tournaments/${own.body.id}/teams`, {
        teamId: team.id,
      }).expect(201);
    }
    const bracket = await as(`/tournaments/${own.body.id}/bracket`, {
      seeding: 'auto',
    }).expect(201);
    await as(`/matches/${bracket.body.rounds[0].matches[0].id}/result`, {
      scores: [2, 1],
      winnerSlot: 1,
    }).expect(201);

    const before = await counts();
    const oldIds = summary.tournaments.map((t) => t.slug);
    const again = await seedDemo(app);
    expect(again.removed).toBe(4);
    expect(again.tournaments.map((t) => t.slug)).toEqual(oldIds);
    expect(await counts()).toEqual(before);

    const kept = await prisma.matchResult.count({
      where: { match: { stage: { tournamentId: own.body.id } } },
    });
    expect(kept).toBe(1);
    // Outside the reset, results stay append-only
    await expect(prisma.matchResult.deleteMany()).rejects.toThrow(
      /append-only/,
    );
    // The whole demo again: longer than the default 5 s on a slow machine
  }, 20_000);
});
