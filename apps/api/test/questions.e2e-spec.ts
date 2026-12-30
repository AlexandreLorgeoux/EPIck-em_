import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestApp, resetDatabase, signedInAs } from './test-app.js';

const UNKNOWN_ID = '0190a7c0-0000-7000-8000-000000000000';
const HOUR = 3_600_000;

type Option = { id: string; label: string };
type Question = {
  id: string;
  prompt: string;
  points: number;
  picks: number;
  options: Option[];
  locksAt: string | null;
  lock: { reason: string | null; at: string | null };
  answered: boolean;
  cancelledReason: string | null;
};
type Offers = {
  hasBracket: boolean;
  templates: {
    template: string;
    participants: { id: string; name: string }[];
    stats: { id: string; name: string }[];
  }[];
};
type Bracket = { rounds: { round: number; matches: { id: string }[] }[] };

describe("Pick'em questions API (e2e)", () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let owner: Awaited<ReturnType<typeof signedInAs>>;
  let fan: string;

  const server = () => app.getHttpServer();
  const as = (cookie: string) => ({
    get: (url: string) => request(server()).get(url).set('Cookie', cookie),
    post: (url: string) => request(server()).post(url).set('Cookie', cookie),
    put: (url: string) => request(server()).put(url).set('Cookie', cookie),
    patch: (url: string) => request(server()).patch(url).set('Cookie', cookie),
    delete: (url: string) =>
      request(server()).delete(url).set('Cookie', cookie),
  });
  const admin = () => as(owner.cookie);

  // A tournament of `count` teams "Seed n"; its bracket too, unless null
  const tournament = async (count = 4, bracket: object | null = {}) => {
    const t = (
      await admin()
        .post('/tournaments')
        .send({ name: 'Winter Cup', game: 'Rocket League' })
        .expect(201)
    ).body as { id: string; slug: string; game: { id: string } };
    for (let i = 1; i <= count; i++) {
      const team = await prisma.team.create({ data: { name: `Seed ${i}` } });
      await admin()
        .post(`/tournaments/${t.id}/teams`)
        .send({ teamId: team.id })
        .expect(201);
    }
    if (!bracket) return { ...t, matches: [] as { id: string }[] };
    const generated = (
      await admin()
        .post(`/tournaments/${t.id}/bracket`)
        .send({ seeding: 'auto', ...bracket })
        .expect(201)
    ).body as Bracket;
    return { ...t, matches: generated.rounds.flatMap((r) => r.matches) };
  };

  const offers = async (id: string) =>
    (await admin().get(`/tournaments/${id}/question-templates`).expect(200))
      .body as Offers;
  const codes = async (id: string) =>
    (await offers(id)).templates.map((t) => t.template);
  const ask = (id: string, body: object) =>
    admin()
      .post(`/tournaments/${id}/questions`)
      .send({ points: 5, ...body });
  const asked = async (id: string, body: object) =>
    (await ask(id, body).expect(201)).body as Question;
  const answer = (cookie: string, question: Question, ...picks: number[]) =>
    as(cookie)
      .put(`/questions/${question.id}/answer`)
      .send({ optionIds: picks.map((i) => question.options[i].id) });
  const start = (matchId: string, inMs: number) =>
    prisma.match.update({
      where: { id: matchId },
      data: { scheduledAt: new Date(Date.now() + inMs) },
    });

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    owner = await signedInAs(app, 'admin');
    fan = (await signedInAs(app, 'user')).cookie;
  });

  afterAll(async () => {
    await app.close();
  });

  describe('permissions', () => {
    it('keeps the builder to admins, and answers to signed-in users', async () => {
      const { id } = await tournament();
      const question = await asked(id, { template: 'tournament_winner' });
      for (const cookie of [fan, (await signedInAs(app, 'player')).cookie]) {
        await as(cookie)
          .get(`/tournaments/${id}/question-templates`)
          .expect(403);
        await as(cookie).post(`/tournaments/${id}/questions`).expect(403);
        await as(cookie).patch(`/questions/${question.id}`).expect(403);
        await as(cookie).delete(`/questions/${question.id}`).expect(403);
        await as(cookie).post(`/questions/${question.id}/cancel`).expect(403);
      }
      await request(server())
        .put(`/questions/${question.id}/answer`)
        .expect(401);
      await request(server()).get('/me/answers').expect(401);
      // Visitors read the questions
      const list = await request(server())
        .get(`/tournaments/${id}/questions`)
        .expect(200);
      expect(list.body).toHaveLength(1);
    });

    it('refuses an admin answering on a tournament they run', async () => {
      const { id } = await tournament();
      const question = await asked(id, { template: 'tournament_winner' });
      const refused = await answer(owner.cookie, question, 0).expect(403);
      expect(refused.body.message).toBe(
        'An admin cannot predict on a tournament they run',
      );
      const other = await signedInAs(app, 'admin');
      await answer(other.cookie, question, 0).expect(200);
    });
  });

  describe('templates offered', () => {
    it('offers nothing before the bracket exists', async () => {
      const { id } = await tournament(4, null);
      expect(await offers(id)).toEqual({ hasBracket: false, templates: [] });
      const refused = await ask(id, {
        template: 'tournament_winner',
      }).expect(400);
      expect(refused.body.errors).toEqual({
        template: ['template cannot be resolved by this tournament'],
      });
    });

    it('offers a question on the last round only with matches of several', async () => {
      const single = await tournament(4);
      expect(await codes(single.id)).toEqual([
        'tournament_winner',
        'finalists',
        'final_place',
      ]);
      await ask(single.id, { template: 'last_round_matches' }).expect(400);
      const long = await tournament(4, { bestOf: 3 });
      expect(await codes(long.id)).toContain('last_round_matches');
      const question = await asked(long.id, {
        template: 'last_round_matches',
      });
      expect(question.options.map((o) => o.label)).toEqual([
        '0',
        '1',
        '2',
        '3 ou plus',
      ]);
    });

    it('offers neither winner nor place for groups without a final', async () => {
      const { id } = await tournament(4, {
        format: 'round_robin',
        groups: 2,
      });
      expect(await codes(id)).toEqual([]);
    });

    it('offers a statistic only if the game and the source provide it', async () => {
      const { id, game } = await tournament();
      const add = async (body: object) =>
        (await admin().post(`/games/${game.id}/stats`).send(body).expect(201))
          .body as { stats: { id: string; name: string }[] };
      await add({ name: 'Buts', type: 'number', scope: 'team' });
      expect(await codes(id)).not.toContain('most_chosen_stat');

      const { stats } = await add({
        name: 'Personnage',
        type: 'choice',
        scope: 'player',
        options: ['Renard', 'Ours'],
      });
      const stat = stats.find((s) => s.name === 'Personnage')!;
      const offer = (await offers(id)).templates.at(-1)!;
      expect(offer).toMatchObject({
        template: 'most_chosen_stat',
        stats: [{ id: stat.id, name: 'Personnage' }],
      });
      const number = stats.find((s) => s.name === 'Buts')!;
      await ask(id, {
        template: 'most_chosen_stat',
        statId: number.id,
      }).expect(400);
      const question = await asked(id, {
        template: 'most_chosen_stat',
        statId: stat.id,
      });
      expect(question.prompt).toContain('Personnage');
      expect(question.options.map((o) => o.label)).toEqual(['Renard', 'Ours']);
      // The question needs it: hidden at most
      await admin().delete(`/games/${game.id}/stats/${stat.id}`).expect(409);

      await prisma.tournament.update({
        where: { id },
        data: { origin: 'imported' },
      });
      expect(await codes(id)).not.toContain('most_chosen_stat');
    });

    it('stops offering a question once its first match has started', async () => {
      const { id, matches } = await tournament();
      await start(matches[0].id, -1000);
      const { templates } = await offers(id);
      // The two teams of the other match have not played
      expect(templates.map((t) => t.template)).toEqual(['final_place']);
      expect(templates[0].participants).toHaveLength(2);
      await ask(id, { template: 'tournament_winner' }).expect(409);
    });
  });

  describe('build', () => {
    it('asks for the place of a team', async () => {
      const { id } = await tournament(6);
      const [team] = (await offers(id)).templates.find(
        (t) => t.template === 'final_place',
      )!.participants;
      const question = await asked(id, {
        template: 'final_place',
        participantId: team.id,
      });
      expect(question).toMatchObject({
        prompt: `À quelle place va finir ${team.name} ?`,
        points: 5,
        picks: 1,
        answered: false,
      });
      expect(question.options.map((o) => o.label)).toEqual([
        '1re place',
        '2e place',
        '3e à 4e place',
        '5e à 6e place',
      ]);
      const twice = await ask(id, {
        template: 'final_place',
        participantId: team.id,
      }).expect(409);
      expect(twice.body.message).toBe('This question is already asked');
    });

    it('explains a wrong question', async () => {
      const { id } = await tournament();
      const errors = async (body: object) =>
        (await ask(id, body).expect(400)).body.errors as object;
      expect(await errors({ template: 'final_place', points: 0 })).toEqual({
        points: ['points must be between 1 and 100'],
      });
      expect(await errors({ template: 'final_place' })).toEqual({
        participantId: ['participantId is required'],
      });
      expect(
        await errors({ template: 'final_place', participantId: UNKNOWN_ID }),
      ).toEqual({
        participantId: [
          'participantId must be a participant of this tournament',
        ],
      });
      expect(
        await errors({ template: 'finalists', statId: UNKNOWN_ID }),
      ).toEqual({ statId: ['statId is not used by this template'] });
    });

    it('locks at the first match by default, or earlier if asked', async () => {
      const { id, matches } = await tournament();
      const question = await asked(id, { template: 'tournament_winner' });
      expect(question.lock).toEqual({ reason: null, at: null });
      const first = await start(matches[1].id, 2 * HOUR);
      const read = async () =>
        (
          (await admin().get(`/tournaments/${id}/questions`).expect(200))
            .body as Question[]
        )[0];
      expect((await read()).lock.at).toBe(first.scheduledAt!.toISOString());

      const patch = (body: object) =>
        admin().patch(`/questions/${question.id}`).send(body);
      const late = await patch({
        locksAt: new Date(Date.now() + 3 * HOUR).toISOString(),
      }).expect(400);
      expect(late.body.errors).toEqual({
        locksAt: [
          'locksAt must not be after the start of the first match concerned',
        ],
      });
      await patch({
        locksAt: new Date(Date.now() - HOUR).toISOString(),
      }).expect(400);
      const locksAt = new Date(Date.now() + HOUR).toISOString();
      const saved = await patch({ locksAt, points: 8 }).expect(200);
      expect(saved.body).toMatchObject({
        points: 8,
        lock: { reason: null, at: locksAt },
      });
      const back = await patch({ locksAt: null }).expect(200);
      expect(back.body).toMatchObject({ points: 8, locksAt: null });
    });

    it('freezes an answered question, except to cancel it', async () => {
      const { id } = await tournament();
      const question = await asked(id, { template: 'tournament_winner' });
      await answer(fan, question, 0).expect(200);
      const change = await admin()
        .patch(`/questions/${question.id}`)
        .send({ points: 50 })
        .expect(409);
      expect(change.body.message).toBe(
        'This question has answers: it can only be cancelled',
      );
      await admin().delete(`/questions/${question.id}`).expect(409);
      // The database refuses too
      await expect(
        prisma.question.update({
          where: { id: question.id },
          data: { points: 50 },
        }),
      ).rejects.toThrow('it can only be cancelled');

      await admin()
        .post(`/questions/${question.id}/cancel`)
        .send({})
        .expect(400);
      const cancelled = await admin()
        .post(`/questions/${question.id}/cancel`)
        .send({ reason: 'Question en double' })
        .expect(200);
      expect(cancelled.body).toMatchObject({
        lock: { reason: 'cancelled' },
        cancelledReason: 'Question en double',
      });
      await admin()
        .post(`/questions/${question.id}/cancel`)
        .send({ reason: 'Encore' })
        .expect(409);
      const refused = await answer(fan, question, 1).expect(409);
      expect(refused.body.reason).toBe('cancelled');
      // It can be asked again
      await asked(id, { template: 'tournament_winner' });
    });

    it('deletes a question nobody answered', async () => {
      const { id } = await tournament();
      const question = await asked(id, { template: 'tournament_winner' });
      await admin().delete(`/questions/${question.id}`).expect(204);
      await admin().delete(`/questions/${question.id}`).expect(404);
      expect(await prisma.questionOption.count()).toBe(0);
    });
  });

  describe('answers', () => {
    it('keeps every version, and shows the last one', async () => {
      const { id, slug } = await tournament();
      const question = await asked(id, { template: 'finalists' });
      expect(question.picks).toBe(2);
      await answer(fan, question, 0, 1).expect(200);
      const changed = await answer(fan, question, 3, 1).expect(200);
      const options = [question.options[1].id, question.options[3].id];
      expect(changed.body.optionIds).toEqual(options);

      const mine = await as(fan)
        .get(`/me/answers?tournament=${slug}`)
        .expect(200);
      expect(mine.body).toHaveLength(1);
      expect(mine.body[0]).toMatchObject({
        tournament: { id, slug },
        question: { id: question.id, answered: true },
        optionIds: options,
      });
      expect(await prisma.answer.count()).toBe(2);
      await expect(prisma.answer.deleteMany()).rejects.toThrow('append-only');
      await expect(prisma.answerChoice.deleteMany()).rejects.toThrow(
        'append-only',
      );
      // Nobody else sees them
      const other = await signedInAs(app, 'user');
      expect((await as(other.cookie).get('/me/answers')).body).toEqual([]);
    });

    it('checks the options', async () => {
      const { id } = await tournament();
      const finalists = await asked(id, { template: 'finalists' });
      const winner = await asked(id, { template: 'tournament_winner' });
      const errors = async (optionIds: unknown) =>
        (
          await as(fan)
            .put(`/questions/${finalists.id}/answer`)
            .send({ optionIds })
            .expect(400)
        ).body.errors as object;
      const [a, b] = finalists.options;
      expect(await errors([a.id])).toEqual({
        optionIds: ['optionIds must have exactly 2 option(s)'],
      });
      expect(await errors([a.id, a.id])).toEqual({
        optionIds: ['optionIds must be different options'],
      });
      expect(await errors([b.id, winner.options[0].id])).toEqual({
        optionIds: ['optionIds must be options of this question'],
      });
      await as(fan)
        .put(`/questions/${UNKNOWN_ID}/answer`)
        .send({ optionIds: [a.id] })
        .expect(404);
    });

    it('refuses a late answer, by the server clock', async () => {
      const { id, matches } = await tournament();
      const question = await asked(id, { template: 'tournament_winner' });
      await answer(fan, question, 0).expect(200);
      await start(matches[0].id, -1000);
      const late = await answer(fan, question, 1).expect(409);
      expect(late.body).toMatchObject({
        code: 'question_locked',
        reason: 'started',
      });
      const mine = await as(fan).get('/me/answers').expect(200);
      expect(mine.body[0]).toMatchObject({
        optionIds: [question.options[0].id],
        question: { lock: { reason: 'started' } },
      });
    });

    it('refuses an answer after the chosen lock, or after a result', async () => {
      const { id, matches } = await tournament();
      const winner = await asked(id, { template: 'tournament_winner' });
      const finalists = await asked(id, { template: 'finalists' });
      await prisma.question.update({
        where: { id: winner.id },
        data: { locksAt: new Date(Date.now() - 1000) },
      });
      expect((await answer(fan, winner, 0).expect(409)).body.reason).toBe(
        'closed',
      );
      await admin()
        .post(`/matches/${matches[0].id}/result`)
        .send({ scores: [2, 0], winnerSlot: 1 })
        .expect(201);
      expect((await answer(fan, finalists, 0, 1).expect(409)).body.reason).toBe(
        'played',
      );
    });
  });
});
