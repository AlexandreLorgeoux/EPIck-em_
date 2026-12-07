import { useQuery } from '@tanstack/react-query';

import { ApiError, apiGet } from './client';
import type { Bracket, Leaderboard, Tournament } from './models';

export const LEADERBOARD_PAGE_SIZE = 20;

// Public data changes when an admin saves a result: a short stale time is
// enough until the live transport lands (WebSocket, ADR 0003).
const publicQuery = {
  staleTime: 30_000,
  retry: (count: number, error: Error) =>
    count < 1 && !(error instanceof ApiError && error.status === 404),
};

export const queryKeys = {
  tournaments: ['tournaments'] as const,
  tournament: (slug: string) => ['tournament', slug] as const,
  bracket: (id: string) => ['tournament', id, 'bracket'] as const,
  leaderboard: (id: string, page: number) =>
    ['tournament', id, 'leaderboard', page] as const,
};

export function useTournaments() {
  return useQuery({
    ...publicQuery,
    queryKey: queryKeys.tournaments,
    queryFn: () => apiGet<Tournament[]>('/tournaments'),
  });
}

export function useTournament(slug: string) {
  return useQuery({
    ...publicQuery,
    queryKey: queryKeys.tournament(slug),
    queryFn: () => apiGet<Tournament>(`/tournaments/${encodeURIComponent(slug)}`),
    enabled: slug.length > 0,
  });
}

export function useBracket(tournamentId: string | undefined) {
  return useQuery({
    ...publicQuery,
    queryKey: queryKeys.bracket(tournamentId ?? ''),
    queryFn: () =>
      apiGet<Bracket>(`/tournaments/${tournamentId}/bracket`),
    enabled: Boolean(tournamentId),
  });
}

export function useLeaderboard(
  tournamentId: string | undefined,
  page: number,
  enabled = true,
) {
  return useQuery({
    ...publicQuery,
    queryKey: queryKeys.leaderboard(tournamentId ?? '', page),
    queryFn: () =>
      apiGet<Leaderboard>(`/tournaments/${tournamentId}/leaderboard`, {
        query: { page, pageSize: LEADERBOARD_PAGE_SIZE },
      }),
    enabled: Boolean(tournamentId) && enabled,
  });
}
