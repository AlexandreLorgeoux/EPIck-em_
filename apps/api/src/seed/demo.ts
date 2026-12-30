import type { INestApplicationContext, Type } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { PasswordService } from '../auth/password.service.js';
import { GamesService } from '../games/games.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { QuestionsService } from '../questions/questions.service.js';
import { TeamsService } from '../teams/teams.service.js';
import { BracketService } from '../tournaments/bracket.service.js';
import type { GenerateBracketDto } from '../tournaments/dto/generate-bracket.dto.js';
import type { RoundStatDto } from '../tournaments/dto/record-result.dto.js';
import { MatchPlacementsService } from '../tournaments/match-placements.service.js';
import { MatchResultsService } from '../tournaments/match-results.service.js';
import { SwissRoundsService } from '../tournaments/swiss-rounds.service.js';
import { TournamentTeamsService } from '../tournaments/tournament-teams.service.js';
import { TournamentsService } from '../tournaments/tournaments.service.js';
import {
  demoAccounts,
  DEMO_USER_EMAIL,
  type DemoAccount,
} from './demo-accounts.js';
import {
  BATTLE_ROYALE_GAME,
  BATTLE_ROYALE_TEAMS,
  CAR_GAME,
  CAR_TEAMS,
  handlesOf,
  MOBA_GAME,
  MOBA_TEAMS,
  PSEUDOS,
  type DemoGame,
} from './demo-data.js';
import { purgeDemoTournaments } from './demo-purge.js';

// Demo data for the defence and for trying the predictions (ticket #88):
// a tournament of each Sprint 4 format, partly played, synthetic users
// and their predictions. Everything is fictitious (CHARTE.md). Teams and
// players are written directly, as an import does; the rest goes through
// the API services, so it follows the same rules as the admin screens;
// only the match times are written directly, since the schedule service
// refuses a time already passed.

export const DEMO_SLUG = 'coupe-de-demonstration';
export const ORGANIZER_EMAIL = 'organisateur@demo.oracup.test';

