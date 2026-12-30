// Shapes of the objects the API returns, for typing calls:
// api.get<Team>(`/teams/${id}`). Keep them in line with apps/api.

export type Role = "admin" | "player" | "user";

export interface User {
  id: string;
  email: string;
  displayName: string;
  // The profile in use; the spectator profile is always available
  role: Role;
  playerProfile: boolean;
  adminProfile: boolean;
  createdAt: string;
}

export interface PlayerTeam {
  id: string;
  name: string;
  tag: string | null;
  isSubstitute: boolean;
  role: string | null;
}

export interface Player {
  id: string;
  handle: string;
  userId: string | null;
  team: PlayerTeam | null;
}

export type RegistrationStatus =
  | "refused"
  | "pending"
  | "registered"
  | "waitlisted"
  | "checked_in"
  | "withdrawn"
  | "disqualified";

// What concerns the signed-in user as a player (GET /me/player); `player`
// is null for a spectator
export type JoinRequestStatus = "pending" | "accepted" | "refused";

export type ClosedReason = "not_published" | "started" | "archived";

// The rules of a tournament's registration (GET /tournaments/:id/registration)
export interface RegistrationSummary {
  open: boolean;
  closedReason: ClosedReason | null;
  participantKind: "team" | "player";
  // Null: no limit
  capacity: number | null;
  visibility: "public" | "invite_only";
  registrationMode: "open" | "approval";
  teamMinStarters: number;
  teamMaxStarters: number;
  teamMaxSubstitutes: number;
  registered: number;
  waitlisted: number;
  pending: number;
}

interface EntryRef {
  id: string;
  status: RegistrationStatus;
}

// What the signed-in user can register, and where it stands
export interface MyRegistration {
  participantKind: "team" | "player";
  player: { id: string; handle: string } | null;
  // Teams the player leads
  teams: {
    id: string;
    name: string;
    tag: string | null;
    starters: number;
    substitutes: number;
    registration?: EntryRef;
    invited: boolean;
  }[];
  // In a solo tournament
  solo: { registration?: EntryRef; invited: boolean } | null;
}

export interface AdminRegistration {
  id: string;
  status: RegistrationStatus;
  createdAt: string;
  team: {
    id: string;
    name: string;
    tag: string | null;
    members: number;
  } | null;
  player: { id: string; handle: string } | null;
}

export interface TournamentInvite {
  id: string;
  token: string;
  createdAt: string;
  state: "open" | "used" | "revoked";
  team: { id: string; name: string; tag: string | null } | null;
  player: { id: string; handle: string } | null;
}

export interface PlayerSpace {
  player: { id: string; handle: string } | null;
  teams: {
    id: string;
    name: string;
    tag: string | null;
    isCaptain: boolean;
    isSubstitute: boolean;
    role: string | null;
  }[];
  // Tournaments that invited the player, or a team they lead
  invitations: {
    id: string;
    tournament: { id: string; name: string; slug: string };
    team: { id: string; name: string } | null;
  }[];
  // The player's requests to join a team, with the captain's answer
  requests: {
    id: string;
    status: JoinRequestStatus;
    team: { id: string; name: string };
    createdAt: string;
    decidedAt: string | null;
  }[];
  registrations: {
    id: string;
    status: RegistrationStatus;
    tournament: { id: string; name: string; slug: string };
    // Null when the player entered alone
    team: { id: string; name: string } | null;
  }[];
}

// A team seen by one of its members (GET /me/teams/:id); the captain also
// gets the pending requests and the open invitation links
export interface TeamRoster {
  id: string;
  name: string;
  tag: string | null;
  captainPlayerId: string | null;
  isCaptain: boolean;
  members: {
    id: string;
    handle: string;
    isSubstitute: boolean;
    role: string | null;
    joinedOn: string;
  }[];
  requests: {
    id: string;
    createdAt: string;
    player: { id: string; handle: string };
  }[];
  invites: {
    id: string;
    token: string;
    createdAt: string;
    expiresAt: string;
  }[];
}

