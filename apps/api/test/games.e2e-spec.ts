import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import type { UserRole } from '../src/generated/prisma/enums.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestApp, resetDatabase, signedInAs } from './test-app.js';

type Stat = {
  id: string;
  name: string;
  type: string;
  scope: string;
  options: string[];
  hidden: boolean;
  inUse: boolean;
};
type Game = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  kind: string;
  logoUrl: string | null;
  tournaments: number;
  stats: Stat[];
};
type Match = {
  id: string;
  label: string;
  hasResult: boolean;
  slots: { score: number | null; winner: boolean }[];
};
type Bracket = { rounds: { round: number; matches: Match[] }[] };
type Sheet = {
  bestOf: number;
  game: { id: string; name: string };
  stats: Stat[];
  teams: { slot: number; name: string; players: { handle: string }[] }[];
  result: null | {
    version: number;
    rounds: { scores: number[]; stats: unknown[] }[];
  };
};

describe('Games and round statistics (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let cookies: Record<UserRole, string>;

  const server = () => app.getHttpServer();
  const as = (role: UserRole) => {
    const send =
      (method: 'get' | 'post' | 'patch' | 'put' | 'delete') => (url: string) =>
        request(server())[method](url).set('Cookie', cookies[role]);
    return {
      get: send('get'),
      post: send('post'),
      patch: send('patch'),
      put: send('put'),
      delete: send('delete'),
    };
  };
  const admin = () => as('admin');

  const createGame = async (body: object = {}) =>
    (
      await admin()
        .post('/games')
        .send({ name: 'Valorant', kind: 'esport', ...body })
        .expect(201)
    ).body as Game;

  const addStat = async (gameId: string, body: object) =>
    (await admin().post(`/games/${gameId}/stats`).send(body).expect(201))
      .body as Game;

  // A running 2-team tournament of `game`, with two players a team
  const running = async (game: string) => {
    const t = (
      await admin()
        .post('/tournaments')
        .send({ name: 'Winter Cup', game })
        .expect(201)
    ).body as { id: string };
    const teamIds: string[] = [];
    const players: string[][] = [];
    for (const name of ['Alpha', 'Delta']) {
      const team = await prisma.team.create({ data: { name } });
      const ids: string[] = [];
      for (const n of [1, 2]) {
        const player = await prisma.player.create({
          data: { handle: `${name}-${n}` },
        });
        await prisma.teamMember.create({
          data: { teamId: team.id, playerId: player.id, joinedOn: new Date() },
        });
        ids.push(player.id);
      }
      await admin()
        .post(`/tournaments/${t.id}/teams`)
        .send({ teamId: team.id })
        .expect(201);
      teamIds.push(team.id);
      players.push(ids);
    }
    await admin()
      .put(`/tournaments/${t.id}/seeding`)
      .send({ teamIds })
      .expect(200);
    const bracket = (
      await admin()
        .post(`/tournaments/${t.id}/bracket`)
        .send({ seeding: 'manual' })
        .expect(201)
    ).body as Bracket;
    return { id: t.id, match: bracket.rounds[0].matches[0], players };
  };

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    cookies = {
      admin: (await signedInAs(app, 'admin')).cookie,
      player: (await signedInAs(app, 'player')).cookie,
      user: (await signedInAs(app, 'user')).cookie,
    };
  });

  afterAll(async () => {
    await app.close();
  });

  describe('permissions', () => {
    it('keeps games to admins', async () => {
      await request(server()).get('/games').expect(401);
      await as('user').get('/games').expect(403);
      await as('player').post('/games').send({}).expect(403);
      await admin().get('/games').expect(200);
    });
  });

  describe('games', () => {
    it('creates, lists, edits and deletes a game', async () => {
      const game = await createGame({
        description: 'Tactical shooter, 5 against 5',
        logoUrl: 'https://example.test/valorant.png',
      });
      expect(game).toMatchObject({
        slug: 'valorant',
        name: 'Valorant',
        kind: 'esport',
        description: 'Tactical shooter, 5 against 5',
        logoUrl: 'https://example.test/valorant.png',
        tournaments: 0,
        stats: [],
      });

      const list = (await admin().get('/games').expect(200)).body as object[];
      expect(list).toEqual([
        expect.objectContaining({ name: 'Valorant', stats: 0 }),
      ]);

      const edited = (
        await admin()
          .patch(`/games/${game.id}`)
          .send({ name: 'Valorant PC', description: null, kind: 'other' })
          .expect(200)
      ).body as Game;
      expect(edited).toMatchObject({
        slug: 'valorant-pc',
        description: null,
        kind: 'other',
      });

      await admin().delete(`/games/${game.id}`).expect(204);
      await admin().get(`/games/${game.id}`).expect(404);
    });

    it('explains each wrong field', async () => {
      const res = await admin()
        .post('/games')
        .send({ name: 'V', kind: 'video', logoUrl: 'valorant.png' })
        .expect(400);
      expect(res.body.errors).toEqual({
        name: ['name must be between 2 and 60 characters'],
        kind: ['kind must be one of esport, board_game, sport, other'],
        logoUrl: ['logoUrl must be a web address starting with https://'],
      });
    });

    it('refuses a second game with the same name', async () => {
      await createGame();
      const res = await admin()
        .post('/games')
        .send({ name: 'VALORANT', kind: 'esport' })
        .expect(400);
      expect(res.body.errors).toEqual({
        name: ['name is already used by another game'],
      });
    });

    it('is the game a tournament names, and cannot be deleted then', async () => {
      const game = await createGame();
      await admin()
        .post('/tournaments')
        .send({ name: 'Winter Cup', game: 'valorant' })
        .expect(201);
      expect(await prisma.game.count()).toBe(1);
      const res = await admin().delete(`/games/${game.id}`).expect(409);
      expect(res.body.message).toBe(
        'This game has 1 tournament(s): a game with tournaments cannot be deleted',
      );
    });
  });

  describe('statistics', () => {
    it('adds statistics in order, with options for a choice only', async () => {
      const game = await createGame();
      await addStat(game.id, {
        name: 'Map',
        type: 'choice',
        scope: 'round',
        options: [' Ascent ', 'Bind', ''],
      });
      const after = await addStat(game.id, {
        name: 'Kills',
        type: 'number',
        scope: 'player',
        options: ['ignored'],
      });
      expect(after.stats).toEqual([
        expect.objectContaining({
          name: 'Map',
          options: ['Ascent', 'Bind'],
          inUse: false,
          hidden: false,
        }),
        expect.objectContaining({ name: 'Kills', options: [] }),
      ]);
    });

    it('explains a choice without values and a name taken', async () => {
      const game = await createGame();
      let res = await admin()
        .post(`/games/${game.id}/stats`)
        .send({ name: 'Map', type: 'choice', scope: 'round' })
        .expect(400);
      expect(res.body.errors).toEqual({
        options: ['options must list at least one value for a choice'],
      });
      await addStat(game.id, {
        name: 'Kills',
        type: 'number',
        scope: 'player',
      });
      res = await admin()
        .post(`/games/${game.id}/stats`)
        .send({ name: 'kills', type: 'number', scope: 'team', bad: 1 })
        .expect(400);
      expect(res.body.message).toEqual(['property bad should not exist']);
      res = await admin()
        .post(`/games/${game.id}/stats`)
        .send({ name: 'kills', type: 'number', scope: 'team' })
        .expect(400);
      expect(res.body.errors).toEqual({
        name: ['name is already used by another statistic of this game'],
      });
    });

    it('deletes an unused statistic', async () => {
      const game = await createGame();
      const { stats } = await addStat(game.id, {
        name: 'Kills',
        type: 'number',
        scope: 'player',
      });
      const after = (
        await admin()
          .delete(`/games/${game.id}/stats/${stats[0].id}`)
          .expect(200)
      ).body as Game;
      expect(after.stats).toEqual([]);
    });
  });

  describe('results with rounds and statistics', () => {
    // Valorant with a map per round, rounds won per team, kills per
    // player and an MVP
    const valorant = async () => {
      const game = await createGame();
      await addStat(game.id, {
        name: 'Map',
        type: 'choice',
        scope: 'round',
        options: ['Ascent', 'Bind', 'Haven'],
      });
      await addStat(game.id, { name: 'Rounds', type: 'number', scope: 'team' });
      await addStat(game.id, {
        name: 'Kills',
        type: 'number',
        scope: 'player',
      });
      const { stats } = await addStat(game.id, {
        name: 'MVP',
        type: 'player',
        scope: 'round',
      });
      const [map, rounds, kills, mvp] = stats.map((s) => s.id);
      return { game, map, rounds, kills, mvp };
    };

    it('gives the result form the statistics and the players', async () => {
      const { map } = await valorant();
      const { match } = await running('Valorant');
      const sheet = (
        await admin().get(`/matches/${match.id}/result`).expect(200)
      ).body as Sheet;
      expect(sheet.bestOf).toBe(1);
      expect(sheet.game.name).toBe('Valorant');
      expect(sheet.stats.map((s) => s.name)).toEqual([
        'Map',
        'Rounds',
        'Kills',
        'MVP',
      ]);
      expect(sheet.stats[0].id).toBe(map);
      expect(
        sheet.teams.map((t) => [t.name, t.players.map((p) => p.handle)]),
      ).toEqual([
        ['Alpha', ['Alpha-1', 'Alpha-2']],
        ['Delta', ['Delta-1', 'Delta-2']],
      ]);
      expect(sheet.result).toBeNull();
      await as('user').get(`/matches/${match.id}/result`).expect(403);
    });

    it('saves a best of 3 round by round, with its statistics', async () => {
      const s = await valorant();
      const { id, match, players } = await running('Valorant');
      await admin()
        .put(`/tournaments/${id}/bracket/best-of`)
        .send({ bracket: 'winners', round: 1, bestOf: 3 })
        .expect(200);

      const body = {
        scores: [2, 1],
        winnerSlot: 1,
        rounds: [
          {
            scores: [13, 9],
            stats: [
              { statId: s.map, value: 'Ascent' },
              { statId: s.rounds, slot: 1, value: 13 },
              { statId: s.rounds, slot: 2, value: 9 },
              { statId: s.kills, playerId: players[0][0], value: 21 },
              { statId: s.mvp, value: players[0][0] },
            ],
          },
          { scores: [7, 13], stats: [{ statId: s.map, value: 'Bind' }] },
          { scores: [13, 11] },
        ],
      };
      const bracket = (
        await admin().post(`/matches/${match.id}/result`).send(body).expect(201)
      ).body as Bracket;
      const played = bracket.rounds[0].matches[0];
      expect(played.slots.map((slot) => [slot.score, slot.winner])).toEqual([
        [2, true],
        [1, false],
      ]);

      const sheet = (
        await admin().get(`/matches/${match.id}/result`).expect(200)
      ).body as Sheet;
      expect(sheet.result).toEqual({
        version: 1,
        winnerSlot: 1,
        rounds: [
          { scores: [13, 9], stats: body.rounds[0].stats },
          { scores: [7, 13], stats: body.rounds[1].stats },
          { scores: [13, 11], stats: [] },
        ],
      });

      // The audit keeps the rounds too
      const entry = await prisma.scoreAuditLog.findFirstOrThrow({
        where: { matchId: match.id },
      });
      expect(entry.newValue).toMatchObject({
        scores: [2, 1],
        rounds: [
          [13, 9],
          [7, 13],
          [13, 11],
        ],
        stats: 6,
      });
    });

    it('explains rounds that disagree with the score, on their field', async () => {
      const s = await valorant();
      const { match, players } = await running('Valorant');
      let res = await admin()
        .post(`/matches/${match.id}/result`)
        .send({ scores: [13, 9], winnerSlot: 1, rounds: [{ scores: [9, 13] }] })
        .expect(400);
      expect(res.body.errors).toEqual({
        scores: ['scores must match the rounds: 9-13'],
      });

      res = await admin()
        .post(`/matches/${match.id}/result`)
        .send({
          scores: [13, 9],
          winnerSlot: 1,
          rounds: [
            {
              scores: [13, 9],
              stats: [{ statId: s.kills, playerId: players[1][0], value: 'a' }],
            },
          ],
        })
        .expect(400);
      expect(res.body.errors).toEqual({
        [`rounds.0.stats.${s.kills}.${players[1][0]}`]: [
          'Kills must be a whole number',
        ],
      });
      expect(await prisma.matchResult.count()).toBe(0);
    });

    it('keeps a statistic in use: hidden, never deleted, type fixed', async () => {
      const s = await valorant();
      const { match } = await running('Valorant');
      await admin()
        .post(`/matches/${match.id}/result`)
        .send({
          scores: [13, 9],
          winnerSlot: 1,
          rounds: [
            { scores: [13, 9], stats: [{ statId: s.map, value: 'Haven' }] },
          ],
        })
        .expect(201);

      const game = (await admin().get(`/games/${s.game.id}`).expect(200))
        .body as Game;
      expect(game.stats.find((x) => x.id === s.map)?.inUse).toBe(true);

      let res = await admin()
        .delete(`/games/${s.game.id}/stats/${s.map}`)
        .expect(409);
      expect(res.body.message).toBe(
        'Map is used by match results: hide it instead of deleting it',
      );
      res = await admin()
        .patch(`/games/${s.game.id}/stats/${s.map}`)
        .send({ type: 'number' })
        .expect(400);
      expect(res.body.errors).toEqual({
        type: ['type cannot change: results already use this statistic'],
      });

      const hidden = (
        await admin()
          .patch(`/games/${s.game.id}/stats/${s.map}`)
          .send({ hidden: true })
          .expect(200)
      ).body as Game;
      expect(hidden.stats.find((x) => x.id === s.map)?.hidden).toBe(true);

      // The match that used it still shows it, to correct it; a new
      // result elsewhere could not use it
      const sheet = (
        await admin().get(`/matches/${match.id}/result`).expect(200)
      ).body as Sheet;
      expect(sheet.stats.map((x) => x.name)).toContain('Map');
      await admin()
        .post(`/matches/${match.id}/result`)
        .send({
          scores: [13, 10],
          winnerSlot: 1,
          reason: 'Score typed wrong',
          rounds: [
            { scores: [13, 10], stats: [{ statId: s.map, value: 'Haven' }] },
          ],
        })
        .expect(201);

      // Raw values are append-only, like the rounds
      await expect(prisma.roundStat.deleteMany()).rejects.toThrow(
        /append-only/,
      );
    });

    it('still takes a plain score, as before', async () => {
      await valorant();
      const { match } = await running('Valorant');
      await admin()
        .post(`/matches/${match.id}/result`)
        .send({ scores: [13, 9], winnerSlot: 1 })
        .expect(201);
      const sheet = (
        await admin().get(`/matches/${match.id}/result`).expect(200)
      ).body as Sheet;
      expect(sheet.result?.rounds).toEqual([{ scores: [13, 9], stats: [] }]);
    });
  });
});
