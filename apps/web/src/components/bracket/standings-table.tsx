import type { ReactNode } from "react";
import type { Standing } from "@/lib/api/models";
import { tiebreakText } from "./bracket-text";

export interface StandingColumn {
  title: string;
  cell: (row: Standing) => ReactNode;
  // The column that ranks the teams
  main?: boolean;
}

export const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);

// Whether a team goes through to the next stage, in words: a place that
// qualifies, then, once the stage is complete, qualified or out
export const qualifyColumn = (
  qualifying: number[],
  complete: boolean,
): StandingColumn => ({
  title: "Qualification",
  cell: (row) =>
    qualifying.includes(row.rank)
      ? complete
        ? "Qualifiée"
        : "Place qualificative"
      : complete
        ? "Éliminée"
        : "",
});

// Rounds won and lost, and their difference: the same in every format
export const roundColumns: StandingColumn[] = [
  { title: "Manches", cell: (row) => `${row.roundsWon} – ${row.roundsLost}` },
  {
    title: "Différence",
    cell: (row) => signed(row.roundsWon - row.roundsLost),
  },
];

// A real table, scrolled sideways on small screens: one row per team
// reads better than blocks, and the team and its rank stay first. Under
// a team on the same points as the next one, why it is ahead.
export function StandingsTable({
  id,
  title,
  level = 3,
  standings,
  columns,
}: {
  id: string;
  title: string;
  level?: 2 | 3;
  standings: Standing[];
  // After the rank and the team
  columns: StandingColumn[];
}) {
  const Heading = level === 2 ? "h2" : "h3";
  return (
    <>
      <Heading id={id} className={level === 2 ? "title" : "heading"}>
        {title}
      </Heading>
      <div
        role="region"
        aria-labelledby={id}
        tabIndex={0}
        // relative: keeps hidden labels inside the scrolled area
        className="relative overflow-x-auto"
      >
        <table className="oc-table min-w-max" role="table" aria-labelledby={id}>
          <thead role="rowgroup">
            <tr role="row">
              {["Rang", "Équipe", ...columns.map((c) => c.title)].map(
                (column) => (
                  <th key={column} scope="col" role="columnheader">
                    {column}
                  </th>
                ),
              )}
            </tr>
          </thead>
          <tbody role="rowgroup">
            {standings.map((row, i) => {
              const next = standings[i + 1];
              return (
                <tr
                  key={row.team?.id ?? row.rank}
                  role="row"
                  className="align-top"
                >
                  <td role="cell" className="tabular">
                    {row.rank}
                  </td>
                  <th scope="row" role="rowheader" className="text-ink">
                    {row.team?.name}
                    {row.tiebreak && next && (
                      <span className="body-sm block max-w-52 font-normal whitespace-normal text-ink-soft">
                        {tiebreakText(row.tiebreak, next.team?.name ?? "")}
                      </span>
                    )}
                  </th>
                  {columns.map((column) => (
                    <td
                      key={column.title}
                      role="cell"
                      className={column.main ? "tabular font-bold" : "tabular"}
                    >
                      {column.cell(row)}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
