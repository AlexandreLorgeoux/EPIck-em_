// Shapes of the objects the API returns, kept in line with
// apps/web/src/lib/api/models.ts and apps/api. A shared package can replace
// this file once the contract stabilises (ADR 0003).

export type TournamentStatus = 'draft' | 'running' | 'finished';

export interface Tournament {
  id: string;
  slug: string;
  name: string;
  game: { id: string; name: string };
  description: string | null;
  startsAt: string | null;
  endsAt: string | null;
  timezone: string;
  status: TournamentStatus;
  owner: { id: string; displayName: string };
}

export type SeedingMode = 'manual' | 'auto';
export type MatchState = 'pending' | 'decided' | 'void' | 'stale' | 'conflict';
export type PredictionLock = 'bye' | 'teams-unknown' | 'started' | 'played';

export interface BracketSlot {
  position: number;
  // open: team not known yet; bye: no opponent
  state: 'open' | 'assigned' | 'bye';
  seed: number | null;
  team: { id: string; name: string; tag: string | null } | null;
  score: number | null;
  winner: boolean;
}

export interface BracketMatch {
  id: string;
  label: string;
  position: number;
  state: MatchState;
  // False for a bye: decided without being played
  hasResult: boolean;
  // Why the match takes no prediction now; null while it is open
  predictionLock: PredictionLock | null;
  slots: BracketSlot[];
}

export interface Bracket {
  stage: { id: string; name: string; format: string; seeding: SeedingMode };
  rounds: { round: number; matches: BracketMatch[] }[];
}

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
