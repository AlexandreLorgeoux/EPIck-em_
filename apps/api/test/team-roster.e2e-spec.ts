import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestApp, resetDatabase, signedInAs } from './test-app.js';

const UNKNOWN_ID = '0190a7c0-0000-7000-8000-000000000000';

type Roster = {
  id: string;
  isCaptain: boolean;
  captainPlayerId: string | null;
  members: {
    id: string;
    handle: string;
    isSubstitute: boolean;
    role: string | null;
  }[];
  requests: { id: string; player: { handle: string } }[];
  invites: { id: string; token: string; expiresAt: string }[];
};

describe('Team roster API (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;

  const as = (cookie: string) => ({
    get: (url: string) =>
      request(app.getHttpServer()).get(url).set('Cookie', cookie),
    post: (url: string) =>
      request(app.getHttpServer()).post(url).set('Cookie', cookie),
    patch: (url: string) =>
      request(app.getHttpServer()).patch(url).set('Cookie', cookie),
    delete: (url: string) =>
      request(app.getHttpServer()).delete(url).set('Cookie', cookie),
  });

  // A signed-in account with its player profile
  const playerNamed = async (handle: string) => {
    const { cookie, user } = await signedInAs(app, 'user');
    await as(cookie).post('/me/player').send({ handle }).expect(201);
    const player = await prisma.player.findFirstOrThrow({
      where: { userId: user.id },
    });
    return { cookie, playerId: player.id };
  };

  // A captain with a team, and the team's id
  const captainWithTeam = async (handle = 'Skipper', name = 'Comets') => {
    const captain = await playerNamed(handle);
    const res = await as(captain.cookie)
      .post('/me/teams')
      .send({ name, tag: 'CMT' })
      .expect(201);
    return { ...captain, teamId: (res.body as Roster).id };
  };

  const openInvite = async (
    captain: { cookie: string; teamId: string },
    expiresInDays?: number,
  ) => {
    const res = await as(captain.cookie)
      .post(`/me/teams/${captain.teamId}/invites`)
      .send({ expiresInDays })
      .expect(201);
    return (res.body as Roster).invites[0];
  };

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('permissions', () => {
    const routes: [method: 'get' | 'post' | 'patch' | 'delete', url: string][] =
      [
        ['post', '/me/teams'],
        ['get', '/me/team-search'],
        ['get', `/me/teams/${UNKNOWN_ID}`],
        ['patch', `/me/teams/${UNKNOWN_ID}/members/${UNKNOWN_ID}`],
        ['delete', `/me/teams/${UNKNOWN_ID}/members/${UNKNOWN_ID}`],
        ['post', `/me/teams/${UNKNOWN_ID}/leave`],
        ['post', `/me/teams/${UNKNOWN_ID}/captain`],
        ['post', `/me/teams/${UNKNOWN_ID}/invites`],
        ['delete', `/me/teams/${UNKNOWN_ID}/invites/${UNKNOWN_ID}`],
        ['patch', `/me/teams/${UNKNOWN_ID}/requests/${UNKNOWN_ID}`],
        ['post', '/me/join-requests'],
        ['delete', `/me/join-requests/${UNKNOWN_ID}`],
        ['get', '/team-invites/some-token'],
        ['post', '/team-invites/some-token/accept'],
      ];

    it.each(routes)(
      '%s %s rejects anonymous visitors with 401',
      async (m, url) => {
        await request(app.getHttpServer())[m](url).expect(401);
      },
    );

    it('asks a spectator without a player profile to create one first', async () => {
      const { cookie } = await signedInAs(app, 'user');
      await as(cookie).post('/me/teams').send({ name: 'Comets' }).expect(403);
      await as(cookie)
        .post('/me/join-requests')
        .send({ teamId: UNKNOWN_ID })
        .expect(403);
    });
  });

  describe('creating a team', () => {
    it('makes the player its captain and first member', async () => {
      const captain = await playerNamed('Skipper');
      const res = await as(captain.cookie)
        .post('/me/teams')
        .send({ name: 'Comets', tag: 'CMT' })
        .expect(201);
      const team = res.body as Roster;
      expect(team.isCaptain).toBe(true);
      expect(team.captainPlayerId).toBe(captain.playerId);
      expect(team.members.map((m) => m.handle)).toEqual(['Skipper']);
    });

    it('explains an invalid name next to the field', async () => {
      const captain = await playerNamed('Skipper');
      const res = await as(captain.cookie)
        .post('/me/teams')
        .send({ name: 'x' })
        .expect(400);
      expect(res.body.errors.name).toHaveLength(1);
    });

    it('refuses a second team: a player belongs to one team at a time', async () => {
      const captain = await captainWithTeam();
      await as(captain.cookie)
        .post('/me/teams')
        .send({ name: 'Meteors' })
        .expect(409);
    });
  });

  describe('reading a team', () => {
    it('is for its members only', async () => {
      const captain = await captainWithTeam();
      const stranger = await playerNamed('Stranger');
      await as(stranger.cookie).get(`/me/teams/${captain.teamId}`).expect(403);
      await as(captain.cookie).get(`/me/teams/${UNKNOWN_ID}`).expect(404);
    });

    it('shows requests and links to the captain only', async () => {
      const captain = await captainWithTeam();
      const member = await playerNamed('Rookie');
      const link = await openInvite(captain);
      await as(member.cookie)
        .post(`/team-invites/${link.token}/accept`)
        .expect(200);
      const seen = await as(member.cookie)
        .get(`/me/teams/${captain.teamId}`)
        .expect(200);
      expect((seen.body as Roster).isCaptain).toBe(false);
      expect((seen.body as Roster).invites).toEqual([]);
      expect((seen.body as Roster).requests).toEqual([]);
    });
  });

  describe('invitation links', () => {
    it('lets a player join after seeing the team, and the link keeps working', async () => {
      const captain = await captainWithTeam();
      const link = await openInvite(captain);
      const first = await playerNamed('First');
      const second = await playerNamed('Second');

      const preview = await as(first.cookie)
        .get(`/team-invites/${link.token}`)
        .expect(200);
      expect(preview.body).toMatchObject({
        team: { id: captain.teamId, name: 'Comets' },
        captain: 'Skipper',
        members: 1,
      });
      await as(first.cookie)
        .post(`/team-invites/${link.token}/accept`)
        .expect(200);
      await as(second.cookie)
        .post(`/team-invites/${link.token}/accept`)
        .expect(200);

      const team = await as(captain.cookie).get(`/me/teams/${captain.teamId}`);
      expect((team.body as Roster).members.map((m) => m.handle)).toEqual([
        'Skipper',
        'First',
        'Second',
      ]);
    });

    it('expires after the chosen number of days', async () => {
      const captain = await captainWithTeam();
      const link = await openInvite(captain, 2);
      const days =
        (new Date(link.expiresAt).getTime() - Date.now()) / 86_400_000;
      expect(days).toBeGreaterThan(1.9);
      expect(days).toBeLessThanOrEqual(2);

      await prisma.teamInvite.update({
        where: { id: link.id },
        data: { expiresAt: new Date(Date.now() - 1000) },
      });
      const late = await playerNamed('Late');
      await as(late.cookie).get(`/team-invites/${link.token}`).expect(410);
      await as(late.cookie)
        .post(`/team-invites/${link.token}/accept`)
        .expect(410);
    });

    it('refuses a link the captain revoked', async () => {
      const captain = await captainWithTeam();
      const link = await openInvite(captain);
      const res = await as(captain.cookie)
        .delete(`/me/teams/${captain.teamId}/invites/${link.id}`)
        .expect(200);
      expect((res.body as Roster).invites).toEqual([]);
      const other = await playerNamed('Other');
      await as(other.cookie)
        .post(`/team-invites/${link.token}/accept`)
        .expect(410);
    });

    it('refuses an unknown link, a bad duration, and a player already in a team', async () => {
      const captain = await captainWithTeam();
      const other = await playerNamed('Other');
      await as(other.cookie).get('/team-invites/nope').expect(404);
      await as(captain.cookie)
        .post(`/me/teams/${captain.teamId}/invites`)
        .send({ expiresInDays: 90 })
        .expect(400);

      const rival = await captainWithTeam('Rival', 'Meteors');
      const link = await openInvite(captain);
      await as(rival.cookie)
        .post(`/team-invites/${link.token}/accept`)
        .expect(409);
    });

    it('is made and revoked by the captain only', async () => {
      const captain = await captainWithTeam();
      const link = await openInvite(captain);
      const member = await playerNamed('Rookie');
      await as(member.cookie)
        .post(`/team-invites/${link.token}/accept`)
        .expect(200);
      await as(member.cookie)
        .post(`/me/teams/${captain.teamId}/invites`)
        .send({})
        .expect(403);
      await as(member.cookie)
        .delete(`/me/teams/${captain.teamId}/invites/${link.id}`)
        .expect(403);
      const stranger = await playerNamed('Stranger');
      await as(stranger.cookie)
        .post(`/me/teams/${captain.teamId}/invites`)
        .send({})
        .expect(403);
    });
  });

  describe('join requests', () => {
    it('are found by search, answered by the captain, and seen by the player', async () => {
      const captain = await captainWithTeam();
      const asker = await playerNamed('Asker');

      const found = await as(asker.cookie)
        .get('/me/team-search?search=comet')
        .expect(200);
      expect(found.body).toEqual([
        expect.objectContaining({
          id: captain.teamId,
          captain: 'Skipper',
          requested: false,
        }),
      ]);
      expect(
        (await as(asker.cookie).get('/me/team-search?search=c')).body,
      ).toEqual([]);

      await as(asker.cookie)
        .post('/me/join-requests')
        .send({ teamId: captain.teamId })
        .expect(204);
      const waiting = await as(asker.cookie).get('/me/player').expect(200);
      expect(waiting.body.requests).toEqual([
        expect.objectContaining({
          status: 'pending',
          team: { id: captain.teamId, name: 'Comets' },
        }),
      ]);

      const open = await as(captain.cookie).get(`/me/teams/${captain.teamId}`);
      const [request] = (open.body as Roster).requests;
      expect(request.player.handle).toBe('Asker');
      const decided = await as(captain.cookie)
        .patch(`/me/teams/${captain.teamId}/requests/${request.id}`)
        .send({ decision: 'accepted' })
        .expect(200);
      expect((decided.body as Roster).members.map((m) => m.handle)).toContain(
        'Asker',
      );
      expect((decided.body as Roster).requests).toEqual([]);

      const answered = await as(asker.cookie).get('/me/player').expect(200);
      expect(answered.body.requests[0].status).toBe('accepted');
      expect(answered.body.teams[0].name).toBe('Comets');
    });

    it('can be refused, and the player sees the answer', async () => {
      const captain = await captainWithTeam();
      const asker = await playerNamed('Asker');
      await as(asker.cookie)
        .post('/me/join-requests')
        .send({ teamId: captain.teamId })
        .expect(204);
      const [request] = (
        (await as(captain.cookie).get(`/me/teams/${captain.teamId}`))
          .body as Roster
      ).requests;
      await as(captain.cookie)
        .patch(`/me/teams/${captain.teamId}/requests/${request.id}`)
        .send({ decision: 'refused' })
        .expect(200);
      const space = await as(asker.cookie).get('/me/player').expect(200);
      expect(space.body.requests[0].status).toBe('refused');
      expect(space.body.teams).toEqual([]);
      // The refusal leaves room for a new request
      await as(asker.cookie)
        .post('/me/join-requests')
        .send({ teamId: captain.teamId })
        .expect(204);
    });

    it('can be taken back by the player, which hides it from the captain', async () => {
      const captain = await captainWithTeam();
      const asker = await playerNamed('Asker');
      await as(asker.cookie)
        .post('/me/join-requests')
        .send({ teamId: captain.teamId })
        .expect(204);
      const { id } = (await as(asker.cookie).get('/me/player')).body
        .requests[0];
      await as(asker.cookie).delete(`/me/join-requests/${id}`).expect(204);
      expect((await as(asker.cookie).get('/me/player')).body.requests).toEqual(
        [],
      );
      expect(
        (
          (await as(captain.cookie).get(`/me/teams/${captain.teamId}`))
            .body as Roster
        ).requests,
      ).toEqual([]);
      await as(asker.cookie).delete(`/me/join-requests/${id}`).expect(409);
    });

    it('refuses a second pending request, an unknown team, and a player already in a team', async () => {
      const captain = await captainWithTeam();
      const asker = await playerNamed('Asker');
      await as(asker.cookie)
        .post('/me/join-requests')
        .send({ teamId: captain.teamId })
        .expect(204);
      await as(asker.cookie)
        .post('/me/join-requests')
        .send({ teamId: captain.teamId })
        .expect(409);
      await as(asker.cookie)
        .post('/me/join-requests')
        .send({ teamId: UNKNOWN_ID })
        .expect(404);
      await as(asker.cookie)
        .post('/me/join-requests')
        .send({ teamId: 'nope' })
        .expect(400);

      const rival = await captainWithTeam('Rival', 'Meteors');
      await as(rival.cookie)
        .post('/me/join-requests')
        .send({ teamId: captain.teamId })
        .expect(409);
    });

    it('are answered by the captain only, and only once', async () => {
      const captain = await captainWithTeam();
      const asker = await playerNamed('Asker');
      const stranger = await playerNamed('Stranger');
      await as(asker.cookie)
        .post('/me/join-requests')
        .send({ teamId: captain.teamId })
        .expect(204);
      const [request] = (
        (await as(captain.cookie).get(`/me/teams/${captain.teamId}`))
          .body as Roster
      ).requests;
      const url = `/me/teams/${captain.teamId}/requests/${request.id}`;

      await as(asker.cookie)
        .patch(url)
        .send({ decision: 'accepted' })
        .expect(403);
      await as(stranger.cookie)
        .patch(url)
        .send({ decision: 'accepted' })
        .expect(403);
      await as(captain.cookie)
        .patch(url)
        .send({ decision: 'maybe' })
        .expect(400);
      await as(captain.cookie)
        .patch(url)
        .send({ decision: 'refused' })
        .expect(200);
      await as(captain.cookie)
        .patch(url)
        .send({ decision: 'accepted' })
        .expect(409);
      await as(captain.cookie)
        .patch(`/me/teams/${captain.teamId}/requests/${UNKNOWN_ID}`)
        .send({ decision: 'accepted' })
        .expect(404);
    });

    it('cannot be accepted once the player joined another team', async () => {
      const captain = await captainWithTeam();
      const asker = await playerNamed('Asker');
      await as(asker.cookie)
        .post('/me/join-requests')
        .send({ teamId: captain.teamId })
        .expect(204);
      const [request] = (
        (await as(captain.cookie).get(`/me/teams/${captain.teamId}`))
          .body as Roster
      ).requests;
      const rival = await captainWithTeam('Rival', 'Meteors');
      const link = await openInvite(rival);
      await as(asker.cookie)
        .post(`/team-invites/${link.token}/accept`)
        .expect(200);
      await as(captain.cookie)
        .patch(`/me/teams/${captain.teamId}/requests/${request.id}`)
        .send({ decision: 'accepted' })
        .expect(409);
    });
  });

  describe('the roster', () => {
    const withMember = async () => {
      const captain = await captainWithTeam();
      const member = await playerNamed('Rookie');
      const link = await openInvite(captain);
      await as(member.cookie)
        .post(`/team-invites/${link.token}/accept`)
        .expect(200);
      return { captain, member };
    };

    it('lets the captain mark starters and substitutes, and give a role', async () => {
      const { captain, member } = await withMember();
      const res = await as(captain.cookie)
        .patch(`/me/teams/${captain.teamId}/members/${member.playerId}`)
        .send({ isSubstitute: true, role: 'Support' })
        .expect(200);
      expect(
        (res.body as Roster).members.find((m) => m.handle === 'Rookie'),
      ).toMatchObject({
        isSubstitute: true,
        role: 'Support',
      });
    });

    it('lets the captain hand over the captain role, and only to a member', async () => {
      const { captain, member } = await withMember();
      const stranger = await playerNamed('Stranger');
      await as(captain.cookie)
        .post(`/me/teams/${captain.teamId}/captain`)
        .send({ playerId: stranger.playerId })
        .expect(404);
      const res = await as(captain.cookie)
        .post(`/me/teams/${captain.teamId}/captain`)
        .send({ playerId: member.playerId })
        .expect(200);
      expect((res.body as Roster).captainPlayerId).toBe(member.playerId);
      expect((res.body as Roster).isCaptain).toBe(false);
      // The former captain no longer manages
      await as(captain.cookie)
        .patch(`/me/teams/${captain.teamId}/members/${member.playerId}`)
        .send({ isSubstitute: true })
        .expect(403);
    });

    it('lets the captain remove a member, who stays in the history', async () => {
      const { captain, member } = await withMember();
      const res = await as(captain.cookie)
        .delete(`/me/teams/${captain.teamId}/members/${member.playerId}`)
        .expect(200);
      expect((res.body as Roster).members.map((m) => m.handle)).toEqual([
        'Skipper',
      ]);
      const past = await prisma.teamMember.findFirstOrThrow({
        where: { teamId: captain.teamId, playerId: member.playerId },
      });
      expect(past.leftOn).not.toBeNull();
      // Free to join another team
      await as(member.cookie)
        .post('/me/teams')
        .send({ name: 'Meteors' })
        .expect(201);
    });

    it('lets a member leave, and keeps their past membership', async () => {
      const { captain, member } = await withMember();
      await as(member.cookie)
        .post(`/me/teams/${captain.teamId}/leave`)
        .expect(204);
      expect(
        await prisma.teamMember.count({ where: { playerId: member.playerId } }),
      ).toBe(1);
      expect(
        await prisma.teamMember.count({
          where: { playerId: member.playerId, leftOn: null },
        }),
      ).toBe(0);
      await as(member.cookie).get(`/me/teams/${captain.teamId}`).expect(403);
    });

    it('keeps a captain from leaving or being removed while others remain', async () => {
      const { captain } = await withMember();
      await as(captain.cookie)
        .post(`/me/teams/${captain.teamId}/leave`)
        .expect(409);
      await as(captain.cookie)
        .delete(`/me/teams/${captain.teamId}/members/${captain.playerId}`)
        .expect(409);
    });

    it('lets the last member leave, and the next player who joins lead', async () => {
      const captain = await captainWithTeam();
      const link = await openInvite(captain);
      await as(captain.cookie)
        .post(`/me/teams/${captain.teamId}/leave`)
        .expect(204);
      expect(
        (await prisma.team.findUniqueOrThrow({ where: { id: captain.teamId } }))
          .captainPlayerId,
      ).toBeNull();
      const next = await playerNamed('Next');
      await as(next.cookie)
        .post(`/team-invites/${link.token}/accept`)
        .expect(200);
      expect(
        (await prisma.team.findUniqueOrThrow({ where: { id: captain.teamId } }))
          .captainPlayerId,
      ).toBe(next.playerId);
    });

    it('refuses every roster change to a member who is not the captain', async () => {
      const { captain, member } = await withMember();
      const url = `/me/teams/${captain.teamId}`;
      await as(member.cookie)
        .patch(`${url}/members/${captain.playerId}`)
        .send({ isSubstitute: true })
        .expect(403);
      await as(member.cookie)
        .delete(`${url}/members/${captain.playerId}`)
        .expect(403);
      await as(member.cookie)
        .post(`${url}/captain`)
        .send({ playerId: member.playerId })
        .expect(403);
      await as(member.cookie)
        .patch(`${url}/requests/${UNKNOWN_ID}`)
        .send({ decision: 'accepted' })
        .expect(403);
      const team = await prisma.team.findUniqueOrThrow({
        where: { id: captain.teamId },
      });
      expect(team.captainPlayerId).toBe(captain.playerId);
    });

    it('refuses a captain of another team', async () => {
      const { captain, member } = await withMember();
      const rival = await captainWithTeam('Rival', 'Meteors');
      const url = `/me/teams/${captain.teamId}`;
      await as(rival.cookie)
        .patch(`${url}/members/${member.playerId}`)
        .send({ isSubstitute: true })
        .expect(403);
      await as(rival.cookie)
        .delete(`${url}/members/${member.playerId}`)
        .expect(403);
      await as(rival.cookie)
        .post(`${url}/captain`)
        .send({ playerId: member.playerId })
        .expect(403);
    });
  });

  it('keeps the roster of the past: a left member is still a team member row', async () => {
    const captain = await captainWithTeam();
    const member = await playerNamed('Rookie');
    const link = await openInvite(captain);
    await as(member.cookie)
      .post(`/team-invites/${link.token}/accept`)
      .expect(200);
    await as(captain.cookie)
      .delete(`/me/teams/${captain.teamId}/members/${member.playerId}`)
      .expect(200);
    const rows = await prisma.teamMember.findMany({
      where: { teamId: captain.teamId },
    });
    expect(rows).toHaveLength(2);
  });

  it('lets an admin still delete a team that has links and requests', async () => {
    const captain = await captainWithTeam();
    await openInvite(captain);
    const asker = await playerNamed('Asker');
    await as(asker.cookie)
      .post('/me/join-requests')
      .send({ teamId: captain.teamId })
      .expect(204);
    const admin = await signedInAs(app, 'admin');
    await as(admin.cookie).delete(`/teams/${captain.teamId}`).expect(204);
  });
});
