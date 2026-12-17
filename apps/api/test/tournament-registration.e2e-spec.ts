import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestApp, resetDatabase, signedInAs } from './test-app.js';

const UNKNOWN_ID = '0190a7c0-0000-7000-8000-000000000000';

type Summary = {
  open: boolean;
  closedReason: string | null;
  capacity: number | null;
  registered: number;
  waitlisted: number;
  pending: number;
};
type Entry = {
  id: string;
  status: string;
  team?: { id: string; name: string } | null;
  player?: { handle: string } | null;
};
type Invite = {
  id: string;
  token: string;
  state: string;
  team: { id: string } | null;
  player: { id: string } | null;
};

describe('Tournament registration API (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let adminCookie: string;
  let adminId: string;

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

  let counter = 0;
  // A signed-in account with its player profile
  const playerNamed = async (handle: string) => {
    const { cookie, user } = await signedInAs(app, 'user');
    await as(cookie).post('/me/player').send({ handle }).expect(201);
    const player = await prisma.player.findFirstOrThrow({
      where: { userId: user.id },
    });
    return { cookie, playerId: player.id };
  };

  // A captain and their team, with this many starters (the captain
  // included) and substitutes
  const teamOf = async (name: string, starters = 1, substitutes = 0) => {
    const captain = await playerNamed(`${name}-captain`);
    const team = await prisma.team.create({
      data: { name, captainPlayerId: captain.playerId },
    });
    await prisma.teamMember.create({
      data: {
        teamId: team.id,
        playerId: captain.playerId,
        joinedOn: new Date(),
      },
    });
    for (let i = 1; i < starters + substitutes; i++) {
      const member = await prisma.player.create({
        data: { handle: `${name}-m${i}-${counter++}` },
      });
      await prisma.teamMember.create({
        data: {
          teamId: team.id,
          playerId: member.id,
          joinedOn: new Date(),
          isSubstitute: i >= starters,
        },
      });
    }
    return { ...captain, teamId: team.id };
  };

  // A published tournament, open for registration
  const tournament = async (
    over: {
      kind?: 'team' | 'player';
      lifecycle?: 'draft' | 'published';
      startsAt?: Date;
    } = {},
  ) => {
    const n = counter++;
    const game = await prisma.game.create({
      data: {
        slug: `game-${n}`,
        name: `Game ${n}`,
        participantKind: over.kind ?? 'team',
        maxTeamSize: 5,
      },
    });
    const t = await prisma.tournament.create({
      data: {
        gameId: game.id,
        ownerUserId: adminId,
        name: `Cup ${n}`,
        slug: `cup-${n}`,
        lifecycle: over.lifecycle ?? 'published',
        startsAt: over.startsAt,
      },
    });
    return t.id;
  };

  const settings = (id: string, body: object) =>
    admin().put(`/tournaments/${id}/registration`).send(body);
  const summary = async (id: string) =>
    (await as(adminCookie).get(`/tournaments/${id}/registration`).expect(200))
      .body as Summary;
  const register = (
    cookie: string,
    id: string,
    body: { teamId?: string; inviteToken?: string } = {},
  ) => as(cookie).post(`/tournaments/${id}/registrations`).send(body);
  const entries = async (id: string) =>
    (await admin().get(`/tournaments/${id}/registrations`).expect(200))
      .body as Entry[];
  const registerTeam = async (id: string, name: string) => {
    const team = await teamOf(name);
    const res = await register(team.cookie, id, { teamId: team.teamId });
    return { ...team, res, entry: res.body as Entry };
  };

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    const signed = await signedInAs(app, 'admin');
    adminCookie = signed.cookie;
    adminId = signed.user.id;
  });

  afterAll(async () => {
    await app.close();
  });

  describe('permissions', () => {
    const routes: [
      method: 'get' | 'post' | 'put' | 'patch' | 'delete',
      url: string,
    ][] = [
      ['put', `/tournaments/${UNKNOWN_ID}/registration`],
      ['get', `/tournaments/${UNKNOWN_ID}/registration/me`],
      ['post', `/tournaments/${UNKNOWN_ID}/registrations`],
      ['delete', `/tournaments/${UNKNOWN_ID}/registrations/${UNKNOWN_ID}`],
      ['get', `/tournaments/${UNKNOWN_ID}/registrations`],
      ['patch', `/tournaments/${UNKNOWN_ID}/registrations/${UNKNOWN_ID}`],
      ['get', `/tournaments/${UNKNOWN_ID}/invites`],
      ['post', `/tournaments/${UNKNOWN_ID}/invites`],
      ['delete', `/tournaments/${UNKNOWN_ID}/invites/${UNKNOWN_ID}`],
      ['post', `/tournaments/${UNKNOWN_ID}/publish`],
    ];

    it.each(routes)(
      '%s %s rejects anonymous visitors with 401',
      async (m, url) => {
        await request(app.getHttpServer())[m](url).expect(401);
      },
    );

    it.each(
      routes.filter(
        ([, url]) =>
          !/registration\/me|registrations$/.test(url) ||
          url.endsWith('registrations'),
      ),
    )(
      '%s %s is refused to a player without the admin profile',
      async (m, url) => {
        const player = await playerNamed(`p${counter++}`);
        const adminOnly =
          m === 'put' ||
          m === 'patch' ||
          url.includes('/invites') ||
          url.endsWith('/publish') ||
          (m === 'get' && url.endsWith('/registrations'));
        if (adminOnly) await as(player.cookie)[m](url).expect(403);
      },
    );

    it('lets anyone read the rules of a published tournament', async () => {
      const id = await tournament();
      const res = await request(app.getHttpServer())
        .get(`/tournaments/${id}/registration`)
        .expect(200);
      expect(res.body).toMatchObject({ open: true, closedReason: null });
    });
  });

  describe('publishing', () => {
    it('makes a draft public and opens its registration', async () => {
      const id = await tournament({ lifecycle: 'draft' });
      const player = await playerNamed('Nova');
      await as(player.cookie)
        .get(`/tournaments/${id}/registration`)
        .expect(404);
      expect((await summary(id)).closedReason).toBe('not_published');

      const res = await admin().post(`/tournaments/${id}/publish`).expect(200);
      expect(res.body.status).toBe('published');
      expect((await summary(id)).open).toBe(true);
      await as(player.cookie)
        .get(`/tournaments/${id}/registration`)
        .expect(200);
      await admin().post(`/tournaments/${id}/publish`).expect(409);
    });

    it('is not a start: the bracket still can be generated, then it runs', async () => {
      const id = await tournament();
      for (const name of ['A', 'B']) await registerTeam(id, name);
      await admin()
        .post(`/tournaments/${id}/bracket`)
        .send({ seeding: 'auto' })
        .expect(201);
      const tournamentRes = await admin().get(`/tournaments/${id}`).expect(200);
      expect(tournamentRes.body.status).toBe('running');
    });
  });

  describe('settings', () => {
    it('sets the rules of a draft too, before it is published', async () => {
      const id = await tournament({ lifecycle: 'draft' });
      const res = await settings(id, { capacity: 4 }).expect(200);
      expect(res.body).toMatchObject({
        capacity: 4,
        open: false,
        closedReason: 'not_published',
      });
    });

    it('sets places, visibility, mode and roster limits, and reads them back', async () => {
      const id = await tournament();
      const res = await settings(id, {
        capacity: 8,
        visibility: 'invite_only',
        registrationMode: 'approval',
        teamMinStarters: 2,
        teamMaxStarters: 5,
        teamMaxSubstitutes: 1,
      }).expect(200);
      expect(res.body).toMatchObject({
        capacity: 8,
        visibility: 'invite_only',
        registrationMode: 'approval',
        teamMinStarters: 2,
        teamMaxStarters: 5,
        teamMaxSubstitutes: 1,
      });
      const cleared = await settings(id, { capacity: null }).expect(200);
      expect(cleared.body.capacity).toBeNull();
    });

    it('explains an invalid value next to its field', async () => {
      const id = await tournament();
      for (const [body, field] of [
        [{ capacity: 0 }, 'capacity'],
        [{ capacity: 2.5 }, 'capacity'],
        [{ visibility: 'secret' }, 'visibility'],
        [{ registrationMode: 'maybe' }, 'registrationMode'],
        [{ teamMinStarters: 0 }, 'teamMinStarters'],
      ] as const) {
        const res = await settings(id, body).expect(400);
        expect(res.body.errors[field]).toHaveLength(1);
      }
      const res = await settings(id, {
        teamMinStarters: 6,
        teamMaxStarters: 5,
      }).expect(400);
      expect(res.body.errors.teamMinStarters).toHaveLength(1);
    });

    it('refuses fewer places than the ones already taken', async () => {
      const id = await tournament();
      await registerTeam(id, 'A');
      await registerTeam(id, 'B');
      const res = await settings(id, { capacity: 1 }).expect(400);
      expect(res.body.errors.capacity[0]).toMatch(/2 place/);
    });

    it('refuses a change once the tournament has started', async () => {
      const id = await tournament();
      for (const name of ['A', 'B']) await registerTeam(id, name);
      await admin()
        .post(`/tournaments/${id}/bracket`)
        .send({ seeding: 'auto' })
        .expect(201);
      await settings(id, { capacity: 4 }).expect(409);
    });

    it('moves the waiting list up when the places grow', async () => {
      const id = await tournament();
      await settings(id, { capacity: 1 }).expect(200);
      await registerTeam(id, 'A');
      const b = await registerTeam(id, 'B');
      expect(b.entry.status).toBe('waitlisted');
      await settings(id, { capacity: 2 }).expect(200);
      expect((await entries(id)).find((e) => e.id === b.entry.id)?.status).toBe(
        'registered',
      );
    });
  });

  describe('a captain registers the team', () => {
    it('takes a place when registration is open', async () => {
      const id = await tournament();
      const { res, entry, teamId } = await registerTeam(id, 'Comets');
      expect(res.status).toBe(201);
      expect(entry).toMatchObject({
        status: 'registered',
        team: { id: teamId },
      });
      expect((await summary(id)).registered).toBe(1);
    });

    it('needs a roster that fits: starters first, then substitutes', async () => {
      const id = await tournament();
      await settings(id, {
        teamMinStarters: 3,
        teamMaxStarters: 3,
        teamMaxSubstitutes: 1,
      }).expect(200);
      const small = await teamOf('Small', 2);
      const tooSmall = await register(small.cookie, id, {
        teamId: small.teamId,
      }).expect(400);
      expect(tooSmall.body.errors.teamId[0]).toBe(
        'The roster needs 3 starter(s): it has 2',
      );
      const bench = await teamOf('Bench', 3, 2);
      const tooMany = await register(bench.cookie, id, {
        teamId: bench.teamId,
      }).expect(400);
      expect(tooMany.body.errors.teamId[0]).toMatch(/at most 1 substitute/);
      const fits = await teamOf('Fits', 3, 1);
      await register(fits.cookie, id, { teamId: fits.teamId }).expect(201);
    });

    it('is the captain only, with a team that exists', async () => {
      const id = await tournament();
      const team = await teamOf('Comets');
      const stranger = await playerNamed('Stranger');
      await register(stranger.cookie, id, { teamId: team.teamId }).expect(403);
      await register(team.cookie, id, { teamId: UNKNOWN_ID }).expect(400);
      await register(team.cookie, id, {}).expect(400);
      const spectator = await signedInAs(app, 'user');
      await register(spectator.cookie, id, { teamId: team.teamId }).expect(403);
      expect(await entries(id)).toEqual([]);
    });

    it('refuses a second registration of the same team', async () => {
      const id = await tournament();
      const { cookie, teamId } = await registerTeam(id, 'Comets');
      await register(cookie, id, { teamId }).expect(409);
    });

    it('is not for a draft: the tournament is not found', async () => {
      const id = await tournament({ lifecycle: 'draft' });
      const team = await teamOf('Comets');
      await register(team.cookie, id, { teamId: team.teamId }).expect(404);
    });
  });

  describe('a player registers alone', () => {
    it('in a solo tournament, without a team', async () => {
      const id = await tournament({ kind: 'player' });
      const nova = await playerNamed('Nova');
      const res = await register(nova.cookie, id).expect(201);
      expect(res.body.status).toBe('registered');
      expect((await entries(id))[0].player?.handle).toBe('Nova');
      await register(nova.cookie, id).expect(409);
      const other = await playerNamed('Other');
      const team = await teamOf('Comets');
      await register(other.cookie, id, { teamId: team.teamId }).expect(400);
    });
  });

  describe('the waiting list', () => {
    it('fills the places, then waits in order; a withdrawal moves the first up', async () => {
      const id = await tournament();
      await settings(id, { capacity: 2 }).expect(200);
      const a = await registerTeam(id, 'A');
      const b = await registerTeam(id, 'B');
      const c = await registerTeam(id, 'C');
      const d = await registerTeam(id, 'D');
      expect([a, b, c, d].map((x) => x.entry.status)).toEqual([
        'registered',
        'registered',
        'waitlisted',
        'waitlisted',
      ]);

      await as(a.cookie)
        .delete(`/tournaments/${id}/registrations/${a.entry.id}`)
        .expect(204);
      const after = await entries(id);
      const status = (e: Entry) => after.find((x) => x.id === e.id)?.status;
      expect(status(a.entry)).toBe('withdrawn');
      expect(status(c.entry)).toBe('registered');
      expect(status(d.entry)).toBe('waitlisted');
      expect(await summary(id)).toMatchObject({ registered: 2, waitlisted: 1 });
    });

    it('sends a team that comes back to the end of the line', async () => {
      const id = await tournament();
      await settings(id, { capacity: 1 }).expect(200);
      const a = await registerTeam(id, 'A');
      const b = await registerTeam(id, 'B');
      await as(a.cookie)
        .delete(`/tournaments/${id}/registrations/${a.entry.id}`)
        .expect(204);
      // B moved up, so A now waits
      const back = await register(a.cookie, id, { teamId: a.teamId }).expect(
        201,
      );
      expect(back.body).toMatchObject({ id: a.entry.id, status: 'waitlisted' });
      expect((await entries(id)).find((e) => e.id === b.entry.id)?.status).toBe(
        'registered',
      );
    });

    it('is for the captain to withdraw, once', async () => {
      const id = await tournament();
      const a = await registerTeam(id, 'A');
      const stranger = await playerNamed('Stranger');
      await as(stranger.cookie)
        .delete(`/tournaments/${id}/registrations/${a.entry.id}`)
        .expect(403);
      await as(a.cookie)
        .delete(`/tournaments/${id}/registrations/${UNKNOWN_ID}`)
        .expect(404);
      await as(a.cookie)
        .delete(`/tournaments/${id}/registrations/${a.entry.id}`)
        .expect(204);
      await as(a.cookie)
        .delete(`/tournaments/${id}/registrations/${a.entry.id}`)
        .expect(409);
    });

    it('lets a solo player withdraw, and nobody else', async () => {
      const id = await tournament({ kind: 'player' });
      const nova = await playerNamed('Nova');
      const other = await playerNamed('Other');
      const entry = (await register(nova.cookie, id).expect(201)).body as Entry;
      await as(other.cookie)
        .delete(`/tournaments/${id}/registrations/${entry.id}`)
        .expect(403);
      await as(nova.cookie)
        .delete(`/tournaments/${id}/registrations/${entry.id}`)
        .expect(204);
    });

    it('also moves up when the admin removes a team', async () => {
      const id = await tournament();
      await settings(id, { capacity: 1 }).expect(200);
      const a = await registerTeam(id, 'A');
      const b = await registerTeam(id, 'B');
      await admin().delete(`/tournaments/${id}/teams/${a.teamId}`).expect(204);
      expect((await entries(id)).find((e) => e.id === b.entry.id)?.status).toBe(
        'registered',
      );
    });

    it('counts a team added by the admin in the places', async () => {
      const id = await tournament();
      await settings(id, { capacity: 1 }).expect(200);
      const teams = [await teamOf('A'), await teamOf('B')];
      for (const t of teams) {
        await admin()
          .post(`/tournaments/${id}/teams`)
          .send({ teamId: t.teamId })
          .expect(201);
      }
      expect((await entries(id)).map((e) => e.status)).toEqual([
        'registered',
        'waitlisted',
      ]);
    });
  });

  describe('approval', () => {
    it('holds every request until the admin answers, and a pending entry takes no place', async () => {
      const id = await tournament();
      await settings(id, { registrationMode: 'approval', capacity: 1 }).expect(
        200,
      );
      const a = await registerTeam(id, 'A');
      const b = await registerTeam(id, 'B');
      expect([a.entry.status, b.entry.status]).toEqual(['pending', 'pending']);
      expect(await summary(id)).toMatchObject({ pending: 2, registered: 0 });
    });

    it('accepts into the places or the waiting list, and refuses', async () => {
      const id = await tournament();
      await settings(id, { registrationMode: 'approval', capacity: 1 }).expect(
        200,
      );
      const a = await registerTeam(id, 'A');
      const b = await registerTeam(id, 'B');
      const c = await registerTeam(id, 'C');

      await admin()
        .patch(`/tournaments/${id}/registrations/${a.entry.id}`)
        .send({ decision: 'accepted' })
        .expect(200);
      await admin()
        .patch(`/tournaments/${id}/registrations/${b.entry.id}`)
        .send({ decision: 'accepted' })
        .expect(200);
      const res = await admin()
        .patch(`/tournaments/${id}/registrations/${c.entry.id}`)
        .send({ decision: 'refused', reason: 'Roster not ready' })
        .expect(200);
      const status = (e: Entry) =>
        (res.body as Entry[]).find((x) => x.id === e.id)?.status;
      expect(status(a.entry)).toBe('registered');
      expect(status(b.entry)).toBe('waitlisted');
      expect(status(c.entry)).toBe('refused');
    });

    it('keeps every answer in the audit log, with who and why', async () => {
      const id = await tournament();
      await settings(id, { registrationMode: 'approval' }).expect(200);
      const a = await registerTeam(id, 'A');
      const b = await registerTeam(id, 'B');
      await admin()
        .patch(`/tournaments/${id}/registrations/${a.entry.id}`)
        .send({ decision: 'accepted' })
        .expect(200);
      await admin()
        .patch(`/tournaments/${id}/registrations/${b.entry.id}`)
        .send({ decision: 'refused', reason: 'Too late' })
        .expect(200);
      const log = await prisma.scoreAuditLog.findMany({
        where: { tournamentId: id },
        orderBy: { id: 'asc' },
      });
      expect(log.map((l) => l.action)).toEqual([
        'registration_accepted',
        'registration_refused',
      ]);
      expect(log.every((l) => l.actorUserId === adminId)).toBe(true);
      expect(log[1].reason).toBe('Too late');
      expect(log[0].oldValue).toMatchObject({
        registrationId: a.entry.id,
        status: 'pending',
      });
      expect(log[0].newValue).toMatchObject({
        status: 'registered',
        participant: { name: 'A' },
      });
    });

    it('answers a pending entry once, with a valid decision, by an admin', async () => {
      const id = await tournament();
      await settings(id, { registrationMode: 'approval' }).expect(200);
      const a = await registerTeam(id, 'A');
      const url = `/tournaments/${id}/registrations/${a.entry.id}`;
      await as(a.cookie).patch(url).send({ decision: 'accepted' }).expect(403);
      await admin().patch(url).send({ decision: 'maybe' }).expect(400);
      await admin()
        .patch(`/tournaments/${id}/registrations/${UNKNOWN_ID}`)
        .send({ decision: 'accepted' })
        .expect(404);
      await admin().patch(url).send({ decision: 'refused' }).expect(200);
      await admin().patch(url).send({ decision: 'accepted' }).expect(409);
    });

    it('does not let a refused team register again', async () => {
      const id = await tournament();
      await settings(id, { registrationMode: 'approval' }).expect(200);
      const a = await registerTeam(id, 'A');
      await admin()
        .patch(`/tournaments/${id}/registrations/${a.entry.id}`)
        .send({ decision: 'refused' })
        .expect(200);
      await register(a.cookie, id, { teamId: a.teamId }).expect(409);
      await as(a.cookie)
        .delete(`/tournaments/${id}/registrations/${a.entry.id}`)
        .expect(409);
    });
  });

  describe('invite-only', () => {
    const invite = async (id: string, body: object = {}) =>
      (await admin().post(`/tournaments/${id}/invites`).send(body).expect(201))
        .body as Invite[];

    it('refuses a team that was not invited', async () => {
      const id = await tournament();
      await settings(id, { visibility: 'invite_only' }).expect(200);
      const team = await teamOf('Comets');
      const res = await register(team.cookie, id, {
        teamId: team.teamId,
      }).expect(403);
      expect(res.body.message).toMatch(/invite-only/);
      expect(await entries(id)).toEqual([]);
    });

    it('lets in a team invited from the list, once', async () => {
      const id = await tournament();
      await settings(id, { visibility: 'invite_only' }).expect(200);
      const team = await teamOf('Comets');
      const list = await invite(id, { teamId: team.teamId });
      expect(list[0]).toMatchObject({
        state: 'open',
        team: { id: team.teamId },
      });
      const space = await as(team.cookie).get('/me/player').expect(200);
      expect(space.body.invitations).toEqual([
        expect.objectContaining({
          team: expect.objectContaining({ id: team.teamId }),
        }),
      ]);

      await register(team.cookie, id, { teamId: team.teamId }).expect(201);
      expect(
        ((await admin().get(`/tournaments/${id}/invites`)).body as Invite[])[0]
          .state,
      ).toBe('used');
      const after = await as(team.cookie).get('/me/player').expect(200);
      expect(after.body.invitations).toEqual([]);
    });

    it('lets in whoever brings a link, once', async () => {
      const id = await tournament();
      await settings(id, { visibility: 'invite_only' }).expect(200);
      const [link] = await invite(id);
      expect(link).toMatchObject({ team: null, player: null });
      const first = await teamOf('First');
      const second = await teamOf('Second');
      await register(first.cookie, id, {
        teamId: first.teamId,
        inviteToken: link.token,
      }).expect(201);
      await register(second.cookie, id, {
        teamId: second.teamId,
        inviteToken: link.token,
      }).expect(403);
      await register(second.cookie, id, {
        teamId: second.teamId,
        inviteToken: 'nope',
      }).expect(403);
    });

    it('keeps an invitation for another team from working', async () => {
      const id = await tournament();
      await settings(id, { visibility: 'invite_only' }).expect(200);
      const invited = await teamOf('Invited');
      const other = await teamOf('Other');
      const [made] = await invite(id, { teamId: invited.teamId });
      await register(other.cookie, id, {
        teamId: other.teamId,
        inviteToken: made.token,
      }).expect(403);
    });

    it('can be revoked, and a spent one cannot', async () => {
      const id = await tournament();
      await settings(id, { visibility: 'invite_only' }).expect(200);
      const team = await teamOf('Comets');
      const [made] = await invite(id, { teamId: team.teamId });
      const revoked = await admin()
        .delete(`/tournaments/${id}/invites/${made.id}`)
        .expect(200);
      expect((revoked.body as Invite[])[0].state).toBe('revoked');
      await register(team.cookie, id, { teamId: team.teamId }).expect(403);
      await admin()
        .delete(`/tournaments/${id}/invites/${UNKNOWN_ID}`)
        .expect(404);

      const [link] = await invite(id);
      await register(team.cookie, id, {
        teamId: team.teamId,
        inviteToken: link.token,
      }).expect(201);
      await admin().delete(`/tournaments/${id}/invites/${link.id}`).expect(409);
    });

    it('invites a player to a solo tournament, and a team to a team one', async () => {
      const solo = await tournament({ kind: 'player' });
      await settings(solo, { visibility: 'invite_only' }).expect(200);
      const nova = await playerNamed('Nova');
      const other = await playerNamed('Other');
      await register(nova.cookie, solo).expect(403);
      await invite(solo, { playerId: nova.playerId });
      await register(other.cookie, solo).expect(403);
      await register(nova.cookie, solo).expect(201);

      const team = await teamOf('Comets');
      const wrong = await admin()
        .post(`/tournaments/${solo}/invites`)
        .send({ teamId: team.teamId })
        .expect(400);
      expect(wrong.body.errors.teamId).toHaveLength(1);
    });

    it('refuses a team and a player together, an unknown one, or a duplicate', async () => {
      const id = await tournament();
      const team = await teamOf('Comets');
      await admin()
        .post(`/tournaments/${id}/invites`)
        .send({ teamId: team.teamId, playerId: team.playerId })
        .expect(400);
      await admin()
        .post(`/tournaments/${id}/invites`)
        .send({ teamId: UNKNOWN_ID })
        .expect(400);
      await invite(id, { teamId: team.teamId });
      await admin()
        .post(`/tournaments/${id}/invites`)
        .send({ teamId: team.teamId })
        .expect(409);
    });

    it('does not matter in a public tournament', async () => {
      const id = await tournament();
      const team = await teamOf('Comets');
      await register(team.cookie, id, { teamId: team.teamId }).expect(201);
    });
  });

  describe('closing', () => {
    it('closes when the bracket is generated, for requests, withdrawals and answers', async () => {
      const id = await tournament();
      await settings(id, { registrationMode: 'approval' }).expect(200);
      const a = await registerTeam(id, 'A');
      const b = await registerTeam(id, 'B');
      const c = await registerTeam(id, 'C');
      await admin()
        .patch(`/tournaments/${id}/registrations/${a.entry.id}`)
        .send({ decision: 'accepted' })
        .expect(200);
      await admin()
        .patch(`/tournaments/${id}/registrations/${b.entry.id}`)
        .send({ decision: 'accepted' })
        .expect(200);
      await admin()
        .post(`/tournaments/${id}/bracket`)
        .send({ seeding: 'auto' })
        .expect(201);

      expect(await summary(id)).toMatchObject({
        open: false,
        closedReason: 'started',
      });
      const late = await teamOf('Late');
      const res = await register(late.cookie, id, {
        teamId: late.teamId,
      }).expect(409);
      expect(res.body.message).toMatch(/closed/);
      await as(a.cookie)
        .delete(`/tournaments/${id}/registrations/${a.entry.id}`)
        .expect(409);
      await admin()
        .patch(`/tournaments/${id}/registrations/${c.entry.id}`)
        .send({ decision: 'accepted' })
        .expect(409);
      // The pending entry never entered the bracket
      const bracket = await admin()
        .get(`/tournaments/${id}/bracket`)
        .expect(200);
      expect(JSON.stringify(bracket.body)).not.toContain('"name":"C"');
    });

    it('closes on the start date, read from the server clock', async () => {
      const id = await tournament({ startsAt: new Date(Date.now() + 60_000) });
      await registerTeam(id, 'A');
      expect((await summary(id)).open).toBe(true);
      await prisma.tournament.update({
        where: { id },
        data: { startsAt: new Date(Date.now() - 1000) },
      });
      expect(await summary(id)).toMatchObject({
        open: false,
        closedReason: 'started',
      });
      const late = await teamOf('Late');
      await register(late.cookie, id, { teamId: late.teamId }).expect(409);
    });
  });

  describe('what the player sees', () => {
    it('lists the team entry and its status in the player space, refused included', async () => {
      const id = await tournament();
      await settings(id, { registrationMode: 'approval' }).expect(200);
      const a = await registerTeam(id, 'A');
      const pending = await as(a.cookie).get('/me/player').expect(200);
      expect(pending.body.registrations).toEqual([
        expect.objectContaining({
          status: 'pending',
          team: expect.objectContaining({ name: 'A' }),
        }),
      ]);
      await admin()
        .patch(`/tournaments/${id}/registrations/${a.entry.id}`)
        .send({ decision: 'refused' })
        .expect(200);
      const refused = await as(a.cookie).get('/me/player').expect(200);
      expect(refused.body.registrations[0].status).toBe('refused');
    });

    it('tells a captain which team may register and where it stands', async () => {
      const id = await tournament();
      await settings(id, {
        teamMinStarters: 1,
        teamMaxStarters: 3,
        teamMaxSubstitutes: 1,
      }).expect(200);
      const a = await teamOf('A', 2, 1);
      let me = await as(a.cookie)
        .get(`/tournaments/${id}/registration/me`)
        .expect(200);
      expect(me.body.teams).toEqual([
        expect.objectContaining({
          id: a.teamId,
          starters: 2,
          substitutes: 1,
          invited: false,
        }),
      ]);
      expect(me.body.teams[0].registration).toBeUndefined();
      await register(a.cookie, id, { teamId: a.teamId }).expect(201);
      me = await as(a.cookie)
        .get(`/tournaments/${id}/registration/me`)
        .expect(200);
      expect(me.body.teams[0].registration.status).toBe('registered');
      const spectator = await signedInAs(app, 'user');
      const none = await as(spectator.cookie)
        .get(`/tournaments/${id}/registration/me`)
        .expect(200);
      expect(none.body).toMatchObject({ player: null, teams: [] });
    });
  });
});
