import Link from "next/link";
import { Icon } from "@/components/brand/icon";
import { StatusBadge, formatDate } from "@/components/tournament-status";
import type { Tournament } from "@/lib/api/models";
import { routes } from "@/lib/routes";

// A tournament in a list: its name as the link, its state in words, and
// what is happening in it (matches live, or who won)
export function TournamentCard({
  tournament,
  live = 0,
  champion = null,
}: {
  tournament: Tournament;
  live?: number;
  champion?: string | null;
}) {
  return (
    <article className="oc-card h-full content-start">
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge status={tournament.status} />
        {live > 0 && (
          <span className="oc-badge oc-badge--live">
            <span className="oc-live__dot" aria-hidden="true" />
            {live} {live > 1 ? "matchs" : "match"} en direct
          </span>
        )}
      </div>
      <h3 className="heading">
        <Link
          href={routes.tournament(tournament.slug)}
          className="underline underline-offset-4"
        >
          {tournament.name}
        </Link>
      </h3>
      <p className="text-ink-soft">
        {tournament.game.name}
        {" · "}
        {tournament.startsAt
          ? `début ${formatDate(tournament.startsAt)}`
          : "date à annoncer"}
      </p>
      {champion && (
        <p className="inline-flex items-center gap-2 font-bold text-brand">
          <Icon name="check" />
          Vainqueur : {champion}
        </p>
      )}
    </article>
  );
}
