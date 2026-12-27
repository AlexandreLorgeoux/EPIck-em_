// Shows the prediction animations on the local site, with real data: a
// fictitious tournament, a spectator whose predictions are already made,
// and the results entered one by one when Enter is pressed.
//
//   npm run demo:animations              one step at each Enter
//   npm run demo:animations -- --auto    one step every 12 seconds
//
// The site is http://localhost:3000, or the one given in SITE.
//
// Local only. Each run removes the tournament of the run before (only the
// one this script owns) and starts over. Needs the API running on port
// 4000 and built once (npm run build -w apps/api).
import { randomBytes } from "node:crypto";
import { createInterface } from "node:readline/promises";
import { setTimeout as wait } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { config } from "dotenv";
import { NestFactory } from "@nestjs/core";

const API = "http://localhost:4000";
const SITE = process.env.SITE ?? "http://localhost:3000";
const OWNER = "animations-admin@demo.oracup.test";
const SPECTATOR = {
  email: "animations@demo.oracup.test",
  password: "oracup-animations-demo",
};
const auto = process.argv.includes("--auto");

if (process.env.NODE_ENV === "production")
  throw new Error("Local only: never on a production database");
config({
  path: fileURLToPath(new URL("../.env", import.meta.url)),
  quiet: true,
});
if (!/@(localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL ?? ""))
  throw new Error("Local only: DATABASE_URL is not on this computer");

const dist = (path) => import(`../apps/api/dist/${path}.js`);
const { AppModule } = await dist("app.module");
const { PrismaService } = await dist("prisma/prisma.service");
const { PasswordService } = await dist("auth/password.service");
const { TournamentsService } = await dist("tournaments/tournaments.service");
const { TournamentTeamsService } = await dist(
  "tournaments/tournament-teams.service",
);
const { GamesService } = await dist("games/games.service");
const { BracketService } = await dist("tournaments/bracket.service");
const { purgeDemoTournaments } = await dist("seed/demo-purge");
const { CAR_GAME, CAR_TEAMS, PSEUDOS } = await dist("seed/demo-data");

const app = await NestFactory.createApplicationContext(AppModule, {
  logger: ["error"],
});
const get = (type) => app.get(type, { strict: false });
const prisma = get(PrismaService);

async function account(email, displayName, password, admin = false) {
  const data = {
    displayName,
    isSynthetic: true,
    role: admin ? "admin" : "user",
    adminProfile: admin,
    ...(password && {
      passwordHash: await get(PasswordService).hash(password),
    }),
  };
  return prisma.user.upsert({
    where: { email },
    update: data,
    create: { email, ...data },
  });
}

// The admin's password changes at each run: nobody signs in with it
const ownerPassword = randomBytes(24).toString("hex");
const owner = await account(OWNER, "Admin animations", ownerPassword, true);
const me = await account(
  SPECTATOR.email,
  "Spectateur animations",
  SPECTATOR.password,
);
const rivals = [];
for (const i of [1, 2, 3, 4, 5])
  rivals.push(
    await account(`pronostiqueur-${i}@demo.oracup.test`, PSEUDOS[i - 1]),
  );

await purgeDemoTournaments(prisma, OWNER);
const admin = { id: owner.id, role: "admin" };
const game =
  (await prisma.game.findFirst({ where: { name: CAR_GAME.name } })) ??
  (await get(GamesService).create({
    name: CAR_GAME.name,
    description: CAR_GAME.description,
    kind: "esport",
  }));
// A new address each time: the site keeps the one of the run before in cache
const time = new Date().toLocaleTimeString("fr-FR").replaceAll(":", " ");
const tournament = await get(TournamentsService).create(
  {
    name: `Démo des animations ${time}`,
    game: game.name,
    description: "Tournoi fictif pour voir les animations des pronostics.",
  },
  admin,
);
for (const name of CAR_TEAMS) {
  const team =
    (await prisma.team.findFirst({ where: { name } })) ??
    (await prisma.team.create({ data: { name } }));
  await get(TournamentTeamsService).add(tournament.id, { teamId: team.id });
}
await get(BracketService).generate(tournament.id, { seeding: "auto" });

