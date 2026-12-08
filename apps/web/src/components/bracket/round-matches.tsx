import type { ReactNode } from "react";
import type { BracketMatch } from "@/lib/api/models";
import { matchStatus, needsAttention } from "./bracket-text";
import { MatchStart } from "./match-start";
import { MatchAction, TeamLabel, scoreText } from "./match-parts";

/**
 * The matches of one round as a list of cards, and who sits it out: the
 * text equivalent of a round, for formats without a bracket (round robin,
 * Swiss).
 */
export function RoundMatches({
  title,
  label,
  level = 4,
  matches,
  rests,
  onOpen,
  busy,
  renderPrediction,
  timeZone,
}: {
  // Shown: "Journée 2"
  title: string;
  // Read by screen readers, when the title alone is ambiguous
  label?: string;
  level?: 3 | 4;
  matches: BracketMatch[];
  // "Au repos : Charlie"
  rests: string[];
  onOpen?: (match: BracketMatch, button: HTMLButtonElement) => void;
  busy?: boolean;
  renderPrediction?: (match: BracketMatch) => ReactNode;
  timeZone: string;
}) {
  if (!matches.length && !rests.length) return null;
  const Heading = level === 3 ? "h3" : "h4";
  return (
    <section aria-label={label ?? title} className="flex flex-col gap-2">
      <Heading className="body font-bold">{title}</Heading>
      <ul className="flex flex-col gap-3">
        {matches.map((match) => {
          // A draw is decided without a winner: both teams get "Nul"
          const decided = match.state === "decided" && match.hasResult;
          const draw = decided && !match.slots.some((slot) => slot.winner);
          return (
            <li
              key={match.id}
              className={`oc-card flex flex-col gap-2 ${
                needsAttention(match)
                  ? "border-2 border-dashed border-loss"
                  : ""
              }`}
            >
              <p className="body-sm font-bold">
                {match.label}
                <span className="font-normal text-ink-soft">
                  {" · "}
                  <MatchStart match={match} timeZone={timeZone} />
                </span>
              </p>
              <ul className="flex flex-col gap-1">
                {match.slots.map((slot) => (
                  <li
                    key={slot.position}
                    className="flex items-baseline justify-between gap-2"
                  >
                    <TeamLabel
                      slot={slot}
                      decided={decided}
                      draw={draw}
                      drops
                    />
                    {match.hasResult && (
                      <span className="tabular text-xl font-bold">
                        {slot.score ?? 0}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
              <p className="body-sm text-ink-soft">
                {matchStatus(match)}
                {match.hasResult && (
                  <span className="sr-only">, score {scoreText(match)}</span>
                )}
              </p>
              {renderPrediction?.(match)}
              {onOpen && (
                <MatchAction match={match} onOpen={onOpen} disabled={busy} />
              )}
            </li>
          );
        })}
      </ul>
      {rests.map((rest) => (
        <p key={rest} className="body-sm text-ink-soft">
          {rest}
        </p>
      ))}
    </section>
  );
}
