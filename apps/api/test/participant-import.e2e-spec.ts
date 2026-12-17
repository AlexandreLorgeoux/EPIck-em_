import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestApp, resetDatabase, signedInAs } from './test-app.js';

const UNKNOWN_ID = '0190a7c0-0000-7000-8000-000000000000';

type Issue = {
  line?: number;
  path?: string;
  field?: string;
  code: string;
  params?: Record<string, unknown>;
};
type Preview = {
  valid: boolean;
  issues: Issue[];
  summary: {
    teams: { created: number; reused: number };
    players: { created: number; reused: number };
    registrations: { created: number; updated: number };
  } | null;
  rows: {
    name: string;
    action: string;
    registration: string;
    seed?: number;
    players: { handle: string; action: string; membership: string }[];
  }[];
};

describe('Participant import API (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let adminCookie: string;
  let adminId: string;
  let counter = 0;

  const as = (cookie: string) => ({
    get: (url: string) =>
      request(app.getHttpServer()).get(url).set('Cookie', cookie),
    post: (url: string) =>
      request(app.getHttpServer()).post(url).set('Cookie', cookie),
    put: (url: string) =>
      request(app.getHttpServer()).put(url).set('Cookie', cookie),
  });
  const admin = () => as(adminCookie);

  const tournament = async (
    over: {
      kind?: 'team' | 'player';
      lifecycle?: 'draft' | 'published';
      ownerId?: string;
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
        ownerUserId: over.ownerId ?? adminId,
        name: `Cup ${n}`,
        slug: `cup-${n}`,
        lifecycle: over.lifecycle ?? 'draft',
      },
    });
    // Room for a roster of a few players: the tests that need less say so
    if ((over.kind ?? 'team') === 'team') {
      await prisma.tournament.update({
        where: { id: t.id },
        data: { teamMaxStarters: 5, teamMaxSubstitutes: 2 },
      });
    }
    return t.id;
  };
  const limits = (id: string, body: object) =>
    admin().put(`/tournaments/${id}/registration`).send(body).expect(200);

  const url = (id: string, step = '') =>
    `/tournaments/${id}/import/participants${step}`;
  const preview = async (id: string, format: 'csv' | 'json', content: string) =>
    (
      await admin()
        .post(url(id, '/preview'))
        .send({ format, content })
        .expect(200)
    ).body as Preview;
  const apply = (id: string, format: 'csv' | 'json', content: string) =>
    admin().post(url(id)).send({ format, content });
  const csv = (...lines: string[]) => lines.join('\n');
  const counts = async () => ({
    teams: await prisma.team.count(),
    players: await prisma.player.count(),
    members: await prisma.teamMember.count(),
    registrations: await prisma.registration.count(),
    audit: await prisma.scoreAuditLog.count(),
    sources: await prisma.source.count(),
  });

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

  describe('who may import', () => {
    it.each(['/preview', ''])(
      'rejects anonymous visitors with 401 (%s)',
      async (step) => {
        await request(app.getHttpServer())
          .post(url(UNKNOWN_ID, step))
          .send({ format: 'csv', content: 'team,player' })
          .expect(401);
      },
    );

    it.each(['/preview', ''])(
      'rejects a player and a spectator with 403 (%s)',
      async (step) => {
        for (const role of ['player', 'user'] as const) {
          const { cookie } = await signedInAs(app, role);
          await as(cookie)
            .post(url(UNKNOWN_ID, step))
            .send({ format: 'csv', content: 'x' })
            .expect(403);
        }
      },
    );

    it.each(['/preview', ''])(
      'refuses an admin who does not own the tournament (%s)',
      async (step) => {
        const id = await tournament();
        const other = await signedInAs(app, 'admin');
        const before = await counts();
        await as(other.cookie)
          .post(url(id, step))
          .send({ format: 'csv', content: csv('team,player', 'Alpha,a1') })
          .expect(403);
        expect(await counts()).toEqual(before);
      },
    );

    it('refuses an unknown tournament, and one that has started', async () => {
      await admin()
        .post(url(UNKNOWN_ID))
        .send({ format: 'csv', content: 'x' })
        .expect(404);
      const id = await tournament({ lifecycle: 'published' });
      await limits(id, {});
      const stage = await prisma.stage.create({
        data: {
          tournamentId: id,
          position: 1,
          name: 'Main',
          format: 'single_elim',
        },
      });
      await prisma.match.create({
        data: { stageId: stage.id, bracketRound: 1, position: 1, label: 'M1' },
      });
      await admin()
        .post(url(id))
        .send({ format: 'csv', content: 'team,player\nA,b' })
        .expect(409);
    });

    it('explains a bad format or a file that is too big next to the field', async () => {
      const id = await tournament();
      const res = await admin()
        .post(url(id))
        .send({ format: 'xml', content: '<a/>' })
        .expect(400);
      expect(res.body.errors.format).toHaveLength(1);
      const big = await admin()
        .post(url(id))
        .send({ format: 'csv', content: 'x'.repeat(100_001) })
        .expect(400);
      expect(big.body.errors.content).toHaveLength(1);
    });
  });

  describe('a valid file', () => {
    const teams = csv(
      'team,tag,seed,player,substitute,role,field:country',
      'Alpha,ALP,2,a1,false,IGL,FR',
      'Alpha,,,a2,true,,',
      'Bravo,BRV,1,b1,,,BE',
    );

    it('shows what it would create, and writes nothing', async () => {
      const id = await tournament();
      const before = await counts();
      const p = await preview(id, 'csv', teams);
      expect(p.valid).toBe(true);
      expect(p.summary).toEqual({
        teams: { created: 2, reused: 0 },
        players: { created: 3, reused: 0 },
        registrations: { created: 2, updated: 0 },
      });
      expect(p.rows[0]).toMatchObject({
        name: 'Alpha',
        action: 'create',
        registration: 'create',
        seed: 2,
      });
      expect(
        p.rows[0].players.map((x) => [x.handle, x.action, x.membership]),
      ).toEqual([
        ['a1', 'create', 'join'],
        ['a2', 'create', 'join'],
      ]);
      expect(await counts()).toEqual(before);
    });

    it('creates the teams, players, rosters and seeded registrations', async () => {
      const id = await tournament();
      const res = await apply(id, 'csv', teams).expect(201);
      expect(res.body).toEqual({
        teams: { created: 2, reused: 0 },
        players: { created: 3, reused: 0 },
        registrations: { created: 2, updated: 0 },
      });

      const alpha = await prisma.team.findFirstOrThrow({
        where: { name: 'Alpha' },
        include: {
          members: {
            include: { player: true },
            orderBy: { player: { handle: 'asc' } },
          },
        },
      });
      expect(alpha.tag).toBe('ALP');
      expect(
        alpha.members.map((m) => [
          m.player.handle,
          m.isSubstitute,
          m.role,
          m.leftOn,
        ]),
      ).toEqual([
        ['a1', false, 'IGL', null],
        ['a2', true, null, null],
      ]);
      // Imported, not signed up: no account, no captain, and the source says so
      expect(alpha.members.every((m) => m.player.userId === null)).toBe(true);
      expect(alpha.captainPlayerId).toBeNull();
      const source = await prisma.source.findFirstOrThrow();
      expect(source).toMatchObject({ kind: 'csv' });
      expect(alpha.sourceId).toBe(source.id);

      const registration = await prisma.registration.findFirstOrThrow({
        where: { teamId: alpha.id },
      });
      expect(registration).toMatchObject({
        tournamentId: id,
        seed: 2,
        status: 'registered',
        customFields: { country: 'FR' },
      });
      // The tournament lists them, best seed first
      const listed = await admin().get(`/tournaments/${id}/teams`).expect(200);
      expect(
        (listed.body as { name: string; seed: number }[]).map((t) => [
          t.name,
          t.seed,
        ]),
      ).toEqual([
        ['Bravo', 1],
        ['Alpha', 2],
      ]);
    });

    it('writes one audit entry for the import, with who and how much', async () => {
      const id = await tournament();
      await apply(id, 'csv', teams).expect(201);
      const log = await prisma.scoreAuditLog.findMany({
        where: { tournamentId: id },
      });
      expect(log).toHaveLength(1);
      expect(log[0]).toMatchObject({
        action: 'participants_imported',
        actorUserId: adminId,
        matchId: null,
        newValue: expect.objectContaining({
          format: 'csv',
          teams: { created: 2, reused: 0 },
          players: { created: 3, reused: 0 },
        }),
      });
    });

    it('reads a JSON file the same way', async () => {
      const id = await tournament();
      const json = JSON.stringify({
        teams: [
          {
            name: 'Alpha',
            tag: 'ALP',
            seed: 1,
            fields: { country: 'FR' },
            players: [
              { handle: 'a1', role: 'IGL' },
              { handle: 'a2', substitute: true },
            ],
          },
        ],
      });
      await apply(id, 'json', json).expect(201);
      const alpha = await prisma.team.findFirstOrThrow({
        where: { name: 'Alpha' },
        include: { members: true },
      });
      expect(alpha.members).toHaveLength(2);
      expect((await prisma.source.findFirstOrThrow()).kind).toBe('json');
    });

    it('reads semicolons and quotes, as a French spreadsheet saves them', async () => {
      const id = await tournament();
      await apply(id, 'csv', csv('team;player', '"Alpha, the team";a1')).expect(
        201,
      );
      expect(
        await prisma.team.count({ where: { name: 'Alpha, the team' } }),
      ).toBe(1);
    });

    it('imports the players of a solo tournament', async () => {
      const id = await tournament({ kind: 'player' });
      await apply(
        id,
        'csv',
        csv('player,seed,field:country', 'nova,1,FR', 'orion,2,BE'),
      ).expect(201);
      const regs = await prisma.registration.findMany({
        where: { tournamentId: id },
        include: { player: true },
        orderBy: { seed: 'asc' },
      });
      expect(regs.map((r) => [r.player?.handle, r.seed, r.teamId])).toEqual([
        ['nova', 1, null],
        ['orion', 2, null],
      ]);
    });

    it('also works on a published tournament that has not started', async () => {
      const id = await tournament({ lifecycle: 'published' });
      await apply(id, 'csv', csv('team,player', 'Alpha,a1')).expect(201);
    });
  });

  describe('a file with problems', () => {
    it('reports each one on its line, and imports nothing', async () => {
      const id = await tournament();
      await limits(id, { teamMinStarters: 1, teamMaxStarters: 2 });
      const before = await counts();
      const file = csv(
        'team,tag,seed,player,substitute,colour',
        'Alpha,TOOLONGTAG,1,a1,false,red',
        'Alpha,,1,a1,maybe,',
        'B,,x,b1,,',
        ',,,orphan,,',
      );
      const p = await preview(id, 'csv', file);
      expect(p.valid).toBe(false);
      expect(p.summary).toBeNull();
      expect(p.rows).toEqual([]);
      // The header alone is wrong: that is all it says
      expect(p.issues.map((i) => [i.line, i.code, i.field])).toEqual([
        [1, 'unknown_column', 'colour'],
      ]);

      const res = await apply(id, 'csv', file).expect(422);
      expect(res.body.issues).toEqual(p.issues);
      expect(res.body.message).toMatch(/nothing was imported/);
      expect(await counts()).toEqual(before);
    });

    it('names every line problem once the header is right', async () => {
      const id = await tournament();
      const file = csv(
        'team,tag,seed,player,substitute',
        'Alpha,TOOLONGTAG,1,a1,false',
        'Alpha,,1,a1,maybe',
        'B,,x,b1,',
        ',,,orphan,',
        'Charlie,,1,c1,',
      );
      const p = await preview(id, 'csv', file);
      const at = (line: number) =>
        p.issues.filter((i) => i.line === line).map((i) => i.code);
      expect(at(2)).toEqual(
        expect.arrayContaining(['tag_length', 'seed_duplicate']),
      );
      // A repeated team line is the same team: its seed is said once, on line 2
      expect(at(3)).toEqual(['substitute_invalid', 'duplicate_player']);
      expect(at(4)).toEqual(
        expect.arrayContaining(['seed_invalid', 'name_length']),
      );
      expect(at(5)).toEqual(['wrong_kind']);
      expect(at(6)).toEqual(['seed_duplicate']);
      // In the order of the file
      const lines = p.issues.map((i) => i.line ?? 0);
      expect(lines).toEqual([...lines].sort((a, b) => a - b));
    });

    it('blocks the whole file for one bad line among good ones', async () => {
      const id = await tournament();
      const before = await counts();
      const file = csv('team,player', 'Alpha,a1', 'Bravo,b1', 'Charlie,x');
      const res = await apply(id, 'csv', file).expect(422);
      expect(res.body.issues).toEqual([
        expect.objectContaining({
          line: 4,
          code: 'name_length',
          field: 'player',
        }),
      ]);
      expect(await counts()).toEqual(before);
    });

    it('points at JSON problems by path', async () => {
      const id = await tournament();
      const json = JSON.stringify({
        teams: [
          { name: 'Alpha', color: 'red', players: [{ handle: 'a1' }] },
          { name: 'Alpha', players: [{ handle: 'a1' }] },
        ],
      });
      const p = await preview(id, 'json', json);
      // The unknown key, and the team and the player that come up twice
      expect(p.issues.map((i) => [i.path, i.code])).toEqual([
        ['teams[0].color', 'unknown_key'],
        ['teams[1]', 'duplicate_team'],
        ['teams[1].players[0]', 'duplicate_player'],
      ]);
      const next = await preview(
        id,
        'json',
        JSON.stringify({
          teams: [
            { name: 'Alpha', players: [{ handle: 'a1' }] },
            { name: 'alpha', players: [{ handle: 'A1' }] },
          ],
        }),
      );
      expect(next.issues.map((i) => [i.path, i.code])).toEqual([
        ['teams[1]', 'duplicate_team'],
        ['teams[1].players[0]', 'duplicate_player'],
      ]);
    });

    it('says a file that cannot be read, or is empty', async () => {
      const id = await tournament();
      expect((await preview(id, 'json', '{oops')).issues[0].code).toBe(
        'invalid_json',
      );
      expect((await preview(id, 'csv', '')).issues[0].code).toBe('file_empty');
      expect(
        (await preview(id, 'csv', 'team,player\nAlpha,"a1')).issues[0],
      ).toMatchObject({ code: 'invalid_csv', line: 2 });
    });

    it('refuses teams in a solo tournament and lone players in a team one', async () => {
      const solo = await tournament({ kind: 'player' });
      expect(
        (await preview(solo, 'csv', csv('team,player', 'Alpha,a1'))).issues[0]
          .code,
      ).toBe('wrong_kind');
      const team = await tournament();
      expect(
        (await preview(team, 'csv', csv('player', 'nova'))).issues[0].code,
      ).toBe('wrong_kind');
    });

    it('checks the roster against the starters and substitutes of the tournament', async () => {
      const id = await tournament();
      await limits(id, {
        teamMinStarters: 2,
        teamMaxStarters: 2,
        teamMaxSubstitutes: 1,
      });
      const p = await preview(
        id,
        'csv',
        csv(
          'team,player,substitute',
          'Small,s1,',
          'Bench,b1,',
          'Bench,b2,',
          'Bench,b3,true',
          'Bench,b4,true',
          'Fits,f1,',
          'Fits,f2,',
          'Fits,f3,true',
        ),
      );
      expect(p.issues.map((i) => [i.line, i.code, i.params])).toEqual([
        [2, 'roster_starters', { starters: 1, min: 2, max: 2 }],
        [3, 'roster_substitutes', { substitutes: 2, max: 1 }],
      ]);
    });

    it('refuses more entries than the places left', async () => {
      const id = await tournament();
      await limits(id, { capacity: 2 });
      const p = await preview(
        id,
        'csv',
        csv('team,player', 'Alpha,a1', 'Bravo,b1', 'Charlie,c1'),
      );
      expect(p.issues).toEqual([
        expect.objectContaining({
          line: 4,
          code: 'capacity_exceeded',
          params: { capacity: 2 },
        }),
      ]);
    });
  });

  describe('what already exists', () => {
    it('reuses a team and a player that have no account, and adds the new ones', async () => {
      const id = await tournament();
      const team = await prisma.team.create({ data: { name: 'Alpha' } });
      const known = await prisma.player.create({ data: { handle: 'A1' } });
      await prisma.teamMember.create({
        data: { teamId: team.id, playerId: known.id, joinedOn: new Date() },
      });
      const file = csv('team,seed,player', 'alpha,3,a1', 'alpha,,a2');
      const p = await preview(id, 'csv', file);
      expect(p.summary).toEqual({
        teams: { created: 0, reused: 1 },
        players: { created: 1, reused: 1 },
        registrations: { created: 1, updated: 0 },
      });
      expect(
        p.rows[0].players.map((x) => [x.handle, x.action, x.membership]),
      ).toEqual([
        ['a1', 'reuse', 'already_member'],
        ['a2', 'create', 'join'],
      ]);
      await apply(id, 'csv', file).expect(201);
      expect(await prisma.team.count()).toBe(1);
      expect(
        await prisma.teamMember.count({
          where: { teamId: team.id, leftOn: null },
        }),
      ).toBe(2);
      expect(
        (
          await prisma.registration.findFirstOrThrow({
            where: { teamId: team.id },
          })
        ).seed,
      ).toBe(3);
    });

    it('leaves alone a player with an account, and a team its captain runs', async () => {
      const id = await tournament();
      const { user } = await signedInAs(app, 'player');
      const mine = await prisma.player.create({
        data: { handle: 'Nova', userId: user.id },
      });
      const team = await prisma.team.create({
        data: { name: 'Comets', captainPlayerId: mine.id },
      });
      await prisma.teamMember.create({
        data: { teamId: team.id, playerId: mine.id, joinedOn: new Date() },
      });
      const before = await counts();
      const p = await preview(
        id,
        'csv',
        csv('team,player', 'Comets,x1', 'Other,nova'),
      );
      // Nova has an account, and she is in Comets: both are said
      expect(p.issues.map((i) => [i.line, i.code])).toEqual([
        [2, 'team_managed'],
        [3, 'player_has_account'],
        [3, 'player_in_other_team'],
      ]);
      await apply(id, 'csv', csv('team,player', 'Comets,x1')).expect(422);
      expect(await counts()).toEqual(before);
    });

    it('refuses a player who already belongs to another team', async () => {
      const id = await tournament();
      const other = await prisma.team.create({ data: { name: 'Meteors' } });
      const p1 = await prisma.player.create({ data: { handle: 'nova' } });
      await prisma.teamMember.create({
        data: { teamId: other.id, playerId: p1.id, joinedOn: new Date() },
      });
      const p = await preview(id, 'csv', csv('team,player', 'Alpha,nova'));
      expect(p.issues).toEqual([
        expect.objectContaining({
          line: 2,
          code: 'player_in_other_team',
          params: { handle: 'nova', team: 'Meteors' },
        }),
      ]);
    });

    it('updates an entry already in the tournament instead of adding it twice', async () => {
      const id = await tournament();
      await apply(
        id,
        'csv',
        csv('team,seed,player,field:country', 'Alpha,1,a1,FR'),
      ).expect(201);
      const again = csv('team,seed,player,field:city', 'Alpha,4,a1,Paris');
      const p = await preview(id, 'csv', again);
      expect(p.summary).toEqual({
        teams: { created: 0, reused: 1 },
        players: { created: 0, reused: 1 },
        registrations: { created: 0, updated: 1 },
      });
      await apply(id, 'csv', again).expect(201);
      expect(await prisma.registration.count()).toBe(1);
      const registration = await prisma.registration.findFirstOrThrow();
      expect(registration.seed).toBe(4);
      // Answers are merged: the new one is added, the old one kept
      expect(registration.customFields).toEqual({
        country: 'FR',
        city: 'Paris',
      });
    });

    it('refuses a seed another entry already holds, and an entry that was withdrawn', async () => {
      const id = await tournament();
      const held = await prisma.team.create({ data: { name: 'Held' } });
      await prisma.registration.create({
        data: { tournamentId: id, teamId: held.id, seed: 1 },
      });
      const gone = await prisma.team.create({ data: { name: 'Gone' } });
      await prisma.registration.create({
        data: { tournamentId: id, teamId: gone.id, status: 'withdrawn' },
      });
      const p = await preview(
        id,
        'csv',
        csv('team,seed,player', 'Alpha,1,a1', 'Gone,,g1'),
      );
      expect(p.issues.map((i) => [i.line, i.code])).toEqual([
        [2, 'seed_taken'],
        [3, 'entry_not_active'],
      ]);
    });

    it('keeps the places of the tournament: existing entries count', async () => {
      const id = await tournament();
      await limits(id, { capacity: 2 });
      const held = await prisma.team.create({ data: { name: 'Held' } });
      await prisma.registration.create({
        data: { tournamentId: id, teamId: held.id },
      });
      const p = await preview(
        id,
        'csv',
        csv('team,player', 'Alpha,a1', 'Bravo,b1'),
      );
      expect(p.issues.map((i) => [i.line, i.code])).toEqual([
        [3, 'capacity_exceeded'],
      ]);
    });
  });
});
