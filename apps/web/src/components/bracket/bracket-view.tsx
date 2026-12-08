import { useId, type ReactNode } from "react";
import type {
  Bracket,
  BracketMatch,
  BracketRound,
  BracketSide,
} from "@/lib/api/models";
import {
  matchStatus,
  needsAttention,
  nextText,
  roundInSide,
  sideName,
} from "./bracket-text";
import { MatchStart } from "./match-start";
import { MatchAction, TeamLabel, scoreText } from "./match-parts";

// The bracket drawn as columns of rounds. Wide brackets scroll
// sideways inside their own region, reachable with the keyboard. Double
// elimination draws its winners bracket, losers bracket and grand final
// one below the other, each under its own heading.
export function BracketView({
  bracket,
  onOpen,
  busy,
  renderPrediction,
  timeZone,
}: {
  bracket: Bracket;
  // Opens the result form of a match; left out, the view is read-only
  onOpen?: (match: BracketMatch, button: HTMLButtonElement) => void;
  busy?: boolean;
  renderPrediction?: (match: BracketMatch) => ReactNode;
  timeZone: string;
}) {
  const sides = [...new Set(bracket.rounds.map((r) => r.bracket))];
  const regionId = useId();
  const columns = (entries: BracketRound[], Title: "h2" | "h3") => {
    const MatchTitle = Title === "h2" ? "h3" : "h4";
    return (
      <ol className="flex min-w-max gap-6">
        {entries.map((entry) => (
          <li key={entry.round} className="flex w-72 flex-col gap-4">
            <Title className={Title === "h2" ? "title" : "heading"}>
              {roundInSide(bracket, entry)}
            </Title>
            <ul className="flex grow flex-col justify-around gap-4">
              {entry.matches.map((match) => {
                // Badges for played matches only: a bye is decided without a winner
                // in the sporting sense
                const decided = match.state === "decided" && match.hasResult;
                return (
                  <li
                    key={match.id}
                    // A match to correct gets a dashed loss border; its
                    // status says why in words
                    className={`oc-card ${
                      needsAttention(match)
                        ? "border-2 border-dashed border-loss"
                        : ""
                    }`}
                  >
                    <MatchTitle className="heading">{match.label}</MatchTitle>
                    <p className="body-sm">
                      <MatchStart match={match} timeZone={timeZone} />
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
                            drops={match.loserTo !== null}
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
                        <span className="sr-only">
                          , score {scoreText(match)}
                        </span>
                      )}
                    </p>
                    <p className="body-sm text-ink-soft">
                      {nextText(bracket, match)}
                    </p>
                    {renderPrediction?.(match)}
                    {onOpen && (
                      <MatchAction
                        match={match}
                        onOpen={onOpen}
                        disabled={busy}
                      />
                    )}
                  </li>
                );
              })}
            </ul>
          </li>
        ))}
      </ol>
    );
  };
  const ofSide = (side: BracketSide) =>
    bracket.rounds.filter((r) => r.bracket === side);

  return (
    <div
      role="region"
      aria-label="Arbre du tournoi"
      tabIndex={0}
      // relative: keeps hidden labels inside the scrolled area
      className="relative overflow-x-auto pb-4"
    >
      {sides.length === 1 ? (
        columns(bracket.rounds, "h2")
      ) : (
        <div className="flex flex-col gap-8">
          {sides.map((side) => (
            <section
              key={side}
              aria-labelledby={`${regionId}-${side}`}
              className="flex flex-col gap-4"
            >
              <h2 id={`${regionId}-${side}`} className="title">
                {sideName(side)}
              </h2>
              {columns(ofSide(side), "h3")}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