const matchOf = (label) =>
  prisma.match.findFirstOrThrow({
    where: { label, stage: { tournamentId: tournament.id } },
    include: {
      slots: {
        orderBy: { position: "asc" },
        include: { assignment: true },
      },
    },
  });

// slot: the picked team, 1 or 2; score: in slot order, or null
async function predict(user, label, slot, score = null) {
  const match = await matchOf(label);
  await prisma.prediction.create({
    data: {
      userId: user.id,
      matchId: match.id,
      pickedRegistrationId: match.slots[slot - 1].assignment.registrationId,
      scoreSlot1: score?.[0] ?? null,
      scoreSlot2: score?.[1] ?? null,
    },
  });
}

// Through the API, like an admin: that is what tells the open pages
const login = await fetch(`${API}/auth/login`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ email: OWNER, password: ownerPassword }),
});
if (!login.ok) throw new Error(`Sign-in refused by ${API}: ${login.status}`);
const cookie = login.headers
  .getSetCookie()
  .map((c) => c.split(";")[0])
  .join("; ");

async function result(label, scores) {
  const { id } = await matchOf(label);
  const reply = await fetch(`${API}/matches/${id}/result`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify({ scores, winnerSlot: scores[0] > scores[1] ? 1 : 2 }),
  });
  if (!reply.ok)
    throw new Error(`${label}: ${reply.status} ${await reply.text()}`);
}

// The spectator starts last: only the others are right on match 1
for (const [i, rival] of rivals.entries())
  await predict(rival, "Match 1", 1, i < 2 ? [3, 1] : null);
await predict(me, "Match 1", 2);
await predict(me, "Match 2", 1, [2, 0]);
await predict(me, "Match 3", 1, [3, 1]);
await predict(me, "Match 4", 2);
await result("Match 1", [3, 1]);

const page = `${SITE}/tournaments/${tournament.slug}`;
const steps = [
  {
    say: `Ouvre le classement et descends pour voir ta ligne : ${page}/leaderboard`,
    then: "Tu grimpes dans le classement, en direct.",
    async run() {
      await result("Match 2", [2, 0]);
      // The next matches to look at
      await predict(me, "Match 5", 1, [2, 0]);
    },
  },
  {
    say: `Clique sur l'onglet « Arbre » et reste dessus : ${page}/bracket`,
    then: "« Score exact ! » : descends jusqu'au match 3, l'animation t'attend.",
    run: () => result("Match 3", [3, 1]),
  },
  {
    say: "Reste sur l'arbre, devant le match 4.",
    then: "Match 4 : pronostic faux, volontairement discret.",
    async run() {
      await result("Match 4", [1, 0]);
      await predict(me, "Match 6", 1);
    },
  },
  {
    say: "Reste sur l'arbre, devant le match 5.",
    then: "Match 5 : bon vainqueur, sans le score exact.",
    run: () => result("Match 5", [3, 1]),
  },
  {
    say: "Reclique sur l'onglet « Classement » : ta montée se joue à l'ouverture. Passe ensuite par l'accueil, puis va sur la page « Tournois ».",
    then: `Reviens sur l'accueil (${SITE}/) : « Pendant ton absence » s'affiche.`,
    run: () => result("Match 6", [2, 1]),
  },
];

console.log(`
Démo prête. Connecte-toi une fois sur ${SITE}/login :
  e-mail        ${SPECTATOR.email}
  mot de passe  ${SPECTATOR.password}
`);
const input = auto
  ? null
  : createInterface({ input: process.stdin, output: process.stdout });
try {
  for (const [i, { say, then, run }] of steps.entries()) {
    console.log(`${i + 1}/${steps.length}  ${say}`);
    if (input) await input.question("     Entrée quand tu es prêt… ");
    else await wait(12_000);
    await run();
    console.log(`     → ${then}\n`);
  }
  console.log("Fini. Relance la commande pour tout rejouer depuis zéro.");
} finally {
  input?.close();
  await app.close();
}
