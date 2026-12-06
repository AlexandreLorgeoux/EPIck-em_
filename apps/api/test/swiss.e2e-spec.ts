import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { BracketRecomputeService } from '../src/tournaments/bracket-recompute.service.js';
import { createTestApp, resetDatabase, signedInAs } from './test-app.js';

type Team = { id: string; name: string } | null;
type Match = {
  id: string;
  label: string;
  state: string;
  bestOf: number;
  slots: { team: Team }[];
};
type Standing = {
  rank: number;
  team: Team;
  played: number;
  wins: number;
  losses: number;
  points: number;
  buchholz: number | null;
  tiebreak: string | null;
};
type Bracket = {
  stage: { format: string; points: object | null; swissRounds: number | null };
  rounds: { bracket: string; round: number; matches: Match[] }[];
  groups: {
    standings: Standing[];
    rests: { round: number; team: Team }[];
  }[];
};

// Ticket #77: Swiss stages, paired round by round
describe('Swiss system (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let admin: string;

  const server = () => app.getHttpServer();
  const as = (cookie: string) => ({
    get: (url: string) => request(server()).get(url).set('Cookie', cookie),
    post: (url: string) => request(server()).post(url).set('Cookie', cookie),
  });

  // A draft with `teams` teams seeded in order, "Seed 1" the best
  const draft = async (teams: number) => {
    const t = (
      await as(admin)
        .post('/tournaments')
        .send({ name: 'Open suisse', game: 'Rocket League' })
        .expect(201)
    ).body as { id: string };
    const teamIds: string[] = [];
    for (let i = 1; i <= teams; i++) {
      const team = await prisma.team.create({ data: { name: `Seed ${i}` } });
      await as(admin)
        .post(`/tournaments/${t.id}/teams`)
        .send({ teamId: team.id })
        .expect(201);
      teamIds.push(team.id);
    }
    await request(server())
      .put(`/tournaments/${t.id}/seeding`)
      .set('Cookie', admin)
      .send({ teamIds })
      .expect(200);
    return { id: t.id, teamIds };
  };

  const generate = async (teams: number, options: object = {}) => {
    const t = await draft(teams);
    const bracket = (
      await as(admin)
        .post(`/tournaments/${t.id}/bracket`)
        .send({ seeding: 'manual', format: 'swiss', ...options })
        .expect(201)
    ).body as Bracket;
    return { ...t, bracket };
  };

  const seedOf = (team: Team) => Number(team!.name.replace('Seed ', ''));
  const pairs = (bracket: Bracket, round: number) =>
    bracket.rounds
      .find((r) => r.round === round)!
      .matches.map((m) => m.slots.map((s) => s.team?.name));
  const table = (bracket: Bracket) =>
    bracket.groups[0].standings.map((s) => [
      s.team?.name,
      s.points,
      s.buchholz,
    ]);

  // Plays every open match of the last round: the better seed wins 2-1
  const playRound = async (bracket: Bracket) => {
    let after = bracket;
    for (const match of bracket.rounds.at(-1)!.matches) {
      const [a, b] = match.slots.map((s) => seedOf(s.team));
      after = (
        await as(admin)
          .post(`/matches/${match.id}/result`)
          .send({ scores: a < b ? [2, 1] : [1, 2], winnerSlot: a < b ? 1 : 2 })
          .expect(201)
      ).body as Bracket;
    }
    return after;
  };
  const nextRound = async (id: string, status = 201) =>
    as(admin).post(`/tournaments/${id}/bracket/rounds`).expect(status);

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    admin = (await signedInAs(app, 'admin')).cookie;
  });

  afterAll(async () => {
    await app.close();
  });

  describe('generation', () => {
    it('plans round 1 only, top half against bottom half', async () => {
      const { bracket } = await generate(8);
      expect(bracket.stage).toEqual(
        expect.objectContaining({
          format: 'swiss',
          points: null,
          // ⌈log2(8)⌉ rounds by default
          swissRounds: 3,
        }),
      );
      expect(bracket.rounds).toHaveLength(1);
      expect(pairs(bracket, 1)).toEqual([
        ['Seed 1', 'Seed 5'],
        ['Seed 2', 'Seed 6'],
        ['Seed 3', 'Seed 7'],
        ['Seed 4', 'Seed 8'],
      ]);
      expect(bracket.groups).toHaveLength(1);
      expect(bracket.groups[0].standings).toHaveLength(8);
    });

    it('takes a number of rounds, n - 1 at most', async () => {
      const { bracket } = await generate(4, { rounds: 3 });
      expect(bracket.stage.swissRounds).toBe(3);

      const t = await draft(4);
      const response = await as(admin)
        .post(`/tournaments/${t.id}/bracket`)
        .send({ seeding: 'manual', format: 'swiss', rounds: 4 })
        .expect(400);
      expect(response.body.errors).toEqual({
        rounds: ['4 teams play 3 rounds at most without meeting twice'],
      });
    });

    it('gives the bye to the lowest seed, as a win', async () => {
      const { bracket } = await generate(5);
      expect(pairs(bracket, 1)).toEqual([
        ['Seed 1', 'Seed 3'],
        ['Seed 2', 'Seed 4'],
      ]);
      expect(bracket.groups[0].rests).toEqual([
        { round: 1, team: expect.objectContaining({ name: 'Seed 5' }) },
      ]);
      const seed5 = bracket.groups[0].standings.find(
        (s) => s.team?.name === 'Seed 5',
      )!;
      expect([seed5.rank, seed5.played, seed5.wins, seed5.points]).toEqual([
        1, 1, 1, 1,
      ]);
    });
  });

  describe('next round', () => {
    it('waits for the round to be played, then pairs by points', async () => {
      const { id, bracket } = await generate(8);
      const refused = await nextRound(id, 409);
      expect(refused.body.message).toBe(
        'Round 1 is not finished: 4 matches left to play',
      );

      await playRound(bracket);
      const second = (await nextRound(id)).body as Bracket;
      expect(pairs(second, 2)).toEqual([
        ['Seed 1', 'Seed 3'],
        ['Seed 2', 'Seed 4'],
        ['Seed 5', 'Seed 7'],
        ['Seed 6', 'Seed 8'],
      ]);
      expect(second.rounds[1].matches.map((m) => m.label)).toEqual([
        'Match 5',
        'Match 6',
        'Match 7',
        'Match 8',
      ]);
      expect(
        await prisma.scoreAuditLog.findFirst({
          where: { action: 'round_generated' },
          select: { newValue: true },
        }),
      ).toEqual({ newValue: { round: 2, matches: 4, bye: null } });
    });

    it('plays every round with no rematch, then finishes', async () => {
      const { id, bracket } = await generate(8);
      let after = await playRound(bracket);
      for (let round = 2; round <= 3; round++) {
        const status = await as(admin).get(`/tournaments/${id}`).expect(200);
        expect(status.body.status).toBe('running');
        after = await playRound((await nextRound(id)).body as Bracket);
      }
      const met = after.rounds.flatMap((r) =>
        r.matches.map((m) =>
          m.slots
            .map((s) => seedOf(s.team))
            .sort((a, b) => a - b)
            .join('-'),
        ),
      );
      expect(new Set(met).size).toBe(12);
      // Seed 1 won everything; Seeds 2, 3 and 4 have 2 wins, ranked by
      // the points of the opponents they met
      expect(table(after).slice(0, 4)).toEqual([
        ['Seed 1', 3, 5],
        ['Seed 2', 2, 6],
        ['Seed 3', 2, 5],
        ['Seed 4', 2, 3],
      ]);
      const done = await nextRound(id, 409);
      expect(done.body.message).toBe(
        'All 3 rounds are paired: the Swiss stage has no next round',
      );
      const status = await as(admin).get(`/tournaments/${id}`).expect(200);
      expect(status.body.status).toBe('finished');
    });

    it('never gives a second bye', async () => {
      const { id, bracket } = await generate(5, { rounds: 4 });
      let after = bracket;
      for (let round = 1; round <= 4; round++) {
        after = await playRound(after);
        if (round < 4) after = (await nextRound(id)).body as Bracket;
      }
      const byes = after.groups[0].rests.map((r) => r.team?.name);
      expect(byes).toHaveLength(4);
      expect(new Set(byes).size).toBe(4);
    });

    it('keeps the best-of of the round before', async () => {
      const { id, bracket } = await generate(4, { bestOf: 3 });
      await playRound(bracket);
      const second = (await nextRound(id)).body as Bracket;
      expect(second.rounds[1].matches.map((m) => m.bestOf)).toEqual([3, 3]);
    });

    it('is for admins, and Swiss stages only', async () => {
      const { id } = await generate(4);
      const { cookie } = await signedInAs(app, 'user');
      await as(cookie).post(`/tournaments/${id}/bracket/rounds`).expect(403);

      // Single elimination
      const t = await draft(2);
      await as(admin)
        .post(`/tournaments/${t.id}/bracket`)
        .send({ seeding: 'auto' })
        .expect(201);
      await nextRound(t.id, 404);
    });
  });

  describe('results and standings', () => {
    it('refuses a draw', async () => {
      const { bracket } = await generate(2);
      const [match] = bracket.rounds[0].matches;
      await as(admin)
        .post(`/matches/${match.id}/result`)
        .send({ scores: [1, 1], winnerSlot: null })
        .expect(400);
    });

    it('updates the standings after each result, as a full rebuild does', async () => {
      const { id, bracket } = await generate(4);
      let after = await playRound(bracket);
      expect(table(after)).toEqual([
        ['Seed 1', 1, 0],
        ['Seed 2', 1, 0],
        ['Seed 3', 0, 1],
        ['Seed 4', 0, 1],
      ]);
      after = (await nextRound(id)).body as Bracket;
      // Seed 3 beats Seed 4 and joins Seeds 1 and 2 on 1 point. Seed 1 is
      // level with it on Buchholz too, and beat it; Seed 2 has met weaker
      // opponents
      const [, low] = after.rounds[1].matches;
      after = (
        await as(admin)
          .post(`/matches/${low.id}/result`)
          .send({ scores: [2, 0], winnerSlot: 1 })
          .expect(201)
      ).body as Bracket;
      expect(
        after.groups[0].standings.map((s) => [s.team?.name, s.tiebreak]),
      ).toEqual([
        ['Seed 1', 'head_to_head'],
        ['Seed 3', 'buchholz'],
        ['Seed 2', null],
        ['Seed 4', null],
      ]);

      const standings = () =>
        prisma.stageStanding.findMany({ orderBy: { registrationId: 'asc' } });
      const incremental = await standings();
      await prisma.$transaction((tx) =>
        app.get(BracketRecomputeService).rebuild(tx, id),
      );
      expect(await standings()).toEqual(incremental);
    });
  });
});