// Same draw on every run (mulberry32), so the demo is reproducible
function random(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MINUTE = 60_000;

type Score = (draw: () => number) => [number, number];

// Goals in Arène Turbo; a won game in Givre et Gloire
const goals: Score = (draw) => {
  const winner = 1 + Math.floor(draw() * 4);
  return [winner, Math.floor(draw() * winner)];
};
const oneGame: Score = () => [1, 0];

async function context(app: INestApplicationContext) {
  const get = <T>(type: Type<T>) => app.get(type, { strict: false });
  const prisma = app.get(PrismaService);
  const synthetic = (email: string, displayName: string) =>
    prisma.user.upsert({
      where: { email },
      update: {},
      // No password: synthetic accounts cannot sign in
      create: { email, displayName, isSynthetic: true },
    });

  const organizer = await synthetic(ORGANIZER_EMAIL, 'Organisatrice démo');
  await prisma.user.update({
    where: { id: organizer.id },
    data: { role: 'admin', adminProfile: true },
  });
  const users = [];
  for (const [i, pseudo] of PSEUDOS.entries()) {
    users.push(
      await synthetic(`pronostiqueur-${i + 1}@demo.oracup.test`, pseudo),
    );
  }
  return {
    prisma,
    tournaments: get(TournamentsService),
    entries: get(TournamentTeamsService),
    teams: get(TeamsService),
    games: get(GamesService),
    bracket: get(BracketService),
    results: get(MatchResultsService),
    placements: get(MatchPlacementsService),
    rounds: get(SwissRoundsService),
    questions: get(QuestionsService),
    admin: { id: organizer.id, role: 'admin' } as AuthUser,
    // Who predicts: the synthetic users, and the demo spectator once
    // it exists, so "Mes pronostics" is filled when signing in
    predictors: users.map((u) => u.id),
    draw: random(47),
    now: new Date(),
  };
}

type Demo = Awaited<ReturnType<typeof context>>;

export interface DemoSummary {
  created: boolean;
  slug: string;
  users: number;
  predictions: number;
  results: number;
}

// A game and its statistics, found by name or created
async function game(demo: Demo, { name, description, stats }: DemoGame) {
  const existing = await demo.prisma.game.findFirst({
    where: { name },
    include: { stats: true },
  });
  const id =
    existing?.id ??
    (await demo.games.create({ name, description, kind: 'esport' })).id;
  for (const stat of stats) {
    if (!existing?.stats.some((s) => s.name === stat.name)) {
      await demo.games.addStat(id, stat);
    }
  }
  return id;
}

// A team and its players, found by name or created directly, as an import
// does: players create their own profile and team from their player space
async function team(demo: Demo, name: string, handles: string[] = []) {
  const teamId =
    (await demo.prisma.team.findFirst({ where: { name } }))?.id ??
    (await demo.prisma.team.create({ data: { name } })).id;
  for (const handle of handles) {
    const playerId =
      (await demo.prisma.player.findFirst({ where: { handle } }))?.id ??
      (await demo.prisma.player.create({ data: { handle } })).id;
    const member = await demo.prisma.teamMember.findFirst({
      where: { playerId, leftOn: null },
    });
    if (!member) await demo.teams.addMember(teamId, { playerId });
  }
  return teamId;
}

async function tournament(
  demo: Demo,
  {
    name,
    gameName,
    description,
    teamIds,
    generate,
  }: {
    name: string;
    gameName: string;
    description: string;
    teamIds: string[];
    generate: GenerateBracketDto;
  },
) {
  const created = await demo.tournaments.create(
    { name, game: gameName, description },
    demo.admin,
  );
  for (const teamId of teamIds) {
    await demo.entries.add(created.id, { teamId });
  }
  await demo.bracket.generate(created.id, generate);
  return created;
}

// The matches whose teams are all known and that are not played yet, in
// the order of the bracket
async function open(demo: Demo, tournamentId: string) {
  const matches = await demo.prisma.match.findMany({
    where: {
      stage: { tournamentId },
      OR: [
        { outcome: { is: null } },
        { outcome: { is: { state: 'pending' } } },
      ],
    },
    orderBy: [
      { stage: { position: 'asc' } },
      { bracketRound: 'asc' },
      { bracket: 'asc' },
      { position: 'asc' },
    ],
    include: {
      slots: {
        orderBy: { position: 'asc' },
        include: {
          assignment: {
            include: { registration: { select: { id: true, seed: true } } },
          },
        },
      },
    },
  });
  return matches.filter(
    (m) =>
      m.slots.length >= 2 &&
      m.slots.every((s) => s.assignment?.state === 'assigned'),
  );
}

type OpenMatch = Awaited<ReturnType<typeof open>>[number];

const entrants = (match: OpenMatch) =>
  match.slots.map((s) => s.assignment!.registration!);

// Each match has its favourite, picked by about two users in three; half
// of the picks of a duel come with an exact score
async function predict(demo: Demo, matches: OpenMatch[], score?: Score) {
  let count = 0;
  for (const match of matches) {
    const teams = entrants(match);
    const favourite = Math.floor(demo.draw() * teams.length);
    for (const userId of demo.predictors) {
      const pick =
        demo.draw() < 0.67
          ? favourite
          : (favourite + 1 + Math.floor(demo.draw() * (teams.length - 1))) %
            teams.length;
      const exact = score && teams.length === 2 && demo.draw() < 0.5;
      const [winner, loser] = exact ? score(demo.draw) : [null, null];
      await demo.prisma.prediction.create({
        data: {
          userId,
          matchId: match.id,
          pickedRegistrationId: teams[pick].id,
          scoreSlot1: pick === 0 ? winner : loser,
          scoreSlot2: pick === 0 ? loser : winner,
        },
      });
      count++;
    }
  }
  return count;
}

// Asks the Pick'em questions about the whole tournament, before its first
// result, and answers them for everybody.
async function askQuestions(demo: Demo, tournamentId: string) {
  const { templates } = await demo.questions.offers(tournamentId, demo.admin);
  for (const { template, stats } of templates) {
    if (template === 'final_place') continue;
    const question = await demo.questions.create(
      tournamentId,
      { template, statId: stats[0]?.id, points: 5 },
      demo.admin,
    );
    const answers = await demo.prisma.answer.createManyAndReturn({
      data: demo.predictors.map((userId) => ({
        questionId: question.id,
        userId,
        version: 1,
      })),
      select: { id: true },
    });
    await demo.prisma.answerChoice.createMany({
      data: answers.flatMap(({ id: answerId }) => {
        const left = question.options.map((o) => o.id);
        return Array.from({ length: question.picks }, () => ({
          answerId,
          optionId: left.splice(Math.floor(demo.draw() * left.length), 1)[0],
        }));
      }),
    });
  }
}

// One question still open, that nobody answered: the place of a team that
// has not played yet
async function askOpenQuestion(demo: Demo, tournamentId: string) {
  const { templates } = await demo.questions.offers(tournamentId, demo.admin);
  const place = templates.find((t) => t.template === 'final_place');
  if (!place) return;
  await demo.questions.create(
    tournamentId,
    {
      template: 'final_place',
      participantId: place.participants[0].id,
      points: 5,
    },
    demo.admin,
  );
}

// The better seed wins about two times in three
const favouriteWins = (demo: Demo, match: OpenMatch) => {
  const [a, b] = entrants(match);
  const firstIsBetter = (a.seed ?? 0) <= (b.seed ?? 0);
  return demo.draw() < 0.65 === firstIsBetter ? 1 : 2;
};

async function playDuel(
  demo: Demo,
  match: OpenMatch,
  score: Score,
  stats?: (winnerSlot: 1 | 2) => Promise<RoundStatDto[]>,
) {
  const winnerSlot = favouriteWins(demo, match);
  const [winner, loser] = score(demo.draw);
  const scores = winnerSlot === 1 ? [winner, loser] : [loser, winner];
  await demo.results.record(
    match.id,
    {
      scores,
      winnerSlot,
      ...(stats && { rounds: [{ scores, stats: await stats(winnerSlot) }] }),
    },
    demo.admin,
  );
}

// The statistics of a Givre et Gloire game: the map, each player's
// eliminations, and an MVP from the winning team
async function mobaStats(demo: Demo, gameId: string, match: OpenMatch) {
  const stats = await demo.prisma.gameStat.findMany({ where: { gameId } });
  const stat = (name: string) => stats.find((s) => s.name === name)!;
  const rosters = await Promise.all(
    match.slots.map(async (slot) => {
      const registration = await demo.prisma.registration.findUniqueOrThrow({
        where: { id: slot.assignment!.registrationId! },
        select: {
          team: {
            select: {
              members: {
                where: { leftOn: null },
                orderBy: { joinedOn: 'asc' },
                select: { playerId: true },
              },
            },
          },
        },
      });
      return registration.team!.members.map((m) => m.playerId);
    }),
  );
  const map = stat('Carte');
  return async (winnerSlot: 1 | 2): Promise<RoundStatDto[]> => {
    const mvps = rosters[winnerSlot - 1];
    return [
      {
        statId: map.id,
        value: map.options[Math.floor(demo.draw() * map.options.length)],
      },
      ...rosters.flat().map((playerId) => ({
        statId: stat('Éliminations').id,
        playerId,
        value: Math.floor(demo.draw() * 12),
      })),
      {
        statId: stat('MVP').id,
        value: mvps[Math.floor(demo.draw() * mvps.length)],
      },
    ];
  };
}

// A lobby: places drawn with a lean towards the better seeds
async function playLobby(demo: Demo, match: OpenMatch) {
  const teams = entrants(match);
  const strength = teams.map(
    (t) => (t.seed ?? 0) / teams.length + demo.draw() * 1.5,
  );
  const order = teams
    .map((_, i) => i)
    .sort((a, b) => strength[a] - strength[b]);
  const placements = teams.map((_, i) => order.indexOf(i) + 1);
  await demo.placements.record(match.id, { placements }, demo.admin);
}

/**
 * Gives every match a time: the played ones in the past, the open ones
 * every 45 minutes from now, and `live` started 20 minutes ago, so it
 * shows as live with its predictions locked.
 */
async function schedule(demo: Demo, tournamentId: string, live?: string) {
  const matches = await demo.prisma.match.findMany({
    where: { stage: { tournamentId } },
    orderBy: [
      { stage: { position: 'asc' } },
      { bracketRound: 'asc' },
      { bracket: 'asc' },
      { position: 'asc' },
    ],
    select: { id: true, outcome: { select: { resultId: true } } },
  });
  const played = matches.filter((m) => m.outcome?.resultId != null);
  const at = (minutes: number) =>
    new Date(demo.now.getTime() + minutes * MINUTE);
  const openIds = new Set((await open(demo, tournamentId)).map((m) => m.id));
  let next = 0;
  for (const match of matches) {
    let scheduledAt: Date | null = null;
    if (match.id === live) scheduledAt = at(-20);
    else if (played.includes(match)) {
      scheduledAt = at(-45 * (played.length - played.indexOf(match)) - 30);
    } else if (openIds.has(match.id)) scheduledAt = at(45 * ++next);
    await demo.prisma.match.update({
      where: { id: match.id },
      data: { scheduledAt },
    });
  }
  // The tournament runs from its first match to an hour after the last
  // one planned, the rounds not made yet included
  await demo.prisma.tournament.update({
    where: { id: tournamentId },
    data: {
      startsAt: at(-45 * played.length - 30),
      endsAt: at(45 * (next + matches.length - played.length) + 60),
    },
  });
}

interface Played {
  slug: string;
  predictions: number;
  results: number;
}

// Single elimination, Arène Turbo: the first round predicted, `results`
// matches played
async function singleElimination(demo: Demo, results: number) {
  const teamIds = [];
  for (const name of CAR_TEAMS) teamIds.push(await team(demo, name));
  const created = await tournament(demo, {
    name: 'Coupe de démonstration',
    gameName: CAR_GAME.name,
    description: 'Tournoi fictif pour essayer les pronostics.',
    teamIds,
    generate: { seeding: 'auto' },
  });
  const first = await open(demo, created.id);
  const predictions = await predict(demo, first, goals);
  for (const match of first.slice(0, results)) {
    await playDuel(demo, match, goals);
  }
  return {
    id: created.id,
    slug: created.slug,
    predictions,
    results: Math.min(results, first.length),
  };
}

// Round robin groups then a double-elimination final, Givre et Gloire:
// the groups are over, the final has started and one match is live
async function groupsThenFinal(demo: Demo): Promise<Played> {
  const gameId = await game(demo, MOBA_GAME);
  const teamIds = [];
  for (const [i, name] of MOBA_TEAMS.entries()) {
    teamIds.push(await team(demo, name, handlesOf(i)));
  }
  const created = await tournament(demo, {
    name: 'Ligue des Glaces',
    gameName: MOBA_GAME.name,
    description:
      'Deux poules de quatre, puis les deux premiers de chaque poule en double élimination.',
    teamIds,
    generate: {
      seeding: 'auto',
      format: 'round_robin',
      groups: 2,
      finalStage: { format: 'double_elim', seeding: 'auto', perGroup: 2 },
    },
  });
  await askQuestions(demo, created.id);
  let predictions = 0;
  let results = 0;
  const play = async (matches: OpenMatch[]) => {
    predictions += await predict(demo, matches, oneGame);
    for (const match of matches) {
      await playDuel(
        demo,
        match,
        oneGame,
        await mobaStats(demo, gameId, match),
      );
      results++;
    }
  };
  // Every group match, then the first round of the winners bracket
  await play(await open(demo, created.id));
  await play(await open(demo, created.id));
  // The winners final and the losers round: predicted, not played
  const next = await open(demo, created.id);
  predictions += await predict(demo, next, oneGame);
  await schedule(demo, created.id, next[0]?.id);
  return { slug: created.slug, predictions, results };
}

// Swiss system, Arène Turbo: round 1 played, round 2 half played
async function swiss(demo: Demo): Promise<Played> {
  const teamIds = [];
  for (const name of CAR_TEAMS) teamIds.push(await team(demo, name));
  const created = await tournament(demo, {
    name: 'Open suisse Turbo',
    gameName: CAR_GAME.name,
    description:
      'Trois rondes : à chaque ronde, les équipes au même bilan se rencontrent.',
    teamIds,
    generate: { seeding: 'auto', format: 'swiss', rounds: 3 },
  });
  const round1 = await open(demo, created.id);
  let predictions = await predict(demo, round1, goals);
  for (const match of round1) await playDuel(demo, match, goals);
  await demo.rounds.next(created.id, demo.admin);
  const round2 = await open(demo, created.id);
  predictions += await predict(demo, round2, goals);
  const played = round2.slice(0, 2);
  for (const match of played) await playDuel(demo, match, goals);
  await schedule(demo, created.id);
  return {
    slug: created.slug,
    predictions,
    results: round1.length + played.length,
  };
}

// FFA, Chute Libre: 12 teams in lobbies of 6, round 1 played, round 2
// half played, the 6 best kept after round 2
async function ffa(demo: Demo): Promise<Played> {
  const teamIds = [];
  for (const name of BATTLE_ROYALE_TEAMS) teamIds.push(await team(demo, name));
  const created = await tournament(demo, {
    name: 'Chute Libre, saison 1',
    gameName: BATTLE_ROYALE_GAME.name,
    description:
      'Trois manches en lobbies de six équipes ; seules les six premières jouent la dernière.',
    teamIds,
    generate: {
      seeding: 'auto',
      format: 'ffa',
      rounds: 3,
      lobbySize: 6,
      cuts: [{ afterRound: 2, keep: 6 }],
    },
  });
  const round1 = await open(demo, created.id);
  let predictions = await predict(demo, round1);
  for (const match of round1) await playLobby(demo, match);
  await demo.rounds.next(created.id, demo.admin);
  const round2 = await open(demo, created.id);
  predictions += await predict(demo, round2);
  const played = round2.slice(0, 1);
  for (const match of played) await playLobby(demo, match);
  await schedule(demo, created.id);
  return {
    slug: created.slug,
    predictions,
    results: round1.length + played.length,
  };
}

/**
 * The single elimination tournament alone, used by the tests of the
 * predictions: does nothing when it already exists.
 */
export async function seedDemoTournament(
  app: INestApplicationContext,
  { results = 2 }: { results?: number } = {},
): Promise<DemoSummary> {
  const demo = await context(app);
  const existing = await demo.prisma.tournament.findUnique({
    where: { slug: DEMO_SLUG },
  });
  if (existing) {
    return {
      created: false,
      slug: DEMO_SLUG,
      users: 0,
      predictions: 0,
      results: 0,
    };
  }
  await game(demo, CAR_GAME);
  const played = await singleElimination(demo, results);
  return {
    created: true,
    slug: played.slug,
    users: demo.predictors.length,
    predictions: played.predictions,
    results: played.results,
  };
}

export interface FullDemoSummary {
  removed: number;
  accounts: DemoAccount[];
  tournaments: Played[];
}

/**
 * The whole demo: removes the previous one, then creates the demo
 * accounts and a tournament of each format. Run it again to start over.
 */
export async function seedDemo(
  app: INestApplicationContext,
): Promise<FullDemoSummary> {
  const prisma = app.get(PrismaService);
  const removed = await purgeDemoTournaments(prisma, ORGANIZER_EMAIL);
  const accounts = await demoAccounts(
    prisma,
    app.get(PasswordService, { strict: false }),
  );
  const demo = await context(app);
  const spectator = accounts.find((a) => a.email === DEMO_USER_EMAIL)?.id;
  if (spectator) demo.predictors.push(spectator);

  for (const g of [CAR_GAME, MOBA_GAME, BATTLE_ROYALE_GAME]) {
    await game(demo, g);
  }
  const single = await singleElimination(demo, 2);
  await schedule(demo, single.id);
  await askOpenQuestion(demo, single.id);
  const tournaments = [
    {
      slug: single.slug,
      predictions: single.predictions,
      results: single.results,
    },
    await groupsThenFinal(demo),
    await swiss(demo),
    await ffa(demo),
  ];
  return { removed, accounts, tournaments };
}
