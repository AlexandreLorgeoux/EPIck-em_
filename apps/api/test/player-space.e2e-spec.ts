import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestApp, resetDatabase, signedInAs } from './test-app.js';

describe('Player space API (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;

  const as = (cookie: string) => ({
    get: (url: string) =>
      request(app.getHttpServer()).get(url).set('Cookie', cookie),
    post: (url: string) =>
      request(app.getHttpServer()).post(url).set('Cookie', cookie),
  });

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
  });

  afterAll(async () => {
    await app.close();
  });

  it.each([['get'], ['post']] as const)(
    '%s /me/player rejects anonymous visitors with 401',
    async (method) => {
      await request(app.getHttpServer())[method]('/me/player').expect(401);
    },
  );

  describe('a spectator', () => {
    it('gets an empty space, not an error', async () => {
      const { cookie } = await signedInAs(app, 'user');
      const res = await as(cookie).get('/me/player').expect(200);
      expect(res.body).toEqual({
        player: null,
        teams: [],
        requests: [],
        invitations: [],
        registrations: [],
      });
    });

    it('becomes a player: profile created, role changed', async () => {
      const { user, cookie } = await signedInAs(app, 'user');
      const res = await as(cookie)
        .post('/me/player')
        .send({ handle: '  Nova  ' })
        .expect(201);

      expect(res.body.player).toMatchObject({ handle: 'Nova' });
      const player = await prisma.player.findFirstOrThrow({
        where: { userId: user.id },
      });
      expect(player.handle).toBe('Nova');
      const account = await prisma.user.findUniqueOrThrow({
        where: { id: user.id },
      });
      expect(account.role).toBe('player');
      expect(account.playerProfile).toBe(true);
      // The space now answers for the new player
      const space = await as(cookie).get('/me/player').expect(200);
      expect(space.body.player.id).toBe(player.id);
    });

    it('refuses a second profile on the same account', async () => {
      const { cookie } = await signedInAs(app, 'user');
      await as(cookie).post('/me/player').send({ handle: 'Nova' }).expect(201);
      await as(cookie).post('/me/player').send({ handle: 'Other' }).expect(409);
    });
  });

  describe('the handle', () => {
    it.each([
      ['too short', 'a'],
      ['too long', 'x'.repeat(33)],
      ['blank', '   '],
    ])('is refused when %s, next to the field', async (_name, handle) => {
      const { cookie, user } = await signedInAs(app, 'user');
      const res = await as(cookie)
        .post('/me/player')
        .send({ handle })
        .expect(400);
      expect(res.body.errors.handle).toHaveLength(1);
      expect(await prisma.player.count({ where: { userId: user.id } })).toBe(0);
    });

    it('is refused when another player has it, whatever its case', async () => {
      await prisma.player.create({ data: { handle: 'Nova' } });
      const { cookie, user } = await signedInAs(app, 'user');
      const res = await as(cookie)
        .post('/me/player')
        .send({ handle: 'nOVA' })
        .expect(400);
      expect(res.body.errors.handle).toEqual(['handle is already taken']);
      // Nothing changed for the account
      expect(await prisma.player.count({ where: { userId: user.id } })).toBe(0);
      const account = await prisma.user.findUniqueOrThrow({
        where: { id: user.id },
      });
      expect(account.role).toBe('user');
    });

    it('goes to one account only when two ask at once', async () => {
      const first = await signedInAs(app, 'user');
      const second = await signedInAs(app, 'user');
      const results = await Promise.all([
        as(first.cookie).post('/me/player').send({ handle: 'Nova' }),
        as(second.cookie).post('/me/player').send({ handle: 'Nova' }),
      ]);
      expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([
        201, 400,
      ]);
      expect(await prisma.player.count({ where: { handle: 'Nova' } })).toBe(1);
    });
  });

  it('keeps the admin role of an admin who becomes a player', async () => {
    const { user, cookie } = await signedInAs(app, 'admin');
    await as(cookie).post('/me/player').send({ handle: 'Boss' }).expect(201);
    const account = await prisma.user.findUniqueOrThrow({
      where: { id: user.id },
    });
    expect(account.role).toBe('admin');
    // The profile is enabled, ready for the admin to switch to it
    expect(account.playerProfile).toBe(true);
  });

  describe('what concerns the player', () => {
    it('lists their teams and their registrations with the status', async () => {
      const { user, cookie } = await signedInAs(app, 'user');
      await as(cookie).post('/me/player').send({ handle: 'Nova' }).expect(201);
      const player = await prisma.player.findFirstOrThrow({
        where: { userId: user.id },
      });

      const team = await prisma.team.create({
        data: { name: 'Comets', tag: 'CMT', captainPlayerId: player.id },
      });
      await prisma.teamMember.create({
        data: { teamId: team.id, playerId: player.id, joinedOn: new Date() },
      });
      // A team the player left does not count
      const former = await prisma.team.create({ data: { name: 'Meteors' } });
      await prisma.teamMember.create({
        data: {
          teamId: former.id,
          playerId: player.id,
          joinedOn: new Date('2026-01-01'),
          leftOn: new Date('2026-06-01'),
        },
      });

      const game = await prisma.game.create({
        data: {
          slug: 'game',
          name: 'Game',
          participantKind: 'team',
          maxTeamSize: 5,
        },
      });
      const tournament = await prisma.tournament.create({
        data: {
          gameId: game.id,
          ownerUserId: user.id,
          name: 'Cup',
          slug: 'cup',
        },
      });
      await prisma.registration.create({
        data: {
          tournamentId: tournament.id,
          teamId: team.id,
          status: 'waitlisted',
        },
      });

      const res = await as(cookie).get('/me/player').expect(200);
      expect(res.body.teams).toEqual([
        expect.objectContaining({
          id: team.id,
          name: 'Comets',
          isCaptain: true,
          isSubstitute: false,
        }),
      ]);
      expect(res.body.registrations).toEqual([
        expect.objectContaining({
          status: 'waitlisted',
          tournament: { id: tournament.id, name: 'Cup', slug: 'cup' },
          team: { id: team.id, name: 'Comets' },
        }),
      ]);
    });

    it('does not show another player their space', async () => {
      const nova = await signedInAs(app, 'user');
      await as(nova.cookie)
        .post('/me/player')
        .send({ handle: 'Nova' })
        .expect(201);
      const other = await signedInAs(app, 'user');
      const res = await as(other.cookie).get('/me/player').expect(200);
      expect(res.body.player).toBeNull();
    });
  });
});