export interface TeamSearchResult {
  id: string;
  name: string;
  tag: string | null;
  captain: string | null;
  members: number;
  isMember: boolean;
  // A request of mine is waiting for the captain
  requested: boolean;
}

export interface InvitePreview {
  team: { id: string; name: string; tag: string | null };
  captain: string | null;
  members: number;
  expiresAt: string;
}

export interface TeamMember {
  id: string;
  handle: string;
  isSubstitute: boolean;
  role: string | null;
  joinedOn: string;
}

export interface Team {
  id: string;
  name: string;
  tag: string | null;
  captainPlayerId: string | null;
  members: TeamMember[];
}

export type GameKind = "esport" | "board_game" | "sport" | "other";
export type StatType = "number" | "choice" | "player";
// What a statistic is recorded for, in each round
export type StatScope = "round" | "team" | "player";

export interface GameStat {
  id: string;
  name: string;
  type: StatType;
  scope: StatScope;
  // The values to pick from, for a choice
  options: string[];
  position: number;
  // No longer asked in the result form
  hidden: boolean;
  // Results record it: it can be hidden, not deleted
  inUse: boolean;
}

// A game in the admin list
export interface GameSummary {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  kind: GameKind;
  logoUrl: string | null;
  tournaments: number;
  // How many statistics
  stats: number;
}

export interface Game extends Omit<GameSummary, "stats"> {
  stats: GameStat[];
}

// One statistic value of a round, as sent with a result
export interface RoundStatValue {
  statId: string;
  // The team, for a team statistic
  slot?: 1 | 2;
  // The player, for a player statistic
  playerId?: string;
  // A number, an option, or a player id (MVP)
  value: number | string;
}

// What the result form of a match asks (GET /matches/:id/result)
export interface ResultSheet {
  matchId: string;
  label: string;
  bestOf: number;
  game: { id: string; name: string };
  stats: Omit<GameStat, "position" | "inUse">[];
  teams: {
    slot: 1 | 2;
    name: string | null;
    players: { id: string; handle: string }[];
  }[];
  // The current result, round by round; null before the first one
  result: {
    version: number;
    winnerSlot: number | null;
    rounds: { scores: [number, number]; stats: RoundStatValue[] }[];
  } | null;
}

// "published": public and open for registration, with no bracket yet
export type TournamentStatus = "draft" | "published" | "running" | "finished";

export interface Tournament {
  id: string;
  slug: string;
  name: string;
  game: { id: string; name: string };
  description: string | null;
  rulesText: string | null;
  // Mixed: online stages, then a final on site
  venueMode: "online" | "onsite" | "mixed";
  // Address or place; null when online
  venue: string | null;
  // "player": solo tournament
  participantKind: "team" | "player";
  // What a team may bring; unused in a solo tournament
  teamMinStarters: number;
  teamMaxStarters: number;
  teamMaxSubstitutes: number;
  startsAt: string | null;
  endsAt: string | null;
  timezone: string;
  status: TournamentStatus;
  owner: { id: string; displayName: string };
}

// A team taking part in a tournament, with its seed once set
export interface TournamentTeam {
  id: string;
  name: string;
  tag: string | null;
  seed: number | null;
}

export type SeedingMode = "manual" | "auto";

// GET /tournaments/:id/bracket
// skipped: a grand final reset that is not needed
export type MatchState =
  "pending" | "decided" | "void" | "stale" | "conflict" | "skipped";

// Part of a stage: single elimination only has winners
export type BracketSide = "winners" | "losers" | "grand_final";

export type BracketFormat =
  "single_elim" | "double_elim" | "round_robin" | "swiss" | "ffa";

