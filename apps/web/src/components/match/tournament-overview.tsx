"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/brand/icon";
import { announceChanges, championOf } from "@/components/bracket/bracket-text";
import { LiveStatus } from "@/components/live/live-status";
import { api } from "@/lib/api/client";
import type { Bracket, Tournament } from "@/lib/api/models";
import { useAnnouncer } from "@/lib/live/use-announcer";
import { useTournamentStream } from "@/lib/live/use-tournament-stream";
import { matchFeed, type MatchInContext } from "@/lib/matches";
import { routes } from "@/lib/routes";
import { MatchCard } from "./match-card";

function Cards({
  items,
  timeZone,
  href,
}: {
  items: MatchInContext[];
  timeZone: string;
  href: string;
}) {
  return (
    <ul className="grid gap-4 sm:grid-cols-2">
      {items.map((item) => (
        <li key={item.match.id}>
          <MatchCard item={item} timeZone={timeZone} href={href} />
        </li>
      ))}
    </ul>
  );
}

/**
 * The first tab of a tournament: what is live, what comes next and the
 * last results, as match cards. Kept up to date by the live events, in
 * place, and changes are said politely to screen readers.
 */
export function TournamentOverview({
  tournament,
  bracket: initial,
}: {
  tournament: Pick<Tournament, "id" | "slug" | "timezone">;
  // From the page, which is cached: read again as soon as possible
  bracket: Bracket;
}) {
  const { id, slug, timezone } = tournament;
  const [bracket, setBracket] = useState(initial);
  const { message, announce } = useAnnouncer();
  // What listeners were last told about, and what was last read
  const said = useRef(initial);
  const latest = useRef(initial);

  const read = useCallback(async () => {
    const fresh = await api.get<Bracket>(`/tournaments/${id}/bracket`);
    latest.current = fresh;
    setBracket(fresh);
  }, [id]);

  const status = useTournamentStream(
    id,
    useCallback(async () => {
      await read();
      announce(() => {
        const text = announceChanges(said.current, latest.current);
        said.current = latest.current;
        return text;
      });
    }, [read, announce]),
  );

  // No event comes when a match starts: read again then, so it shows live
  useEffect(() => {
    const now = Date.now();
    const starts = bracket.rounds
      .flatMap((r) => r.matches)
      .filter((m) => m.predictionLock === null && m.scheduledAt)
      .map((m) => Date.parse(m.scheduledAt!) - now);
    if (!starts.length) return;
    const next = Math.min(...starts);
    const timer = setTimeout(
      () => read().catch(() => {}),
      next > 0 ? next + 1000 : 5000,
    );
    return () => clearTimeout(timer);
  }, [bracket, read]);

  const feed = matchFeed(bracket);
  const champion = championOf(bracket);
  const bracketHref = routes.tournamentBracket(slug);

  return (
    <div className="flex flex-col gap-8">
      <LiveStatus status={status} announcement={message} />

      {champion && (
        <p className="oc-card heading flex items-center gap-2 border-2 border-brand text-brand">
          <Icon name="check" />
          {champion} remporte le tournoi.
        </p>
      )}

      <section
        id="direct"
        aria-labelledby="live-heading"
        className="flex scroll-mt-20 flex-col gap-4"
      >
        <h2 id="live-heading" className="title">
          En direct
        </h2>
        {feed.live.length ? (
          <Cards items={feed.live} timeZone={timezone} href={bracketHref} />
        ) : (
          <p className="text-ink-soft">
            Aucun match en direct pour l&apos;instant.
          </p>
        )}
      </section>

      <section aria-labelledby="next-heading" className="flex flex-col gap-4">
        <h2 id="next-heading" className="title">
          À venir
        </h2>
        {feed.upcoming.length ? (
          <Cards items={feed.upcoming} timeZone={timezone} href={bracketHref} />
        ) : (
          <p className="text-ink-soft">
            Aucun autre match prévu : les prochains s&apos;ajoutent à chaque
            résultat.
          </p>
        )}
      </section>

      {feed.played.length > 0 && (
        <section
          aria-labelledby="results-heading"
          className="flex flex-col gap-4"
        >
          <h2 id="results-heading" className="title">
            Derniers résultats
          </h2>
          <Cards items={feed.played} timeZone={timezone} href={bracketHref} />
        </section>
      )}

      <Link href={bracketHref} className="oc-btn oc-btn--secondary self-start">
        Voir l&apos;arbre complet
      </Link>
    </div>
  );
}
