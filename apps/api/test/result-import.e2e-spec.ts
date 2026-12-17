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
  message: string;
  params?: Record<string, unknown>;
};
type Plan = {
  valid: boolean;
  issues: Issue[];
  summary: { results: number; recorded: number; corrected: number } | null;
  changes: {
    line?: number;
    label: string;
    teams: (string | null)[];
    scores: number[];
    winnerSlot: number | null;
    change: 'record' | 'correct';
    previous: { version: number; scores: number[] } | null;
    reason?: string;
  }[];
};

describe('Results import API (e2e)', () => {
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
  });
  const admin = () => as(adminCookie);

  // A tournament of four teams, seeded by name: Seed 1 to Seed 4. Round 1 is
  // Seed 1 v Seed 4 and Seed 2 v Seed 3, then the final.
  const bracketOf = async (options: { bestOf?: number } = {}) => {
    const created = await admin()
      .post('/tournaments')
      .send({ name: 'Winter Cup', game: 'Rocket League' })
      .expect(201);
    const id = created.body.id as string;
    const teams: string[] = [];
    for (let i = 1; i <= 4; i++) {
      const team = await prisma.team.create({ data: { name: `Seed ${i}` } });
      await admin()
        .post(`/tournaments/${id}/teams`)
        .send({ teamId: team.id })
        .expect(201);
      teams.push(team.id);
    }
    await admin()
      .put(`/tournaments/${id}/seeding`)
      .send({ teamIds: teams })
      .expect(200);
    await admin()
      .post(`/tournaments/${id}/bracket`)
      .send({ seeding: 'manual', bestOf: options.bestOf })
      .expect(201);
    return { id, gameId: created.body.game.id as string };
  };

  const url = (id: string, step = '') =>
    `/tournaments/${id}/import/results${step}`;
  const preview = async (id: string, format: 'csv' | 'json', content: string) =>
    (
      await admin()
        .post(url(id, '/preview'))
        .send({ format, content })
        .expect(200)
    ).body as Plan;
  const apply = (id: string, format: 'csv' | 'json', content: string) =>
    admin().post(url(id)).send({ format, content });
  const csv = (...lines: string[]) => lines.join('\n');
  const HEADER = 'round,match,score1,score2,winner,reason';
  const counts = async () => ({
    results: await prisma.matchResult.count(),
    audit: await prisma.scoreAuditLog.count(),
    outcomes: await prisma.matchOutcome.count({ where: { state: 'decided' } }),
  });
  const bracket = async (id: string) =>
    (await admin().get(`/tournaments/${id}/bracket`).expect(200)).body as {
      rounds: {
        round: number;
        matches: {
          label: string;
          state: string;
          slots: { team: { name: string } | null; winner: boolean }[];
        }[];
      }[];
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

  describe('who may import', () => {
    it.each(['/preview', ''])(
      'rejects anonymous visitors with 401 (%s)',
      async (step) => {
        await request(app.getHttpServer())
          .post(url(UNKNOWN_ID, step))
          .send({ format: 'csv', content: HEADER })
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
        const { id } = await bracketOf();
        const other = await signedInAs(app, 'admin');
        const before = await counts();
        await as(other.cookie)
          .post(url(id, step))
          .send({ format: 'csv', content: csv(HEADER, '1,1,2,0,,') })
          .expect(403);
        expect(await counts()).toEqual(before);
      },
    );

    it('refuses an unknown tournament, and one with no bracket yet', async () => {
      await admin()
        .post(url(UNKNOWN_ID))
        .send({ format: 'csv', content: HEADER })
        .expect(404);
      const empty = await admin()
        .post('/tournaments')
        .send({ name: 'Empty Cup', game: 'Rocket League' })
        .expect(201);
      await admin()
        .post(url(empty.body.id))
        .send({ format: 'csv', content: HEADER })
        .expect(409);
    });

    it('explains a bad format or a file that is too big next to the field', async () => {
      const { id } = await bracketOf();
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
    // The final comes first: it waits for the two semi-finals
    const file = csv(HEADER, '2,1,3,2,1,', '1,1,2,0,,', '1,2,1,2,2,');

    it('shows each change as it would be made, and keeps nothing', async () => {
      const { id } = await bracketOf();
      const before = await counts();
      const plan = await preview(id, 'csv', file);
      expect(plan.valid).toBe(true);
      expect(plan.summary).toEqual({ results: 3, recorded: 3, corrected: 0 });
      // In the order of the file, with the teams the bracket gives each match
      expect(
        plan.changes.map((c) => [
          c.line,
          c.teams,
          c.scores,
          c.winnerSlot,
          c.change,
        ]),
      ).toEqual([
        [2, ['Seed 1', 'Seed 3'], [3, 2], 1, 'record'],
        [3, ['Seed 1', 'Seed 4'], [2, 0], 1, 'record'],
        [4, ['Seed 2', 'Seed 3'], [1, 2], 2, 'record'],
      ]);
      expect(await counts()).toEqual(before);
    });

    it('enters every result through the normal path and moves the winners forward', async () => {
      const { id } = await bracketOf();
      const res = await apply(id, 'csv', file).expect(201);
      expect(res.body).toEqual({ results: 3, recorded: 3, corrected: 0 });

      const rounds = (await bracket(id)).rounds;
      expect(rounds[0].matches.map((m) => m.state)).toEqual([
        'decided',
        'decided',
      ]);
      expect(rounds[1].matches[0].state).toBe('decided');
      expect(
        rounds[1].matches[0].slots.map((s) => [s.team?.name, s.winner]),
      ).toEqual([
        ['Seed 1', true],
        ['Seed 3', false],
      ]);
      // Raw results, one version each, reported by the admin
      const results = await prisma.matchResult.findMany();
      expect(results).toHaveLength(3);
      expect(
        results.every((r) => r.version === 1 && r.reportedById === adminId),
      ).toBe(true);
    });

    it('writes the audit entries of a manual result, and one for the import', async () => {
      const { id } = await bracketOf();
      await apply(id, 'csv', file).expect(201);
      const log = await prisma.scoreAuditLog.findMany({
        where: { tournamentId: id },
        orderBy: { id: 'asc' },
      });
      expect(log.map((l) => l.action)).toEqual([
        'result_recorded',
        'result_recorded',
        'result_recorded',
        'results_imported',
      ]);
      expect(log.every((l) => l.actorUserId === adminId)).toBe(true);
      expect(log[3]).toMatchObject({
        matchId: null,
        newValue: { format: 'csv', results: 3, recorded: 3, corrected: 0 },
      });
      // The version of the live events is the newest entry
      expect(log[0].matchId).not.toBeNull();
    });

    it('reads a JSON file, with the rounds and the statistics by name', async () => {
      const { id, gameId } = await bracketOf();
      await admin()
        .post(`/games/${gameId}/stats`)
        .send({ name: 'Kills', type: 'number', scope: 'team' })
        .expect(201);
      const players: string[] = [];
      const team = await prisma.team.findFirstOrThrow({
        where: { name: 'Seed 1' },
      });
      for (const handle of ['nova', 'orion']) {
        const player = await prisma.player.create({ data: { handle } });
        await prisma.teamMember.create({
          data: { teamId: team.id, playerId: player.id, joinedOn: new Date() },
        });
        players.push(player.id);
      }
      await admin()
        .post(`/games/${gameId}/stats`)
        .send({ name: 'MVP', type: 'player', scope: 'round' })
        .expect(201);
      const json = JSON.stringify({
        results: [
          {
            round: 1,
            match: 1,
            scores: [2, 0],
            winner: 1,
            rounds: [
              {
                scores: [2, 0],
                stats: [
                  { stat: 'kills', slot: 1, value: 12 },
                  { stat: 'MVP', value: 'Nova' },
                ],
              },
            ],
          },
        ],
      });
      const plan = await preview(id, 'json', json);
      expect(plan.valid).toBe(true);
      await apply(id, 'json', json).expect(201);
      const saved = await prisma.roundStat.findMany({
        include: { round: true },
      });
      expect(saved).toHaveLength(2);
      expect(saved.find((s) => s.numberValue !== null)).toMatchObject({
        numberValue: 12,
        slotPosition: 1,
      });
      expect(saved.find((s) => s.playerValueId !== null)?.playerValueId).toBe(
        players[0],
      );
    });

    it('corrects a result that exists, with a reason, as a new version', async () => {
      const { id } = await bracketOf();
      await apply(id, 'csv', csv(HEADER, '1,1,2,0,,')).expect(201);
      const fix = csv(HEADER, '1,1,0,2,2,Score typed the wrong way round');
      const plan = await preview(id, 'csv', fix);
      expect(plan.summary).toEqual({ results: 1, recorded: 0, corrected: 1 });
      expect(plan.changes[0]).toMatchObject({
        change: 'correct',
        previous: { version: 1, scores: [2, 0] },
        scores: [0, 2],
        reason: 'Score typed the wrong way round',
      });
      await apply(id, 'csv', fix).expect(201);
      const versions = await prisma.matchResult.findMany({
        orderBy: { version: 'asc' },
      });
      expect(versions.map((v) => [v.version, v.reason])).toEqual([
        [1, null],
        [2, 'Score typed the wrong way round'],
      ]);
      const log = await prisma.scoreAuditLog.findMany({
        where: { action: 'result_corrected' },
      });
      expect(log).toHaveLength(1);
      expect(log[0].reason).toBe('Score typed the wrong way round');
    });

    it('is a draw in a round robin', async () => {
      const created = await admin()
        .post('/tournaments')
        .send({ name: 'League', game: 'Rocket League' })
        .expect(201);
      const id = created.body.id as string;
      for (const name of ['A', 'B', 'C']) {
        const team = await prisma.team.create({ data: { name } });
        await admin()
          .post(`/tournaments/${id}/teams`)
          .send({ teamId: team.id })
          .expect(201);
      }
      await admin()
        .post(`/tournaments/${id}/bracket`)
        .send({ seeding: 'auto', format: 'round_robin' })
        .expect(201);
      const first = await prisma.match.findFirstOrThrow({
        where: { stage: { tournamentId: id } },
        orderBy: [{ bracketRound: 'asc' }, { position: 'asc' }],
      });
      const plan = await preview(
        id,
        'csv',
        csv(HEADER, `${first.bracketRound},${first.position},1,1,draw,`),
      );
      expect(plan.valid).toBe(true);
      expect(plan.changes[0].winnerSlot).toBeNull();
    });
  });

  describe('a file with problems', () => {
    it('reports each one on its line, and keeps nothing, even of the good lines', async () => {
      const { id } = await bracketOf();
      const before = await counts();
      const file = csv(
        HEADER,
        '1,1,2,0,,',
        '1,2,1,2,1,',
        '1,2,3,0,,',
        '5,1,1,0,,',
        '1,1,2,0,,',
      );
      const plan = await preview(id, 'csv', file);
      expect(plan.valid).toBe(false);
      expect(plan.changes).toEqual([]);
      expect(plan.summary).toBeNull();
      expect(plan.issues.map((i) => [i.line, i.code, i.field])).toEqual([
        [3, 'rejected', 'winner'],
        [4, 'duplicate_row', undefined],
        [5, 'unknown_match', undefined],
        [6, 'duplicate_row', undefined],
      ]);
      const res = await apply(id, 'csv', file).expect(422);
      expect(res.body.issues).toEqual(plan.issues);
      expect(res.body.message).toMatch(/nothing was imported/);
      expect(await counts()).toEqual(before);
      expect(
        (await bracket(id)).rounds[0].matches.map((m) => m.state),
      ).not.toContain('decided');
    });

    it('says the winner is not the higher score, in the words of the normal path', async () => {
      const { id } = await bracketOf();
      const plan = await preview(id, 'csv', csv(HEADER, '1,1,2,0,2,'));
      expect(plan.issues).toEqual([
        expect.objectContaining({
          line: 2,
          code: 'rejected',
          field: 'winner',
          message: 'winnerSlot must be the slot with the higher score',
        }),
      ]);
    });

    it('refuses a tie that decides nothing', async () => {
      const { id } = await bracketOf();
      const plan = await preview(id, 'csv', csv(HEADER, '1,1,1,1,,'));
      expect(plan.issues[0]).toMatchObject({
        code: 'rejected',
        message: expect.stringMatching(/cannot end in a tie/),
      });
    });

    it('refuses a match whose teams are not known: nothing feeds it', async () => {
      const { id } = await bracketOf();
      const plan = await preview(id, 'csv', csv(HEADER, '2,1,2,0,,'));
      expect(plan.issues).toEqual([
        expect.objectContaining({
          line: 2,
          code: 'not_ready',
          message: expect.stringMatching(/cannot be played yet/),
        }),
      ]);
    });

    it('refuses a result that exists without a reason, and the same result again', async () => {
      const { id } = await bracketOf();
      await apply(id, 'csv', csv(HEADER, '1,1,2,0,,')).expect(201);
      const before = await counts();
      const again = await preview(id, 'csv', csv(HEADER, '1,1,2,0,,'));
      expect(again.issues[0]).toMatchObject({
        line: 2,
        code: 'unchanged',
        params: { version: 1 },
      });
      const silent = await preview(id, 'csv', csv(HEADER, '1,1,0,2,2,'));
      expect(silent.issues[0]).toMatchObject({
        line: 2,
        code: 'rejected',
        field: 'reason',
      });
      await apply(id, 'csv', csv(HEADER, '1,1,0,2,2,')).expect(422);
      expect(await counts()).toEqual(before);
    });

    it('names an unknown statistic or player, by path', async () => {
      const { id } = await bracketOf();
      const unknownStat = JSON.stringify({
        results: [
          {
            round: 1,
            match: 1,
            scores: [1, 0],
            rounds: [
              { scores: [1, 0], stats: [{ stat: 'Goals', slot: 1, value: 1 }] },
            ],
          },
        ],
      });
      expect((await preview(id, 'json', unknownStat)).issues[0]).toMatchObject({
        path: 'results[0].rounds[0].stats[0]',
        code: 'unknown_stat',
      });
    });

    it('says a file that cannot be read, or is empty', async () => {
      const { id } = await bracketOf();
      expect((await preview(id, 'json', '{oops')).issues[0].code).toBe(
        'invalid_json',
      );
      expect((await preview(id, 'csv', '')).issues[0].code).toBe('file_empty');
      expect(
        (await preview(id, 'csv', 'round,match\n1,1')).issues.map((i) => [
          i.line,
          i.code,
          i.field,
        ]),
      ).toEqual([
        [1, 'missing_column', 'score1'],
        [1, 'missing_column', 'score2'],
      ]);
    });

    it('does not enter results for an FFA lobby: placements are their own', async () => {
      const created = await admin()
        .post('/tournaments')
        .send({ name: 'Lobby Cup', game: 'Rocket League' })
        .expect(201);
      const id = created.body.id as string;
      for (const name of ['A', 'B', 'C', 'D']) {
        const team = await prisma.team.create({ data: { name } });
        await admin()
          .post(`/tournaments/${id}/teams`)
          .send({ teamId: team.id })
          .expect(201);
      }
      await admin()
        .post(`/tournaments/${id}/bracket`)
        .send({ seeding: 'auto', format: 'ffa', lobbySize: 4, rounds: 1 })
        .expect(201);
      const lobby = await prisma.match.findFirst({
        where: { stage: { tournamentId: id } },
      });
      expect(lobby).not.toBeNull();
      if (!lobby) return;
      const plan = await preview(
        id,
        'csv',
        csv(HEADER, `${lobby.bracketRound},${lobby.position},1,0,,`),
      );
      expect(plan.valid).toBe(false);
      expect(plan.issues[0].code).toBe('rejected');
    });
  });
});