// GET /tournaments/:id/bracket/plan: the stage settings to start from,
// the tournament's own or those of the one it was copied from (`source`)
export interface BracketPlan {
  format: BracketFormat;
  seeding: SeedingMode;
  bestOf: number;
  grandFinalReset?: boolean;
  // Swiss or FFA rounds
  rounds?: number;
  groups?: number;
  points?: PointsScale;
  lobbySize?: number;
  placementPoints?: number[];
  cuts?: { afterRound: number; keep: number }[];
  finalStage?: {
    format: "single_elim" | "double_elim";
    seeding: SeedingMode;
    bestOf: number;
    perGroup: number;
    grandFinalReset?: boolean;
  };
}

export interface BracketPlanReply {
  source: { id: string; name: string } | null;
  plan: BracketPlan | null;
}

// Points of a round robin match
export interface PointsScale {
  win: number;
  draw: number;
  loss: number;
}

// What puts a team ahead of the next one on the same points
export type StandingTiebreak =
  | "buchholz"
  | "head_to_head"
  | "round_difference"
  | "rounds_won"
  | "best_placement"
  | "wins"
  | "seed";

export interface Standing {
  rank: number;
  team: { id: string; name: string; tag: string | null } | null;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  roundsWon: number;
  roundsLost: number;
  points: number;
  // Swiss only: the points of the opponents met
  buchholz: number | null;
  // FFA only: the best place in a lobby, null before the first result
  bestPlacement: number | null;
  // Null when the points already separate it from the next team
  tiebreak: StandingTiebreak | null;
}

// A group of a round robin stage; a Swiss stage has one, with everybody
export interface BracketGroup {
  id: string;
  name: string;
  // Ranks that go through to the next stage; empty for the last stage
  qualifying: number[];
  standings: Standing[];
  // Who sits out each round, with an odd number of teams: in a Swiss
  // stage, a bye that counts as a win
  rests: {
    round: number;
    team: { id: string; name: string; tag: string | null } | null;
  }[];
}

export interface MatchRef {
  id: string;
  label: string;
}

export type PredictionLock = "bye" | "teams-unknown" | "started" | "played";

export interface BracketSlot {
  position: number;
  // open: team not known yet; bye: no opponent
  state: "open" | "assigned" | "bye";
  seed: number | null;
  team: { id: string; name: string; tag: string | null } | null;
  score: number | null;
  // FFA lobbies only: the place in the lobby and the points it is worth,
  // null until the lobby is played
  placement?: number | null;
  points?: number | null;
  winner: boolean;
  // The match whose winner or loser takes this slot, or a rank in a group
  // of the stage before; null for a seed or a bye
  from: SlotFrom | null;
}

export type SlotFrom =
  | { kind: "winner" | "loser"; match: MatchRef }
  | {
      kind: "rank";
      stage: { position: number; name: string };
      // Null after a Swiss stage: its one group is everybody
      group: string | null;
      rank: number;
    };

export interface BracketMatch {
  id: string;
  label: string;
  position: number;
  // 1, 3 or 5; a best of 3 or 5 is entered as games won
  bestOf: number;
  // The group of a round robin match, null otherwise
  group: { id: string; name: string } | null;
  state: MatchState;
  // Where the winner and the loser play next; null when they do not
  winnerTo: MatchRef | null;
  loserTo: MatchRef | null;
  // False for a bye: decided without being played
  hasResult: boolean;
  // Planned start, ISO 8601 in UTC; null until an admin sets it
  scheduledAt: string | null;
  // Why the match takes no prediction now; null while it is open
  predictionLock: PredictionLock | null;
  slots: BracketSlot[];
}

export interface BracketRound {
  bracket: BracketSide;
  round: number;
  matches: BracketMatch[];
}

// An FFA stage: rounds of lobbies, made one at a time
export interface FfaSettings {
  rounds: number;
  // Most teams in a lobby
  lobbySize: number;
  // Points of the 1st, 2nd... place; a place past the list is worth 0
  points: number[];
  // After round afterRound, only the keep best play on
  cuts: { afterRound: number; keep: number }[];
}

