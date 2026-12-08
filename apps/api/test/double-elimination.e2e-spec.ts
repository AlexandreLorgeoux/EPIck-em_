import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { BracketRecomputeService } from '../src/tournaments/bracket-recompute.service.js';
import { createTestApp, resetDatabase, signedInAs } from './test-app.js';

type Ref = { id: string; label: string } | null;
type Slot = {
  state: string;
  team: { id: string; name: string } | null;
  from: { kind: string; match: Ref } | null;
};
type Match = {
  id: string;
  label: string;
  bestOf: number;
  state: string;
  winnerTo: Ref;
  loserTo: Ref;
  slots: Slot[];
};
type Round = { bracket: string; round: number; matches: Match[] };
type Bracket = { stage: { format: string }; rounds: Round[] };

// Ticket #75: double elimination, in the same engine as single elimination
describe('Double elimination (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let admin: string;

  const server = () => app.getHttpServer();
  const as = (cookie: string) => ({
    get: (url: string) => request(server()).get(url).set('Cookie', cookie),
    post: (url: string) => request(server()).post(url).set('Cookie', cookie),
    put: (url: string) => request(server()).put(url).set('Cookie', cookie),
  });

  // A draft tournament with `teams` teams seeded in order
  const draft = async (teams: number) => {
    const t = (
      await as(admin)
        .post('/tournaments')
        .send({ name: 'Winter Cup', game: 'Rocket League' })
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
        .send({ seeding: 'manual', format: 'double_elim', ...options })
        .expect(201)
    ).body as Bracket;
    return { ...t, bracket };
  };

  const matchNamed = (bracket: Bracket, label: string) =>
    bracket.rounds.flatMap((r) => r.matches).find((m) => m.label === label)!;

  const enter = (
    matchId: string,
    scores: number[],
    winnerSlot: number,
    reason?: string,
  ) =>
    as(admin)
      .post(`/matches/${matchId}/result`)
      .send({ scores, winnerSlot, reason })
      .expect(201)
      .then((res) => res.body as Bracket);

  const teamsOf = (match: Match) => match.slots.map((s) => s.team?.name);

  // 4 teams: Match 1 Seed 1-Seed 4, Match 2 Seed 2-Seed 3, Match 3 the
  // winners final, Match 4 and 5 the losers bracket, Match 6 the grand
  // final and Match 7 its reset. Plays up to the grand final: Seed 1 and
  // Seed 2 win their matches, Seed 2 wins the losers bracket.
  const upToGrandFinal = async (id: string) => {
    let bracket = (await as(admin).get(`/tournaments/${id}/bracket`)).body;
    for (const [label, scores, winner] of [
      ['Match 1', [3, 0], 1],
      ['Match 2', [3, 0], 1],
      ['Match 3', [3, 0], 1],
      ['Match 4', [3, 0], 1],
      ['Match 5', [0, 3], 2],
    ] as const) {
      bracket = await enter(matchNamed(bracket, label).id, [...scores], winner);
    }
    return bracket as Bracket;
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
    it('builds the winners bracket, the losers bracket and the grand final', async () => {
      const { bracket } = await generate(4);
      expect(bracket.stage.format).toBe('double_elim');
      expect(bracket.rounds.map((r) => [r.bracket, r.round])).toEqual([
        ['winners', 1],
        ['winners', 2],
        ['losers', 1],
        ['losers', 2],
        ['grand_final', 1],
        ['grand_final', 2],
      ]);
      const match1 = matchNamed(bracket, 'Match 1');
      expect(match1.winnerTo?.label).toBe('Match 3');
      expect(match1.loserTo?.label).toBe('Match 4');
      const match4 = matchNamed(bracket, 'Match 4');
      expect(
        match4.slots.map((s) => [s.from?.kind, s.from?.match?.label]),
      ).toEqual([
        ['loser', 'Match 1'],
        ['loser', 'Match 2'],
      ]);
      // The winners final sends its loser to the losers final
      expect(matchNamed(bracket, 'Match 3').loserTo?.label).toBe('Match 5');
    });

    it('plans no reset when the stage does not want one', async () => {
      const { id, bracket } = await generate(4, { grandFinalReset: false });
      expect(
        bracket.rounds.filter((r) => r.bracket === 'grand_final'),
      ).toHaveLength(1);
      const stage = await prisma.stage.findFirstOrThrow({
        where: { tournamentId: id },
      });
      expect(stage.params).toEqual({ grandFinalReset: false });
    });

    it('leaves no losers bracket match without an opponent with 5 teams', async () => {
      const { bracket } = await generate(5, { grandFinalReset: false });
      const losers = bracket.rounds
        .filter((r) => r.bracket === 'losers')
        .flatMap((r) => r.matches);
      expect(losers.length).toBeGreaterThan(0);
      for (const match of losers) {
        expect(match.slots.every((s) => s.state !== 'bye')).toBe(true);
      }
    });

    it('explains a wrong format, reset or best-of, field by field', async () => {
      const { id } = await draft(4);
      const res = await as(admin)
        .post(`/tournaments/${id}/bracket`)
        .send({
          seeding: 'manual',
          format: 'triple_elim',
          grandFinalReset: 'yes',
          bestOf: 2,
        })
        .expect(400);
      expect(res.body.errors).toEqual({
        format: [
          'format must be single_elim, double_elim, round_robin, swiss or ffa',
        ],
        grandFinalReset: ['grandFinalReset must be true or false'],
        bestOf: ['bestOf must be 1, 3 or 5'],
      });
    });
  });

  describe('playing it', () => {
    it('sends the loser of a winners bracket match to the losers bracket', async () => {
      const { bracket } = await generate(4);
      const after = await enter(matchNamed(bracket, 'Match 1').id, [3, 1], 1);
      expect(teamsOf(matchNamed(after, 'Match 3'))[0]).toBe('Seed 1');
      expect(teamsOf(matchNamed(after, 'Match 4'))[0]).toBe('Seed 4');
    });

    it('skips the reset when the winners bracket side wins the grand final', async () => {
      const { id } = await generate(4);
      const before = await upToGrandFinal(id);
      const grandFinal = matchNamed(before, 'Match 6');
      expect(teamsOf(grandFinal)).toEqual(['Seed 1', 'Seed 2']);

      const after = await enter(grandFinal.id, [3, 1], 1);
      const reset = matchNamed(after, 'Match 7');
      expect(reset.state).toBe('skipped');
      // Nothing left to play: the tournament is finished
      const tournament = await as(admin).get(`/tournaments/${id}`).expect(200);
      expect(tournament.body.status).toBe('finished');
      const res = await as(admin)
        .post(`/matches/${reset.id}/result`)
        .send({ scores: [3, 1], winnerSlot: 1 })
        .expect(409);
      expect(res.body.message).toBe(
        'Match 7 is not played: the winners bracket side won the grand final',
      );
    });

    it('plays the reset when the losers bracket side wins, and cancels its predictions if a correction removes it', async () => {
      const { id, teamIds } = await generate(4);
      const before = await upToGrandFinal(id);
      const grandFinal = matchNamed(before, 'Match 6');
      const withReset = await enter(grandFinal.id, [1, 3], 2);
      const reset = matchNamed(withReset, 'Match 7');
      expect(reset.state).toBe('pending');
      expect(teamsOf(reset)).toEqual(['Seed 1', 'Seed 2']);

      const { cookie } = await signedInAs(app, 'user');
      await as(cookie)
        .post('/predictions')
        .send({ matchId: reset.id, teamId: teamIds[1] })
        .expect(201);

      // Seed 1 had in fact won the grand final: no reset any more
      const corrected = await enter(grandFinal.id, [3, 1], 1, 'Wrong winner');
      expect(matchNamed(corrected, 'Match 7').state).toBe('skipped');
      const prediction = await prisma.prediction.findFirstOrThrow({
        where: { matchId: reset.id },
      });
      expect(prediction).toMatchObject({ status: 'cancelled', points: 0 });
    });

    it('scores the grand final as the latest round', async () => {
      const { id, teamIds } = await generate(4);
      const before = await upToGrandFinal(id);
      const grandFinal = matchNamed(before, 'Match 6');
      const { cookie } = await signedInAs(app, 'user');
      await as(cookie)
        .post('/predictions')
        .send({ matchId: grandFinal.id, teamId: teamIds[0] })
        .expect(201);
      await enter(grandFinal.id, [3, 1], 1);
      // 2 winners rounds, so the grand final counts as round 3: 3 + 2 × 1
      const prediction = await prisma.prediction.findFirstOrThrow({
        where: { matchId: grandFinal.id },
      });
      expect(prediction).toMatchObject({ status: 'correct', points: 5 });
    });

    it('counts a forfeit like a result: the winner goes up, the loser drops', async () => {
      const { id, bracket } = await generate(4);
      const match1 = matchNamed(bracket, 'Match 1');
      const slots = await prisma.matchSlot.findMany({
        where: { matchId: match1.id },
        include: { assignment: true },
        orderBy: { position: 'asc' },
      });
      // Seed 1 does not show up: Seed 4 wins by forfeit, without a score
      await prisma.matchResult.create({
        data: {
          matchId: match1.id,
          version: 1,
          outcomeKind: 'forfeit',
          declaredWinnerSlot: 2,
          entrants: {
            create: slots.map((s) => ({
              slotPosition: s.position,
              registrationId: s.assignment!.registrationId!,
            })),
          },
        },
      });
      await prisma.$transaction((tx) =>
        app.get(BracketRecomputeService).recompute(tx, id),
      );
      const after = (await as(admin).get(`/tournaments/${id}/bracket`))
        .body as Bracket;
      expect(teamsOf(matchNamed(after, 'Match 3'))[0]).toBe('Seed 4');
      expect(teamsOf(matchNamed(after, 'Match 4'))[0]).toBe('Seed 1');
    });

    it('ends in the same state as a full recalculation after corrections', async () => {
      const { id } = await generate(4);
      await upToGrandFinal(id);
      let bracket = (await as(admin).get(`/tournaments/${id}/bracket`))
        .body as Bracket;
      // Seed 4 had won Match 1: Seed 1 drops to the losers bracket
      bracket = await enter(
        matchNamed(bracket, 'Match 1').id,
        [0, 3],
        2,
        'Wrong winner',
      );
      expect(matchNamed(bracket, 'Match 3').state).toBe('stale');
      expect(teamsOf(matchNamed(bracket, 'Match 4'))[0]).toBe('Seed 1');

      const ofTournament = { match: { stage: { tournamentId: id } } };
      const derived = async () => ({
        outcomes: await prisma.matchOutcome.findMany({
          where: ofTournament,
          orderBy: { matchId: 'asc' },
          select: {
            matchId: true,
            state: true,
            resultId: true,
            winnerRegistrationId: true,
            loserRegistrationId: true,
          },
        }),
        slots: await prisma.slotAssignment.findMany({
          where: { matchSlot: ofTournament },
          orderBy: { matchSlotId: 'asc' },
          select: { matchSlotId: true, registrationId: true, state: true },
        }),
      });
      const incremental = await derived();
      await prisma.$transaction((tx) =>
        app.get(BracketRecomputeService).rebuild(tx, id),
      );
      expect(await derived()).toEqual(incremental);
    });
  });

  describe('best-of per round', () => {
    it('sets the best-of of every match at generation', async () => {
      const { bracket } = await generate(4, { bestOf: 3 });
      const all = bracket.rounds.flatMap((r) => r.matches);
      expect(all.every((m) => m.bestOf === 3)).toBe(true);
    });

    it('takes games won for a best-of, and explains a wrong score', async () => {
      const { bracket } = await generate(4, { bestOf: 3 });
      const match1 = matchNamed(bracket, 'Match 1');
      const res = await as(admin)
        .post(`/matches/${match1.id}/result`)
        .send({ scores: [3, 1], winnerSlot: 1 })
        .expect(400);
      expect(res.body.errors).toEqual({
        scores: [
          'Match 1 is a best of 3: enter the games won, the winner has 2',
        ],
      });
      await enter(match1.id, [2, 1], 1);
    });

    it('changes the best-of of one round and logs it', async () => {
      const { id } = await generate(4);
      const bracket = (
        await as(admin)
          .put(`/tournaments/${id}/bracket/best-of`)
          .send({ bracket: 'grand_final', round: 1, bestOf: 5 })
          .expect(200)
      ).body as Bracket;
      expect(matchNamed(bracket, 'Match 6').bestOf).toBe(5);
      expect(matchNamed(bracket, 'Match 7').bestOf).toBe(1);
      const entry = await prisma.scoreAuditLog.findFirstOrThrow({
        where: { action: 'best_of_changed' },
      });
      expect(entry).toMatchObject({
        tournamentId: id,
        oldValue: { bracket: 'grand_final', round: 1, bestOf: [1] },
        newValue: { bracket: 'grand_final', round: 1, bestOf: 5 },
      });
    });

    it('refuses to change a round already played, or one that does not exist', async () => {
      const { id, bracket } = await generate(4);
      await enter(matchNamed(bracket, 'Match 1').id, [3, 1], 1);
      const played = await as(admin)
        .put(`/tournaments/${id}/bracket/best-of`)
        .send({ bracket: 'winners', round: 1, bestOf: 3 })
        .expect(409);
      expect(played.body.message).toBe(
        'A match of this round is played: its best-of can no longer change',
      );
      await as(admin)
        .put(`/tournaments/${id}/bracket/best-of`)
        .send({ bracket: 'losers', round: 9, bestOf: 3 })
        .expect(404);
    });

    it('lets only admins change it', async () => {
      const { id } = await generate(4);
      const body = { bracket: 'winners', round: 1, bestOf: 3 };
      await request(server())
        .put(`/tournaments/${id}/bracket/best-of`)
        .send(body)
        .expect(401);
      const { cookie } = await signedInAs(app, 'user');
      await as(cookie)
        .put(`/tournaments/${id}/bracket/best-of`)
        .send(body)
        .expect(403);
    });
  });
});
