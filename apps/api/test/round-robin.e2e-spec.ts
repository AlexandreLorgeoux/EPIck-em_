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
  group: { id: string; name: string } | null;
  winnerTo: unknown;
  slots: { team: Team }[];
};
type Standing = {
  rank: number;
  team: Team;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  roundsWon: number;
  roundsLost: number;
  points: number;
  tiebreak: string | null;
};
type Group = {
  id: string;
  name: string;
  standings: Standing[];
  rests: { round: number; team: Team }[];
};
type Bracket = {
  stage: { format: string; points: object | null };
  rounds: { bracket: string; round: number; matches: Match[] }[];
  groups: Group[];
};

// Ticket #76: round robin groups, with draws and live standings
describe('Round robin (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let admin: string;

  const server = () => app.getHttpServer();
  const as = (cookie: string) => ({
    get: (url: string) => request(server()).get(url).set('Cookie', cookie),
    post: (url: string) => request(server()).post(url).set('Cookie', cookie),
    put: (url: string) => request(server()).put(url).set('Cookie', cookie),
  });

  // A draft with `teams` teams seeded in order, "Seed 1" the best
  const draft = async (teams: number) => {
    const t = (
      await as(admin)
        .post('/tournaments')
        .send({ name: 'Ligue', game: 'Rocket League' })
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
    await as(admin)
      .put(`/tournaments/${t.id}/seeding`)
      .send({ teamIds })
      .expect(200);
    return { id: t.id, teamIds };
  };

  const generate = async (teams: number, options: object = {}) => {
    const t = await draft(teams);
    const bracket = (
      await as(admin)
        .post(`/tournaments/${t.id}/bracket`)
        .send({ seeding: 'manual', format: 'round_robin', ...options })
        .expect(201)
    ).body as Bracket;
    return { ...t, bracket };
  };

  const allMatches = (bracket: Bracket) =>
    bracket.rounds.flatMap((r) => r.matches);
  const teamsOf = (match: Match) => match.slots.map((s) => s.team?.name);
  // The match between two teams, whatever their slots
  const between = (bracket: Bracket, a: string, b: string) =>
    allMatches(bracket).find((m) => {
      const names = teamsOf(m);
      return names.includes(a) && names.includes(b);
    })!;
  const table = (group: Group) =>
    group.standings.map((s) => [s.team?.name, s.points, s.tiebreak]);

  // Enters a result with the scores of `winner` first; a draw when level
  const play = async (
    bracket: Bracket,
    a: string,
    b: string,
    [scoreA, scoreB]: [number, number],
    reason?: string,
  ) => {
    const match = between(bracket, a, b);
    const aFirst = teamsOf(match)[0] === a;
    const scores = aFirst ? [scoreA, scoreB] : [scoreB, scoreA];
    const winnerSlot =
      scores[0] === scores[1] ? null : scores[0] > scores[1] ? 1 : 2;
    return (
      await as(admin)
        .post(`/matches/${match.id}/result`)
        .send({ scores, winnerSlot, reason })
        .expect(201)
    ).body as Bracket;
  };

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
    it('splits the teams into groups by a snake and plans every match', async () => {
      const { bracket } = await generate(8, { groups: 2 });
      expect(bracket.stage).toMatchObject({
        format: 'round_robin',
        points: { win: 3, draw: 1, loss: 0 },
      });
      expect(bracket.groups.map((g) => g.name)).toEqual(['A', 'B']);
      expect(
        bracket.groups.map((g) => g.standings.map((s) => s.team?.name)),
      ).toEqual([
        ['Seed 1', 'Seed 4', 'Seed 5', 'Seed 8'],
        ['Seed 2', 'Seed 3', 'Seed 6', 'Seed 7'],
      ]);
      // 6 matches per group of 4, over 3 rounds, nothing after them
      expect(allMatches(bracket)).toHaveLength(12);
      expect(bracket.rounds.map((r) => r.round)).toEqual([1, 2, 3]);
      for (const match of allMatches(bracket)) {
        expect(match.group).not.toBeNull();
        expect(match.winnerTo).toBeNull();
        expect(match.state).toBe('pending');
      }
      expect(bracket.groups.every((g) => g.rests.length === 0)).toBe(true);
    });

    it('rests one team per round in an odd group', async () => {
      const { bracket } = await generate(5);
      expect(allMatches(bracket)).toHaveLength(10);
      const [group] = bracket.groups;
      expect(group.rests.map((r) => r.round)).toEqual([1, 2, 3, 4, 5]);
      expect(new Set(group.rests.map((r) => r.team?.name)).size).toBe(5);
    });

    it('takes the groups given by the admin', async () => {
      const t = await draft(4);
      const [s1, s2, s3, s4] = t.teamIds;
      const bracket = (
        await as(admin)
          .post(`/tournaments/${t.id}/bracket`)
          .send({
            seeding: 'manual',
            format: 'round_robin',
            groupDraw: 'manual',
            groupTeams: [
              [s1, s2],
              [s4, s3],
            ],
          })
          .expect(201)
      ).body as Bracket;
      expect(
        bracket.groups.map((g) => g.standings.map((s) => s.team?.name)),
      ).toEqual([
        ['Seed 1', 'Seed 2'],
        ['Seed 4', 'Seed 3'],
      ]);
      const members = await prisma.poolMember.findMany();
      expect(members.every((m) => m.assignedBy === 'manual')).toBe(true);
    });

    it('explains groups that cannot be made', async () => {
      const t = await draft(5);
      const tooMany = await as(admin)
        .post(`/tournaments/${t.id}/bracket`)
        .send({ seeding: 'manual', format: 'round_robin', groups: 3 })
        .expect(400);
      expect(tooMany.body.errors).toEqual({
        groups: [
          'Each group needs at least 2 teams: 5 teams make 2 groups at most',
        ],
      });
      const missing = await as(admin)
        .post(`/tournaments/${t.id}/bracket`)
        .send({
          seeding: 'manual',
          format: 'round_robin',
          groupDraw: 'manual',
          groupTeams: [t.teamIds.slice(0, 2), t.teamIds.slice(2, 4)],
        })
        .expect(400);
      expect(missing.body.errors).toEqual({
        groupTeams: [
          'groupTeams must list every team of the tournament once, in groups of at least 2: this tournament has 5 teams',
        ],
      });
      const points = await as(admin)
        .post(`/tournaments/${t.id}/bracket`)
        .send({
          seeding: 'manual',
          format: 'round_robin',
          points: { win: -1, draw: 1.5, loss: 0 },
        })
        .expect(400);
      expect(points.body.errors).toEqual({
        'points.win': ['win must be 0 or more'],
        'points.draw': ['draw must be a whole number of points'],
      });
      // Nothing was started
      expect(await prisma.stage.count()).toBe(0);
    });
  });

  describe('results and standings', () => {
    it('takes a draw, and still refuses one in an elimination bracket', async () => {
      const { bracket } = await generate(3);
      const after = await play(bracket, 'Seed 1', 'Seed 2', [1, 1]);
      const match = between(after, 'Seed 1', 'Seed 2');
      expect(match.state).toBe('decided');
      expect(table(after.groups[0])).toEqual([
        // Level on everything: the better seed stays ahead
        ['Seed 1', 1, 'seed'],
        ['Seed 2', 1, null],
        ['Seed 3', 0, null],
      ]);
      const draw = await as(admin)
        .post(`/matches/${between(after, 'Seed 1', 'Seed 3').id}/result`)
        .send({ scores: [2, 2], winnerSlot: 1 })
        .expect(400);
      expect(draw.body.errors).toEqual({
        winnerSlot: [
          'winnerSlot must be null for a draw: the scores are level',
        ],
      });

      const elimination = await draft(2);
      const single = (
        await as(admin)
          .post(`/tournaments/${elimination.id}/bracket`)
          .send({ seeding: 'manual' })
          .expect(201)
      ).body as Bracket;
      const refused = await as(admin)
        .post(`/matches/${allMatches(single)[0].id}/result`)
        .send({ scores: [1, 1], winnerSlot: null })
        .expect(400);
      expect(refused.body.errors).toEqual({
        scores: [
          'A match cannot end in a tie: enter the score that decided it',
        ],
      });
    });

    it('ranks by points, then head-to-head, with the points of the stage', async () => {
      const { bracket } = await generate(4, {
        points: { win: 2, draw: 1, loss: 0 },
      });
      let after = bracket;
      after = await play(after, 'Seed 2', 'Seed 1', [1, 0]);
      after = await play(after, 'Seed 1', 'Seed 3', [3, 0]);
      after = await play(after, 'Seed 1', 'Seed 4', [3, 0]);
      after = await play(after, 'Seed 2', 'Seed 3', [1, 0]);
      after = await play(after, 'Seed 4', 'Seed 2', [1, 0]);
      after = await play(after, 'Seed 3', 'Seed 4', [2, 2]);
      const [group] = after.groups;
      // Seed 1 has the better difference, but lost to Seed 2
      expect(table(group)).toEqual([
        ['Seed 2', 4, 'head_to_head'],
        ['Seed 1', 4, null],
        ['Seed 4', 3, null],
        ['Seed 3', 1, null],
      ]);
      expect(group.standings[1]).toMatchObject({
        rank: 2,
        played: 3,
        wins: 2,
        draws: 0,
        losses: 1,
        roundsWon: 6,
        roundsLost: 1,
      });
    });

    it('moves the standings with a correction, as a full rebuild does', async () => {
      const { id, bracket } = await generate(3);
      let after = await play(bracket, 'Seed 1', 'Seed 2', [2, 0]);
      after = await play(after, 'Seed 2', 'Seed 3', [1, 0]);
      expect(table(after.groups[0])[0]).toEqual(['Seed 1', 3, 'head_to_head']);
      // Seed 2 had in fact beaten Seed 1
      after = await play(after, 'Seed 1', 'Seed 2', [0, 2], 'Scores inversés');
      expect(table(after.groups[0])).toEqual([
        ['Seed 2', 6, null],
        // Lost 1-0 instead of 2-0
        ['Seed 3', 0, 'round_difference'],
        ['Seed 1', 0, null],
      ]);

      const standings = () =>
        prisma.stageStanding.findMany({ orderBy: { registrationId: 'asc' } });
      const incremental = await standings();
      await prisma.$transaction((tx) =>
        app.get(BracketRecomputeService).rebuild(tx, id),
      );
      expect(await standings()).toEqual(incremental);
    });

    it('resolves predictions on a draw as wrong, and finishes the tournament', async () => {
      const { id, teamIds, bracket } = await generate(2);
      const [match] = allMatches(bracket);
      const { cookie } = await signedInAs(app, 'user');
      await as(cookie)
        .post('/predictions')
        .send({ matchId: match.id, teamId: teamIds[0] })
        .expect(201);
      await play(bracket, 'Seed 1', 'Seed 2', [0, 0]);
      expect(
        await prisma.prediction.findFirstOrThrow({
          select: { status: true, points: true },
        }),
      ).toEqual({ status: 'wrong', points: 0 });
      const tournament = await as(admin).get(`/tournaments/${id}`).expect(200);
      expect(tournament.body.status).toBe('finished');
    });

    it('keeps the standings for the recalculation only', async () => {
      const { bracket } = await generate(2);
      const [row] = await prisma.stageStanding.findMany();
      expect(row).toBeDefined();
      await expect(
        prisma.stageStanding.update({
          where: {
            stageId_registrationId: {
              stageId: row.stageId,
              registrationId: row.registrationId,
            },
          },
          data: { points: 99 },
        }),
      ).rejects.toThrow();
      expect(bracket.groups[0].standings[0].points).toBe(0);
    });
  });
});
