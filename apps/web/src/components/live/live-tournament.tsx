"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { announceChanges } from "@/components/bracket/bracket-text";
import { StandingsTable } from "@/components/bracket/standings-table";
import { rankText } from "@/components/leaderboard/leaderboard-text";
import { MatchCard } from "@/components/match/match-card";
import { pointsText } from "@/components/predictions/prediction-text";
import { api } from "@/lib/api/client";
import type { Bracket, Leaderboard, Tournament } from "@/lib/api/models";
import { useAnnouncer } from "@/lib/live/use-announcer";
import { useMatchStartRefresh } from "@/lib/live/use-match-start-refresh";
import { useTournamentStream } from "@/lib/live/use-tournament-stream";
import { matchFeed } from "@/lib/matches";
import { routes } from "@/lib/routes";
import { LiveStatus } from "./live-status";

// Enough to read from the back of a room
const TOP = 5;
const LAST_RESULTS = 3;

/**
 * One running tournament on the live dashboard: its live matches, its
 * last results and a snapshot of the standings, kept up to date by its
 * live events. Changes are said politely, named after the tournament,
 * since several tournaments share the page.
 */
export function LiveTournament({
  tournament,
  bracket: initial,
}: {
  tournament: Pick<Tournament, "id" | "slug" | "name" | "timezone" | "game">;
  // From the page, which is cached: read again as soon as possible
  bracket: Bracket;
}) {
  const { id, slug, name, timezone } = tournament;
  const [bracket, setBracket] = useState(initial);
  const [ranking, setRanking] = useState<Leaderboard | null>(null);
  const { message, announce } = useAnnouncer();
  const said = useRef(initial);
  const latest = useRef(initial);

  const readRanking = useCallback(
    async () =>
      setRanking(
        await api.get<Leaderboard>(`/tournaments/${id}/leaderboard`, {
          query: { page: 1, pageSize: TOP },
        }),
      ),
    [id],
  );

  const read = useCallback(async () => {
    const [fresh] = await Promise.all([
      api.get<Bracket>(`/tournaments/${id}/bracket`),
      readRanking(),
    ]);
    latest.current = fresh;
    setBracket(fresh);
  }, [id, readRanking]);

  // The ranking is not in the cached page: read at once, then the live
  // events keep it fresh
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- set after the call
    readRanking().catch(() => {});
  }, [readRanking]);

  const status = useTournamentStream(
    id,
    useCallback(async () => {
      await read();
      announce(() => {
        const text = announceChanges(said.current, latest.current);
        said.current = latest.current;
        return text && `${name} : ${text}`;
      });
    }, [read, announce, name]),
  );
  useMatchStartRefresh(bracket, read);

  const feed = matchFeed(bracket, { upcoming: 0, played: LAST_RESULTS });
  const href = routes.tournament(slug);
  const heading = `live-${id}`;

  return (
    <section
      aria-labelledby={heading}
      className="oc-card flex flex-col gap-6 [content-visibility:auto]"
    >
      <header className="flex flex-col gap-1">
        <h2 id={heading} className="title break-words">
          <Link href={href} className="underline-offset-4 hover:underline">
            {name}
          </Link>
        </h2>
        <p className="text-ink-soft">
          {tournament.game.name} · {bracket.stage.name}
        </p>
        <LiveStatus status={status} announcement={message} />
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="flex flex-col gap-6">
          <div className="flex flex-col gap-3">
            <h3 className="heading">En direct</h3>
            {feed.live.length ? (
              <ul className="grid gap-4 xl:grid-cols-2">
                {feed.live.map((item) => (
                  <li key={item.match.id}>
                    <MatchCard item={item} timeZone={timezone} href={href} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-ink-soft">
                Aucun match en cours dans ce tournoi : le prochain
                s&apos;affichera ici dès son coup d&apos;envoi.
              </p>
            )}
          </div>
          <div className="flex flex-col gap-3">
            <h3 className="heading">Derniers résultats</h3>
            {feed.played.length ? (
              <ul className="grid gap-4 xl:grid-cols-2">
                {feed.played.map((item) => (
                  <li key={item.match.id}>
                    <MatchCard item={item} timeZone={timezone} href={href} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-ink-soft">
                Aucun résultat pour l&apos;instant.
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-6">
          {bracket.groups.map((group) => (
            <div key={group.id} className="flex flex-col gap-3">
              <StandingsTable
                id={`${heading}-${group.id}`}
                title={
                  bracket.groups.length > 1
                    ? `Classement · ${group.name}`
                    : "Classement"
                }
                standings={group.standings.slice(0, TOP)}
                columns={[
                  { title: "Joués", cell: (row) => row.played },
                  { title: "Points", cell: (row) => row.points, main: true },
                ]}
              />
            </div>
          ))}
          <div className="flex flex-col gap-3">
            <h3 className="heading">Meilleurs pronostiqueurs</h3>
            {ranking?.entries.length ? (
              <ol className="flex flex-col gap-2">
                {ranking.entries.map((entry) => (
                  <li
                    key={entry.user.id}
                    className="flex items-baseline justify-between gap-3"
                  >
                    <span className="min-w-0 break-words">
                      <span className="tabular font-bold">
                        {rankText(entry.rank)}
                      </span>{" "}
                      {entry.user.displayName}
                    </span>
                    <span className="tabular shrink-0">
                      {pointsText(entry.points)}
                    </span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-ink-soft">
                {ranking
                  ? "Personne n'a encore de points dans ce tournoi."
                  : "Chargement du classement…"}
              </p>
            )}
            <Link
              href={routes.leaderboard(slug)}
              className="underline underline-offset-4"
            >
              Tout le classement
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
