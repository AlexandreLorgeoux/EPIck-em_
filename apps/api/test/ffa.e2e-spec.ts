import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { BracketRecomputeService } from '../src/tournaments/bracket-recompute.service.js';
import { createTestApp, resetDatabase, signedInAs } from './test-app.js';

type Team = { id: string; name: string } | null;
type Lobby = {
  id: string;
  label: string;
  state: string;
  group: unknown;
  slots: {
    team: Team;
    placement: number | null;
    points: number | null;
    winner: boolean;
  }[];
};
type Bracket = {
  stage: {
    format: string;
    ffa: {
      rounds: number;
      lobbySize: number;
      points: number[];
      cuts: { afterRound: number; keep: number }[];
    } | null;
  };
  rounds: { round: number; matches: Lobby[] }[];
  groups: {
    standings: {
      rank: number;
      team: Team;
      played: number;
      wins: number;
      points: number;
      bestPlacement: number | null;
      tiebreak: string | null;
    }[];
    rests: { round: number; team: Team }[];
  }[];
};

// Ticket #78: lobbies ranked by placement, points summed over the rounds
describe('FFA (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let admin: string;

  const server = () => app.getHttpServer();
  const as = (cookie: string) => ({
    get: (url: string) => request(server()).get(url).set('Cookie', cookie),
    post: (url: string) => request(server()).post(url).set('Cookie', cookie),
  });

  // `teams` teams seeded in order, "Seed 1" the best, in an FFA stage
  const generate = async (teams: number, options: object = {}) => {
    const t = (
      await as(admin)
        .post('/tournaments')
        .send({ name: 'Mêlée', game: 'Rocket League' })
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
    const bracket = (
      await as(admin)
        .post(`/tournaments/${t.id}/bracket`)
        .send({ seeding: 'manual', format: 'ffa', ...options })
        .expect(201)
    ).body as Bracket;
    return { id: t.id, teamIds, bracket };
  };

  const lobbies = (bracket: Bracket, round: number) =>
    bracket.rounds.find((r) => r.round === round)!.matches;
  const teamsOf = (lobby: Lobby) => lobby.slots.map((s) => s.team?.name);
  const seedOf = (name: string | undefined) => Number(name?.split(' ')[1]);
  const table = (bracket: Bracket) =>
    bracket.groups[0].standings.map((s) => [s.team?.name, s.points]);

  // `order` lists the teams of the lobby from 1st to last
  const place = async (lobby: Lobby, order: string[], reason?: string) =>
    (
      await as(admin)
        .post(`/matches/${lobby.id}/placements`)
        .send({
          placements: teamsOf(lobby).map((name) => order.indexOf(name!) + 1),
          reason,
        })
        .expect(201)
    ).body as Bracket;

  // Every lobby of a round finishes in seed order
  const playRound = async (bracket: Bracket, round: number) => {
    let after = bracket;
    for (const lobby of lobbies(bracket, round)) {
      const names = teamsOf(lobby) as string[];
      after = await place(
        lobby,
        [...names].sort((a, b) => seedOf(a) - seedOf(b)),
      );
    }
    return after;
  };

  const nextRound = async (id: string) =>
    (await as(admin).post(`/tournaments/${id}/bracket/rounds`).expect(201))
      .body as Bracket;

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
    it('deals round 1 into balanced lobbies by snake', async () => {
      const { bracket } = await generate(6, { lobbySize: 4, rounds: 2 });
      expect(bracket.stage).toEqual(
        expect.objectContaining({
          format: 'ffa',
          ffa: {
            rounds: 2,
            lobbySize: 4,
            points: [10, 7, 5, 4, 3, 2, 1],
            cuts: [],
          },
        }),
      );
      const round1 = lobbies(bracket, 1);
      expect(round1.map((l) => [l.label, teamsOf(l)])).toEqual([
        ['Lobby 1', ['Seed 1', 'Seed 4', 'Seed 5']],
        ['Lobby 2', ['Seed 2', 'Seed 3', 'Seed 6']],
      ]);
      expect(round1[0].group).toBeNull();
      // Everybody on 0, by seed
      expect(table(bracket).map(([name]) => name)).toEqual([
        'Seed 1',
        'Seed 2',
        'Seed 3',
        'Seed 4',
        'Seed 5',
        'Seed 6',
      ]);
    });

    it('refuses settings that cannot be played', async () => {
      const refuse = async (options: object) => {
        const t = (
          await as(admin)
            .post('/tournaments')
            .send({ name: 'Mêlée', game: 'Rocket League' })
            .expect(201)
        ).body as { id: string };
        for (let i = 1; i <= 4; i++) {
          const team = await prisma.team.create({ data: { name: `T${i}` } });
          await as(admin)
            .post(`/tournaments/${t.id}/teams`)
            .send({ teamId: team.id })
            .expect(201);
        }
        return (
          await as(admin)
            .post(`/tournaments/${t.id}/bracket`)
            .send({ seeding: 'auto', format: 'ffa', ...options })
            .expect(400)
        ).body.errors as Record<string, string[]>;
      };
      expect(await refuse({ lobbySize: 17 })).toEqual({
        lobbySize: ['lobbySize must be 16 or less'],
      });
      expect(await refuse({ placementPoints: [5, 8] })).toEqual({
        placementPoints: [
          'placementPoints must never grow: a place is worth at least as many points as the next one',
        ],
      });
      expect(
        await refuse({ rounds: 2, cuts: [{ afterRound: 1, keep: 4 }] }),
      ).toEqual({
        cuts: [
          'The cut after round 1 must keep fewer than the 4 teams playing it',
        ],
      });
      expect(
        await refuse({ rounds: 2, cuts: [{ afterRound: 2, keep: 2 }] }),
      ).toEqual({
        cuts: [
          'Each cut comes after a different round, before the last one (round 2)',
        ],
      });
      expect(await refuse({ rounds: 21 })).toEqual({
        rounds: ['An FFA stage plays 20 rounds at most'],
      });
    });
  });

  describe('placements', () => {
    it('scores each place and ranks by points', async () => {
      const { bracket } = await generate(4, { rounds: 2 });
      const [lobby] = lobbies(bracket, 1);
      const after = await place(lobby, [
        'Seed 3',
        'Seed 1',
        'Seed 4',
        'Seed 2',
      ]);
      const [played] = lobbies(after, 1);
      expect(played.state).toBe('decided');
      expect(
        played.slots.map((s) => [
          s.team?.name,
          s.placement,
          s.points,
          s.winner,
        ]),
      ).toEqual([
        ['Seed 1', 2, 7, false],
        ['Seed 2', 4, 4, false],
        ['Seed 3', 1, 10, true],
        ['Seed 4', 3, 5, false],
      ]);
      expect(after.groups[0].standings[0]).toMatchObject({
        rank: 1,
        team: { name: 'Seed 3' },
        played: 1,
        wins: 1,
        points: 10,
        bestPlacement: 1,
      });
    });

    it('says next to each team what is wrong', async () => {
      const { bracket } = await generate(3, { rounds: 1 });
      const [lobby] = lobbies(bracket, 1);
      const wrong = await as(admin)
        .post(`/matches/${lobby.id}/placements`)
        .send({ placements: [1, 1, 5] })
        .expect(400);
      expect(wrong.body.errors).toEqual({
        'placements.1': [
          'placement 1 is already given to slot 1: each place goes to one team',
        ],
        'placements.2': [
          'placement must be between 1 and 3, the number of teams in the lobby',
        ],
      });
      const short = await as(admin)
        .post(`/matches/${lobby.id}/placements`)
        .send({ placements: [1, 2] })
        .expect(400);
      expect(short.body.errors).toEqual({
        placements: ['Lobby 1 has 3 teams: give the place of each one'],
      });
      // A lobby takes placements, not a score
      const duel = await as(admin)
        .post(`/matches/${lobby.id}/result`)
        .send({ scores: [1, 0], winnerSlot: 1 })
        .expect(409);
      expect(duel.body.message).toBe(
        'This match is an FFA lobby: enter its placements with POST /matches/:id/placements',
      );
      // A correction needs a reason
      await place(lobby, ['Seed 1', 'Seed 2', 'Seed 3']);
      const again = await as(admin)
        .post(`/matches/${lobby.id}/placements`)
        .send({ placements: [3, 2, 1] })
        .expect(400);
      expect(Object.keys(again.body.errors)).toEqual(['reason']);
    });

    it('moves the standings with a correction, as a full rebuild does', async () => {
      const { id, bracket } = await generate(4, { rounds: 1 });
      const [lobby] = lobbies(bracket, 1);
      await place(lobby, ['Seed 1', 'Seed 2', 'Seed 3', 'Seed 4']);
      const after = await place(
        lobby,
        ['Seed 4', 'Seed 2', 'Seed 3', 'Seed 1'],
        'Classement inversé',
      );
      expect(table(after)).toEqual([
        ['Seed 4', 10],
        ['Seed 2', 7],
        ['Seed 3', 5],
        ['Seed 1', 4],
      ]);
      const derived = () =>
        Promise.all([
          prisma.matchOutcome.findMany({ orderBy: { matchId: 'asc' } }),
          prisma.stageStanding.findMany({
            orderBy: { registrationId: 'asc' },
          }),
        ]);
      const incremental = await derived();
      await prisma.$transaction((tx) =>
        app.get(BracketRecomputeService).rebuild(tx, id),
      );
      expect(await derived()).toEqual(incremental);
    });

    it('resolves a prediction on the winner of a lobby', async () => {
      const { teamIds, bracket } = await generate(3, { rounds: 1 });
      const [lobby] = lobbies(bracket, 1);
      const { cookie } = await signedInAs(app, 'user');
      const score = await as(cookie)
        .post('/predictions')
        .send({ matchId: lobby.id, teamId: teamIds[1], score: [2, 1] })
        .expect(400);
      expect(score.body.errors).toEqual({
        score: [
          'Lobby 1 is ranked by placement: predict its winner only, without a score',
        ],
      });
      await as(cookie)
        .post('/predictions')
        .send({ matchId: lobby.id, teamId: teamIds[1] })
        .expect(201);
      await place(lobby, ['Seed 2', 'Seed 1', 'Seed 3']);
      expect(
        await prisma.prediction.findFirstOrThrow({
          select: { status: true, points: true },
        }),
      ).toEqual({ status: 'correct', points: 3 });
    });
  });

  describe('rounds', () => {
    it('makes the next round from the standings, once the round is played', async () => {
      const { id, bracket } = await generate(6, { lobbySize: 4, rounds: 2 });
      const early = await as(admin)
        .post(`/tournaments/${id}/bracket/rounds`)
        .expect(409);
      expect(early.body.message).toBe(
        'Round 1 is not finished: 2 lobbies left to play',
      );
      const played = await playRound(bracket, 1);
      // Seed order in each lobby: the 1sts of both lobbies lead
      expect(table(played)).toEqual([
        ['Seed 1', 10],
        ['Seed 2', 10],
        ['Seed 3', 7],
        ['Seed 4', 7],
        ['Seed 5', 5],
        ['Seed 6', 5],
      ]);
      const next = await nextRound(id);
      expect(lobbies(next, 2).map((l) => [l.label, teamsOf(l)])).toEqual([
        ['Lobby 3', ['Seed 1', 'Seed 4', 'Seed 5']],
        ['Lobby 4', ['Seed 2', 'Seed 3', 'Seed 6']],
      ]);
      await playRound(next, 2);
      const done = await as(admin)
        .post(`/tournaments/${id}/bracket/rounds`)
        .expect(409);
      expect(done.body.message).toBe(
        'All 2 rounds are made: the FFA stage has no next round',
      );
      const tournament = await as(admin).get(`/tournaments/${id}`).expect(200);
      expect(tournament.body.status).toBe('finished');
    });

    it('keeps only the best after a cut, and ranks the others after them', async () => {
      const { id, bracket } = await generate(6, {
        rounds: 2,
        cuts: [{ afterRound: 1, keep: 3 }],
      });
      await playRound(bracket, 1);
      const status = async () =>
        (await as(admin).get(`/tournaments/${id}`).expect(200)).body.status;
      // Round 2 is still to be made: the stage counts its lobby
      expect(await status()).toBe('running');
      const next = await nextRound(id);
      const [final] = lobbies(next, 2);
      expect(teamsOf(final)).toEqual(['Seed 1', 'Seed 2', 'Seed 3']);
      // The cut teams sit out round 2
      expect(
        next.groups[0].rests
          .filter((r) => r.round === 2)
          .map((r) => r.team?.name),
      ).toEqual(['Seed 4', 'Seed 5', 'Seed 6']);

      // Seed 1 and Seed 3 end level: both won a lobby once, so the seed
      // decides. The cut teams rank after everybody who played round 2.
      const after = await place(final, ['Seed 3', 'Seed 2', 'Seed 1']);
      expect(table(after)).toEqual([
        ['Seed 1', 15],
        ['Seed 3', 15],
        ['Seed 2', 14],
        ['Seed 4', 4],
        ['Seed 5', 3],
        ['Seed 6', 2],
      ]);
      expect(await status()).toBe('finished');
    });
  });
});
