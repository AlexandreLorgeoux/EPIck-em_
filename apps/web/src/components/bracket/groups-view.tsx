import { useId, type ReactNode } from "react";
import type { Bracket, BracketMatch } from "@/lib/api/models";
import {
  pointsText,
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

const columns: StandingColumn[] = [
  { title: "Points", cell: (row) => row.points, main: true },
  { title: "Joués", cell: (row) => row.played },
  { title: "Victoires", cell: (row) => row.wins },
  { title: "Nuls", cell: (row) => row.draws },
  { title: "Défaites", cell: (row) => row.losses },
  ...roundColumns,
];

/**
 * A round robin stage, group by group: the standings, then the matches of
 * each round as a list, which is also the text equivalent of the group.
 * The standings say in words why two teams on the same points are in
 * that order.
 */
export function GroupsView({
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
  const qualifying = qualifyingText(bracket);
  const complete = stageIsComplete(bracket);
  return (
    <div className="flex flex-col gap-10">
      {bracket.stage.points && (
        <p className="body-sm text-ink-soft">
          {pointsText(bracket.stage.points)}.{qualifying && ` ${qualifying}`}
        </p>
      )}
      {bracket.groups.map((group) => (
        <section
          key={group.id}
          aria-labelledby={`${id}-${group.id}`}
          className="flex flex-col gap-4"
        >
          <h2 id={`${id}-${group.id}`} className="title">
            Groupe {group.name}
          </h2>
          <StandingsTable
            id={`${id}-${group.id}-standings`}
            title={`Classement du groupe ${group.name}`}
            standings={group.standings}
            columns={
              group.qualifying.length
                ? [...columns, qualifyColumn(group.qualifying, complete)]
                : columns
            }
          />
          <h3 className="heading">Matchs du groupe {group.name}</h3>
          {bracket.rounds.map((entry) => (
            <RoundMatches
              key={entry.round}
              title={roundInSide(bracket, entry)}
              label={`${roundInSide(bracket, entry)}, groupe ${group.name}`}
              matches={entry.matches.filter((m) => m.group?.id === group.id)}
              rests={group.rests
                .filter((r) => r.round === entry.round)
                .map((r) => `Au repos : ${r.team?.name}`)}
              onOpen={onOpen}
              busy={busy}
              renderPrediction={renderPrediction}
              timeZone={timeZone}
            />
          ))}
        </section>
      ))}
    </div>
  );
}