// waiting: the stage before is not complete, so its teams are not known
export type StageState = "waiting" | "running" | "complete";

export interface StageSummary {
  position: number;
  name: string;
  format: BracketFormat;
  state: StageState;
}

// One stage: GET /tournaments/:id/bracket?stage=2, the stage being played
// without it
export interface Bracket {
  stage: {
    id: string;
    // 1 is the first stage
    position: number;
    name: string;
    format: BracketFormat;
    seeding: SeedingMode;
    // Round robin only
    points: PointsScale | null;
    // Swiss only: rounds in all, paired one at a time, so `rounds` may
    // list fewer
    swissRounds: number | null;
    // FFA only
    ffa: FfaSettings | null;
  };
  // In play order: winners bracket, losers bracket, grand final
  rounds: BracketRound[];
  // Round robin and Swiss only; empty for other formats
  groups: BracketGroup[];
  // Every stage of the tournament, in play order
  stages: StageSummary[];
}

// GET /me/predictions
export type PredictionStatus = "pending" | "correct" | "wrong" | "cancelled";

export interface PredictionTeam {
  id: string;
  name: string;
  tag: string | null;
}

export interface Prediction {
  id: string;
  tournament: { id: string; slug: string; name: string };
  match: {
    id: string;
    label: string;
    round: number;
    scheduledAt: string | null;
    teams: (PredictionTeam | null)[];
  };
  // Null when the picked team no longer plays the match
  team: PredictionTeam | null;
  // Exact score, in slot order
  score: [number, number] | null;
  status: PredictionStatus;
  points: number;
  locked: boolean;
}

// GET /tournaments/:id/questions: the Pick'em questions
export type QuestionTemplate =
  | "tournament_winner"
  | "finalists"
  | "final_place"
  | "last_round_matches"
  | "most_chosen_stat";

export type QuestionLock = "cancelled" | "closed" | "started" | "played";

export interface Question {
  id: string;
  template: QuestionTemplate;
  prompt: string;
  points: number;
  // How many options an answer picks
  picks: number;
  options: { id: string; label: string }[];
  // The time the admin chose; null follows the first match concerned
  locksAt: string | null;
  // reason is null while it takes answers; at is null without a known time
  lock: { reason: QuestionLock | null; at: string | null };
  // Someone answered: it can only be cancelled
  answered: boolean;
  cancelledReason: string | null;
}

// GET /tournaments/:id/question-templates: what the builder can ask
export interface QuestionOffers {
  hasBracket: boolean;
  templates: {
    template: QuestionTemplate;
    name: string;
    // final_place: who it can be about
    participants: { id: string; name: string }[];
    // most_chosen_stat: which statistic
    stats: { id: string; name: string }[];
  }[];
}

// GET /me/answers
export interface MyAnswer {
  tournament: { id: string; slug: string; name: string };
  question: Question;
  optionIds: string[];
  submittedAt: string;
}

// GET and PUT /tournaments/:id/scoring
export interface Scoring {
  pointsCorrectPick: number;
  exactScoreBonus: number;
  roundIncrement: number;
  // Nobody set the points of this tournament yet
  isDefault: boolean;
  updatedAt: string | null;
}

// GET /tournaments/:id/leaderboard
export interface LeaderboardEntry {
  rank: number;
  user: { id: string; displayName: string };
  points: number;
  correctPicks: number;
  predictions: number;
}

export interface Leaderboard {
  // Same version as the live events
  version: string;
  page: number;
  pageSize: number;
  total: number;
  entries: LeaderboardEntry[];
  // The signed-in user's own row, wherever it is
  me: LeaderboardEntry | null;
}

// GET /leaderboard: every public tournament together, without live events
export type OverallLeaderboard = Omit<Leaderboard, "version">;
