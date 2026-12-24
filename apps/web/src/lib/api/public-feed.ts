import { championOf } from "@/components/bracket/bracket-text";
import type { Bracket, Tournament } from "./models";
import { getPublicTournament, getPublicTournaments } from "./public";
import { matchFeed, type MatchInContext } from "@/lib/matches";

export interface FeedMatch extends MatchInContext {
  tournament: Tournament;
}

export interface TournamentSummary {
  tournament: Tournament;
  // Null until it is generated
  bracket: Bracket | null;
  live: number;
  champion: string | null;
}

/**
 * What the home and live pages show, across the public tournaments: matches live,
 * the next ones by start time, and each tournament with its live count or
 * its champion. Built from the cached public reads, so it costs nothing
 * more than the tournament pages.
 */
export async function getPublicFeed({ upcoming = 6 } = {}) {
  const tournaments = await getPublicTournaments();
  const details = await Promise.all(
    tournaments.map((t) => getPublicTournament(t.slug).catch(() => null)),
  );
  const live: FeedMatch[] = [];
  const next: FeedMatch[] = [];
  const summaries: TournamentSummary[] = [];
  tournaments.forEach((tournament, i) => {
    const bracket = details[i]?.bracket ?? null;
    const feed = bracket ? matchFeed(bracket, { upcoming, played: 0 }) : null;
    if (feed && tournament.status === "running") {
      live.push(...feed.live.map((item) => ({ ...item, tournament })));
      next.push(...feed.upcoming.map((item) => ({ ...item, tournament })));
    }
    summaries.push({
      tournament,
      bracket,
      live: feed?.live.length ?? 0,
      champion: bracket ? championOf(bracket) : null,
    });
  });
  const start = (m: FeedMatch) =>
    m.match.scheduledAt
      ? Date.parse(m.match.scheduledAt)
      : Number.POSITIVE_INFINITY;
  return {
    live,
    upcoming: next.sort((a, b) => start(a) - start(b)).slice(0, upcoming),
    running: summaries.filter((s) => s.tournament.status === "running"),
    finished: summaries.filter((s) => s.tournament.status === "finished"),
  };
}
