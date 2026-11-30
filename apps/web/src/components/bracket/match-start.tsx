import type { BracketMatch } from "@/lib/api/models";
import { formatInZone, zoneName } from "@/lib/time/zoned";

// When a match starts, in the tournament's zone, named for screen readers
export function MatchStart({
  match,
  timeZone,
}: {
  match: BracketMatch;
  timeZone: string;
}) {
  if (match.slots.some((slot) => slot.state === "bye")) return null;
  if (!match.scheduledAt)
    return match.hasResult ? (
      // Played without a planned time: nothing left to define
      <span className="text-ink-soft">
        <span aria-hidden="true">—</span>
        <span className="sr-only">Pas d&apos;horaire</span>
      </span>
    ) : (
      <span className="text-ink-soft">Horaire à définir</span>
    );
  return (
    <time dateTime={match.scheduledAt}>
      {formatInZone(match.scheduledAt, timeZone)}
      <span className="sr-only"> (heure de {zoneName(timeZone)})</span>
    </time>
  );
}
