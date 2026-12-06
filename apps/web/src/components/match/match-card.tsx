import Link from "next/link";
import { Icon } from "@/components/brand/icon";
import type { BracketMatch, BracketSlot } from "@/lib/api/models";
import { matchPhase, type MatchInContext } from "@/lib/matches";
import { slotOrigin } from "@/components/bracket/bracket-text";
import { RelativeTime } from "./relative-time";

// What a match card says about its state: the LIVE badge, when it starts,
// or that it is over. An icon and words, never a color alone.
function MatchState({
  match,
  timeZone,
}: {
  match: BracketMatch;
  timeZone: string;
}) {
  switch (matchPhase(match)) {
    case "live":
      return (
        <span className="oc-badge oc-badge--live">
          <span className="oc-live__dot" aria-hidden="true" />
          <span className="uppercase">En direct</span>
        </span>
      );
    case "played":
      return (
        <span className="oc-badge oc-badge--win">
          <Icon name="check" />
          Terminé
        </span>
      );
    case "upcoming":
      return match.scheduledAt ? (
        <span className="inline-flex items-center gap-1 text-ink">
          <Icon name="clock" />
          <RelativeTime iso={match.scheduledAt} timeZone={timeZone} />
        </span>
      ) : (
        <span>Horaire à définir</span>
      );
    default:
      return <span>En attente des équipes</span>;
  }
}

const teamName = (slot: BracketSlot) =>
  slot.team
    ? slot.team.name
    : slot.state === "bye"
      ? "Exempt"
      : slotOrigin(slot);

/**
 * One match, the same everywhere a list of matches shows (home page,
 * tournament overview): where it is played, its state, then one row per
 * team with its score. The winner is marked by an icon and a word, not
 * only by weight. With `href`, the teams and scores link there.
 */
export function MatchCard({
  item: { match, round },
  timeZone,
  tournament,
  href,
}: {
  item: MatchInContext;
  timeZone: string;
  // Named on the home page, where cards of several tournaments mix
  tournament?: string;
  href?: string;
}) {
  const phase = matchPhase(match);
  // A live match shows a score only once one is entered
  const scored = phase === "played" || phase === "live";
  const title = match.slots.every((slot) => slot.team)
    ? match.slots.map(teamName).join(" contre ")
    : match.label;
  const open = phase === "upcoming" && match.predictionLock === null;

  const rows = (
    <ul className="flex flex-col gap-2">
      {match.slots.map((slot) => {
        const won = slot.winner && phase === "played";
        return (
          <li
            key={slot.position}
            className="flex items-center justify-between gap-3"
          >
            <span
              className={`inline-flex min-w-0 items-center gap-2 ${
                won ? "font-bold" : ""
              } ${slot.team ? "" : "text-ink-soft"}`}
            >
              <span className="truncate">{teamName(slot)}</span>
              {won && (
                <span className="inline-flex items-center gap-1 text-brand">
                  <Icon name="check" />
                  <span className="body-sm">Vainqueur</span>
                </span>
              )}
            </span>
            {scored && slot.score !== null && (
              <span className="oc-match-card__score">{slot.score}</span>
            )}
          </li>
        );
      })}
    </ul>
  );

  return (
    <article
      className={`oc-card oc-match-card ${phase === "live" ? "oc-match-card--live" : ""}`}
    >
      <div className="oc-match__head">
        <p className="min-w-0">
          {tournament && <span className="font-bold">{tournament} · </span>}
          {round} · {match.label}
        </p>
        <MatchState match={match} timeZone={timeZone} />
      </div>

      <h3 className="sr-only">{title}</h3>

      {href ? (
        <Link
          href={href}
          aria-label={`${title} : voir le match`}
          className="oc-match-card__body"
        >
          {rows}
        </Link>
      ) : (
        rows
      )}

      {open && (
        <p className="body-sm inline-flex items-center gap-1 text-ink-soft">
          <Icon name="info" />
          Pronostics ouverts jusqu&apos;au début du match
        </p>
      )}
    </article>
  );
}
