"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { MatchCard } from "@/components/match/match-card";
import { buttonClass } from "@/components/styles";
import type { Bracket, Tournament } from "@/lib/api/models";
import type { FeedMatch } from "@/lib/api/public-feed";
import { routes } from "@/lib/routes";
import { LiveTournament } from "./live-tournament";

// A tournament that starts or ends changes the list: the page is read
// again from the server this often. Results come by the live events.
export const LIST_REFRESH_MS = 60_000;

const noChange = () => () => {};
const onFullScreenChange = (changed: () => void) => {
  document.addEventListener("fullscreenchange", changed);
  return () => document.removeEventListener("fullscreenchange", changed);
};

export interface LiveEntry {
  tournament: Tournament;
  bracket: Bracket;
}

/**
 * The live dashboard: every running tournament at once, to follow from
 * anywhere or to project in a room. Public and read-only, with no admin
 * control; full screen hides the rest of the site.
 */
export function LiveDashboard({
  entries,
  upcoming,
}: {
  entries: LiveEntry[];
  // Shown when no tournament is running, so the page is never blank
  upcoming: FeedMatch[];
}) {
  const router = useRouter();
  const board = useRef<HTMLDivElement>(null);
  // Not in every browser (iPhone Safari): no button there
  const canFullScreen = useSyncExternalStore(
    noChange,
    () => document.fullscreenEnabled === true,
    () => false,
  );
  const fullScreen = useSyncExternalStore(
    onFullScreenChange,
    () => Boolean(document.fullscreenElement),
    () => false,
  );

  useEffect(() => {
    const timer = setInterval(() => router.refresh(), LIST_REFRESH_MS);
    return () => clearInterval(timer);
  }, [router]);

  const toggleFullScreen = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else {
      board.current?.requestFullscreen().catch(() => {});
    }
  };

  return (
    <div
      ref={board}
      // Full screen: the page background, room to breathe, larger text
      className="flex flex-col gap-8 bg-surface [&:fullscreen]:overflow-y-auto [&:fullscreen]:p-10 [&:fullscreen]:text-lg"
    >
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <h1 className="display">En direct</h1>
          <p className="text-ink-soft">
            Les matchs en cours, les derniers résultats et les classements de
            tous les tournois en cours, mis à jour en direct.
          </p>
        </div>
        {canFullScreen && (
          <button
            type="button"
            className={buttonClass}
            aria-pressed={fullScreen}
            onClick={toggleFullScreen}
          >
            {fullScreen ? "Quitter le plein écran" : "Plein écran"}
          </button>
        )}
      </div>

      {entries.length ? (
        entries.map(({ tournament, bracket }) => (
          <LiveTournament
            key={tournament.id}
            tournament={tournament}
            bracket={bracket}
          />
        ))
      ) : (
        <section
          aria-labelledby="live-empty"
          className="oc-card flex flex-col gap-4"
        >
          <h2 id="live-empty" className="title">
            Aucun tournoi en cours
          </h2>
          <p>
            Rien ne se joue en ce moment. La page se met à jour seule dès
            qu&apos;un tournoi commence.
          </p>
          {upcoming.length > 0 && (
            <>
              <h3 className="heading">Prochains matchs</h3>
              <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {upcoming.map((item) => (
                  <li key={item.match.id}>
                    <MatchCard
                      item={item}
                      tournament={item.tournament.name}
                      timeZone={item.tournament.timezone}
                      href={routes.tournament(item.tournament.slug)}
                    />
                  </li>
                ))}
              </ul>
            </>
          )}
          <Link
            href={routes.tournaments}
            className="oc-btn oc-btn--secondary self-start"
          >
            Voir tous les tournois
          </Link>
        </section>
      )}
    </div>
  );
}
