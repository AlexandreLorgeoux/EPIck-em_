import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { BracketRecomputeService } from '../src/tournaments/bracket-recompute.service.js';
import { createTestApp, resetDatabase, signedInAs } from './test-app.js';

type Team = { id: string; name: string } | null;
type From =
  | { kind: 'winner' | 'loser'; match: { id: string; label: string } }
  | {
      kind: 'rank';
      stage: { position: number; name: string };
      group: string | null;
      rank: number;
    }
  | null;
type Match = {
  id: string;
  label: string;
  state: string;
  slots: { state: string; team: Team; from: From }[];
};
type Bracket = {
  stage: { position: number; name: string; format: string };
  stages: { position: number; name: string; format: string; state: string }[];
  rounds: { bracket: string; round: number; matches: Match[] }[];
  groups: {
    name: string;
    qualifying: number[];
    standings: { rank: number; team: Team }[];
  }[];
};

// Ticket #79: a group stage then a final bracket fed by its standings
describe('Stage chaining (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let admin: string;

  const server = () => app.getHttpServer();
  const as = (cookie: string) => ({
    get: (url: string) => request(server()).get(url).set('Cookie', cookie),
    post: (url: string) => request(server()).post(url).set('Cookie', cookie),
  });

  // A draft with `teams` teams seeded in order, "Seed 1" the best
  const draft = async (teams: number) => {
    const t = (
      await as(admin)
        .post('/tournaments')
        .send({ name: 'Coupe', game: 'Rocket League' })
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
    return t.id;
  };

  // 8 teams in 2 groups by snake: A is seeds 1, 4, 5, 8 and B 2, 3, 6, 7
  const groupsThenFinal = async (finalStage: object, teams = 8) => {
    const id = await draft(teams);
    const bracket = (
      await as(admin)
        .post(`/tournaments/${id}/bracket`)
        .send({
          seeding: 'manual',
          format: 'round_robin',
          groups: 2,
          finalStage,
        })
        .expect(201)
    ).body as Bracket;
    return { id, bracket };
  };

  const stage = async (id: string, position?: number) =>
    (
      await as(admin)
        .get(
          `/tournaments/${id}/bracket${position ? `?stage=${position}` : ''}`,
        )
        .expect(200)
    ).body as Bracket;

  const allMatches = (bracket: Bracket) =>
    bracket.rounds.flatMap((r) => r.matches);
  const teamsOf = (match: Match) => match.slots.map((s) => s.team?.name);
  const seedOf = (name: string | undefined) => Number(name?.split(' ')[1]);
  const between = (bracket: Bracket, a: string, b: string) =>
    allMatches(bracket).find((m) => {
      const names = teamsOf(m);
      return names.includes(a) && names.includes(b);
    })!;

  // `winner` beats the other team of the match, 1-0
  const win = async (match: Match, winner: string, reason?: string) => {
    const slot = teamsOf(match).indexOf(winner) + 1;
    return (
      await as(admin)
        .post(`/matches/${match.id}/result`)
        .send({
          scores: slot === 1 ? [1, 0] : [0, 1],
          winnerSlot: slot,
          reason,
        })
        .expect(201)
    ).body as Bracket;
  };

  // The better seed wins every match of the stage but `skip` of them
  const playAll = async (bracket: Bracket, skip = 0) => {
    let after = bracket;
    const matches = allMatches(bracket);
    for (const match of matches.slice(0, matches.length - skip)) {
      const [a, b] = teamsOf(match);
      after = await win(match, seedOf(a) < seedOf(b) ? a! : b!);
    }
    return after;
  };

  const origin = (match: Match) =>
    match.slots.map((s) =>
      s.from?.kind === 'rank' ? `${s.from.rank}${s.from.group ?? ''}` : null,
    );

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
    it('plans the final bracket on ranks in the groups', async () => {
      const { id, bracket } = await groupsThenFinal({
        format: 'double_elim',
        seeding: 'auto',
      });
      expect(bracket.stage).toMatchObject({ position: 1, name: 'Poules' });
      expect(bracket.stages).toEqual([
        {
          position: 1,
          name: 'Poules',
          format: 'round_robin',
          state: 'running',
        },
        {
          position: 2,
          name: 'Phase finale',
          format: 'double_elim',
          state: 'waiting',
        },
      ]);
      // The first 2 of each group go through
      expect(bracket.groups.map((g) => g.qualifying)).toEqual([
        [1, 2],
        [1, 2],
      ]);

      const final = await stage(id, 2);
      expect(final.stage).toMatchObject({
        position: 2,
        format: 'double_elim',
      });
      const [first, second] = final.rounds[0].matches;
      // 1st of A against 2nd of B, 1st of B against 2nd of A
      expect([origin(first), origin(second)]).toEqual([
        ['1A', '2B'],
        ['1B', '2A'],
      ]);
      expect(first.slots[0].from).toEqual({
        kind: 'rank',
        stage: { position: 2 - 1, name: 'Poules' },
        group: 'A',
        rank: 1,
      });
      expect(first.slots.map((s) => [s.state, s.team])).toEqual([
        ['open', null],
        ['open', null],
      ]);
      // Numbered after the 12 group matches
      expect(first.label).toBe('Match 13');
      const tournament = await as(admin).get(`/tournaments/${id}`).expect(200);
      expect(tournament.body.status).toBe('running');
    });

    it('places the qualified teams as the admin lists them', async () => {
      const { id } = await groupsThenFinal({
        format: 'single_elim',
        seeding: 'manual',
        placements: [
          { group: 'A', rank: 1 },
          { group: 'B', rank: 2 },
          { group: 'B', rank: 1 },
          { group: 'A', rank: 2 },
        ],
      });
      const final = await stage(id, 2);
      // Seed 1 against seed 4, seed 2 against seed 3
      expect(final.rounds[0].matches.map(origin)).toEqual([
        ['1A', '2A'],
        ['2B', '1B'],
      ]);
    });

    it('refuses a final the groups cannot fill', async () => {
      const id = await draft(8);
      const refuse = async (body: object) =>
        (
          await as(admin)
            .post(`/tournaments/${id}/bracket`)
            .send({ seeding: 'manual', ...body })
            .expect(400)
        ).body.errors as Record<string, string[]>;

      expect(
        await refuse({
          format: 'single_elim',
          finalStage: { format: 'single_elim', seeding: 'auto' },
        }),
      ).toEqual({
        finalStage: [
          'Only a round robin or a Swiss stage can lead to a final bracket: their standings say who goes through',
        ],
      });
      expect(
        await refuse({
          format: 'round_robin',
          groups: 2,
          finalStage: { format: 'single_elim', seeding: 'auto', perGroup: 5 },
        }),
      ).toEqual({
        'finalStage.perGroup': [
          '5 teams per group cannot go through: the smallest group has 4 teams',
        ],
      });
      expect(
        await refuse({
          format: 'round_robin',
          groups: 2,
          finalStage: {
            format: 'single_elim',
            seeding: 'manual',
            placements: [
              { group: 'A', rank: 1 },
              { group: 'C', rank: 1 },
            ],
          },
        }),
      ).toEqual({
        'finalStage.placements': [
          'placements must list at least 2 different ranks, each in group A, B and within its number of teams',
        ],
      });
      expect(
        await refuse({
          format: 'round_robin',
          finalStage: {
            format: 'triple_elim',
            seeding: 'manual',
            placements: [{ group: 'a', rank: 0 }],
          },
        }),
      ).toEqual({
        'finalStage.format': ['format must be single_elim or double_elim'],
        'finalStage.placements.0.group': [
          'group must be a group letter, A to P',
        ],
        'finalStage.placements.0.rank': ['rank must be 1 or more'],
      });
      // Nothing was saved
      expect(await prisma.stage.count()).toBe(0);
    });
  });

  describe('qualification', () => {
    it('opens the final once every group match is decided', async () => {
      const { id, bracket } = await groupsThenFinal({
        format: 'double_elim',
        seeding: 'auto',
      });
      let after = await playAll(bracket, 1);
      expect(after.stages.map((s) => s.state)).toEqual(['running', 'waiting']);
      let final = await stage(id, 2);
      expect(teamsOf(final.rounds[0].matches[0])).toEqual([
        undefined,
        undefined,
      ]);

      // The last match: Seed 6 against Seed 7 in group B
      const last = allMatches(after).at(-1)!;
      after = await win(last, 'Seed 6');
      // A result returns its own stage, even the one that completes it
      expect(after.stage.position).toBe(1);
      expect(after.stages.map((s) => s.state)).toEqual(['complete', 'running']);
      // Without ?stage, the stage being played
      final = await stage(id);
      expect(final.stage.position).toBe(2);
      expect(final.rounds[0].matches.map(teamsOf)).toEqual([
        ['Seed 1', 'Seed 3'],
        ['Seed 2', 'Seed 4'],
      ]);
      expect(final.rounds[0].matches[0].slots.map((s) => s.state)).toEqual([
        'assigned',
        'assigned',
      ]);
    });

    it('moves the qualified teams with a correction, as a full rebuild does', async () => {
      const { id, bracket } = await groupsThenFinal({
        format: 'single_elim',
        seeding: 'auto',
      });
      const groups = await playAll(bracket);
      let final = await stage(id, 2);
      await win(between(final, 'Seed 2', 'Seed 4'), 'Seed 4');

      // Seed 5 had in fact beaten Seed 4: second of group A instead
      await win(
        between(groups, 'Seed 4', 'Seed 5'),
        'Seed 5',
        'Résultat inversé',
      );
      final = await stage(id, 2);
      const moved = final.rounds[0].matches[1];
      expect(teamsOf(moved)).toEqual(['Seed 2', 'Seed 5']);
      // Its result names Seed 4, who no longer plays it
      expect(moved.state).toBe('stale');

      const derived = () =>
        Promise.all([
          prisma.slotAssignment.findMany({
            orderBy: { matchSlotId: 'asc' },
          }),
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

    it('finishes the tournament with the final, not the groups', async () => {
      const { id, bracket } = await groupsThenFinal(
        { format: 'single_elim', seeding: 'auto', perGroup: 1 },
        4,
      );
      await playAll(bracket);
      const status = async () =>
        (await as(admin).get(`/tournaments/${id}`).expect(200)).body.status;
      expect(await status()).toBe('running');
      const final = await stage(id, 2);
      // Seed 1 tops group A (1, 4), Seed 2 group B (2, 3)
      expect(teamsOf(final.rounds[0].matches[0])).toEqual(['Seed 1', 'Seed 2']);
      await win(final.rounds[0].matches[0], 'Seed 2');
      expect(await status()).toBe('finished');
    });

    it('sends the best of a Swiss stage to the final', async () => {
      const id = await draft(4);
      let swiss = (
        await as(admin)
          .post(`/tournaments/${id}/bracket`)
          .send({
            seeding: 'manual',
            format: 'swiss',
            rounds: 2,
            finalStage: { format: 'single_elim', seeding: 'auto' },
          })
          .expect(201)
      ).body as Bracket;
      swiss = await playAll(swiss);
      swiss = (
        await as(admin).post(`/tournaments/${id}/bracket/rounds`).expect(201)
      ).body as Bracket;
      expect(swiss.stages[1].state).toBe('waiting');
      await playAll({ ...swiss, rounds: swiss.rounds.slice(1) });

      const final = await stage(id, 2);
      const [match] = final.rounds[0].matches;
      // A Swiss stage has one group: ranks only
      expect(origin(match)).toEqual(['1', '2']);
      expect(teamsOf(match)).toEqual(['Seed 1', 'Seed 2']);
    });
  });

  it('says which stages exist', async () => {
    const { id } = await groupsThenFinal({
      format: 'single_elim',
      seeding: 'auto',
    });
    const missing = await request(server())
      .get(`/tournaments/${id}/bracket?stage=3`)
      .expect(404);
    expect(missing.body.message).toBe(
      'This tournament has no stage 3: it has 2',
    );
    await request(server())
      .get(`/tournaments/${id}/bracket?stage=zero`)
      .expect(400);
  });
});
