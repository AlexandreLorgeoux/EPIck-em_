import { useId, type ReactNode } from "react";
import type { Bracket, BracketMatch } from "@/lib/api/models";
import {
  nextSwissRound,
  qualifyingText,
  roundInSide,
  stageIsComplete,
} from "./bracket-text";
import { RoundMatches } from "./round-matches";
import {
  StandingsTable,
  qualifyColumn,
  roundColumns,
  type StandingColumn,
} from "./standings-table";

// A win is 1 point: the points are the wins, byes included
const columns: StandingColumn[] = [
  { title: "Victoires", cell: (row) => row.wins, main: true },
  { title: "Défaites", cell: (row) => row.losses },
  { title: "Buchholz", cell: (row) => row.buchholz ?? 0 },
  ...roundColumns,
];

/**
 * A Swiss stage: the standings, then each round paired so far. Rounds are
 * paired one at a time from the standings, so the next one is announced
 * until it exists.
 */
export function SwissView({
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
  const id = useId();
  const [group] = bracket.groups;
  const next = nextSwissRound(bracket);
  const total = bracket.stage.swissRounds;
  const qualifying = qualifyingText(bracket);
  return (
    <div className="flex flex-col gap-10">
      <p className="body-sm text-ink-soft">
        {total} ronde{total === 1 ? "" : "s"}. À chaque ronde, les équipes avec
        le même nombre de victoires se rencontrent, jamais deux fois. À égalité,
        le Buchholz départage : le total des victoires des adversaires
        rencontrés.{qualifying && ` ${qualifying}`}
      </p>
      {/* The scrolled table is already a region named "Classement" */}
      {group && (
        <div className="flex flex-col gap-4">
          <StandingsTable
            id={`${id}-standings`}
            title="Classement"
            level={2}
            standings={group.standings}
            columns={
              group.qualifying.length
                ? [
                    ...columns,
                    qualifyColumn(group.qualifying, stageIsComplete(bracket)),
                  ]
                : columns
            }
          />
        </div>
      )}
      <section aria-labelledby={`${id}-rounds`} className="flex flex-col gap-4">
        <h2 id={`${id}-rounds`} className="title">
          Rondes
        </h2>
        {bracket.rounds.map((entry) => (
          <RoundMatches
            key={entry.round}
            title={roundInSide(bracket, entry)}
            level={3}
            matches={entry.matches}
            rests={(group?.rests ?? [])
              .filter((r) => r.round === entry.round)
              .map((r) => `Exempt : ${r.team?.name}, victoire sans jouer`)}
            onOpen={onOpen}
            busy={busy}
            renderPrediction={renderPrediction}
            timeZone={timeZone}
          />
        ))}
        {next && (
          <p className="body-sm text-ink-soft">
            Ronde {next.round} :{" "}
            {next.left
              ? `appariée selon le classement quand la ronde ${next.round - 1} sera terminée.`
              : "en attente de l'appariement par l'organisateur."}
          </p>
        )}
      </section>
    </div>
  );
}
