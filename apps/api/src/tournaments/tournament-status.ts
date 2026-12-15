import type { TournamentLifecycle } from '../generated/prisma/enums.js';

export const TOURNAMENT_STATUSES = [
  'draft',
  'published',
  'running',
  'finished',
] as const;
export type TournamentStatus = (typeof TOURNAMENT_STATUSES)[number];

export interface MatchProgress {
  total: number;
  decided: number;
}

// Only the lifecycle is stored. The rest is derived from the matches
// (docs/data-model.md): a published tournament with no match yet is open
// for registration; once its bracket exists it is running, and finished
// when every match is decided (or, for a grand final reset, not needed).
export function tournamentStatus(
  lifecycle: TournamentLifecycle,
  progress: MatchProgress = { total: 0, decided: 0 },
): TournamentStatus {
  if (lifecycle === 'draft') return 'draft';
  if (lifecycle === 'archived') return 'finished';
  if (progress.total === 0) return 'published';
  return progress.decided === progress.total ? 'finished' : 'running';
}
