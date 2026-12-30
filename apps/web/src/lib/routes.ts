import type { Role } from "@/lib/api/models";

// Every page of the web app. Link with these instead of writing paths by
// hand, so a renamed page is renamed everywhere.
export const routes = {
  // Public: anyone, signed in or not
  home: "/",
  login: "/login",
  register: "/register",
  tournaments: "/tournaments",
  tournament: (slug: string) => `/tournaments/${encodeURIComponent(slug)}`,
  tournamentBracket: (slug: string) =>
    `/tournaments/${encodeURIComponent(slug)}/bracket`,
  tournamentQuestions: (slug: string) =>
    `/tournaments/${encodeURIComponent(slug)}/questions`,
  tournamentPredictions: (slug: string) =>
    `/tournaments/${encodeURIComponent(slug)}/predictions`,
  tournamentRegistration: (slug: string) =>
    `/tournaments/${encodeURIComponent(slug)}/registration`,
  leaderboard: (slug: string) =>
    `/tournaments/${encodeURIComponent(slug)}/leaderboard`,
  // Ranking across every tournament (#87)
  leaderboards: "/leaderboards",
  // Every running tournament at once, to follow or project (#120)
  live: "/live",
  // Signed-in only
  myPredictions: "/me/predictions",
  // Shown, at the same URL, in place of a page the user's role cannot open
  forbidden: "/forbidden",

  // The signed-in user's own space (#87)
  me: {
    home: "/me",
    profile: "/me/profile",
    tournaments: "/me/tournaments",
    player: "/me/player",
    team: (id: string) => `/me/teams/${id}`,
  },
  // The page an invitation link opens (#106)
  join: (token: string) => `/join/${encodeURIComponent(token)}`,

  // Admin area (tickets #25 to #27)
  admin: {
    home: "/admin",
    games: "/admin/games",
    newGame: "/admin/games/new",
    game: (id: string) => `/admin/games/${id}`,
    teams: "/admin/teams",
    team: (id: string) => `/admin/teams/${id}`,
    players: "/admin/players",
    player: (id: string) => `/admin/players/${id}`,
    tournaments: "/admin/tournaments",
    newTournament: "/admin/tournaments/new",
    tournament: (id: string) => `/admin/tournaments/${id}`,
    results: (id: string) => `/admin/tournaments/${id}/results`,
    users: "/admin/users",
  },
} as const;

// Who may open which part of the site, checked by src/proxy.ts before the
// page renders. A path matches a rule when it is the prefix itself or below
// it ("/admin" and "/admin/teams", not "/administration"). Pages under no
// rule are public. The API checks permissions again on every request: these
// rules only spare users a page they cannot use.
export interface AccessRule {
  prefix: string;
  // Roles allowed in; "signed-in" lets any signed-in user through
  allow: readonly Role[] | "signed-in";
}

export const accessRules: readonly AccessRule[] = [
  { prefix: routes.admin.home, allow: ["admin"] },
  // The user's own pages
  { prefix: routes.me.home, allow: "signed-in" },
  // An invitation link needs an account, then brings the player back
  { prefix: "/join", allow: "signed-in" },
];
