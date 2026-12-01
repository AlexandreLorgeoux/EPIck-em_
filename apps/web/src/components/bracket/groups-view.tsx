import { useId, type ReactNode } from "react";
import type {
  Bracket,
  BracketGroup,
  BracketMatch,
  BracketRound,
} from "@/lib/api/models";
import {
  matchStatus,
  needsAttention,
  pointsText,
  roundInSide,
  tiebreakText,
} from "./bracket-text";
import { MatchStart } from "./match-start";
import { MatchAction, TeamLabel, scoreText } from "./match-parts";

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
  return (
    <div className="flex flex-col gap-10">
      {bracket.stage.points && (
        <p className="body-sm text-ink-soft">
          {pointsText(bracket.stage.points)}.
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
          <Standings group={group} id={`${id}-${group.id}-standings`} />
          <h3 className="heading">Matchs du groupe {group.name}</h3>
          {bracket.rounds.map((entry) => (
            <GroupRound
              key={entry.round}
              bracket={bracket}
              entry={entry}
              group={group}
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

// A real table, scrolled sideways on small screens: one row per team
// reads better than blocks, and the team and its rank stay first
function Standings({ group, id }: { group: BracketGroup; id: string }) {
  const columns = [
    "Rang",
    "Équipe",
    "Points",
    "Joués",
    "Victoires",
    "Nuls",
    "Défaites",
    "Manches",
    "Différence",
  ];
  return (
    <>
      <h3 id={id} className="heading">
        Classement du groupe {group.name}
      </h3>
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
              {columns.map((title) => (
                <th key={title} scope="col" role="columnheader">
                  {title}
                </th>
              ))}
            </tr>
          </thead>
          <tbody role="rowgroup">
            {group.standings.map((row, i) => {
              const next = group.standings[i + 1];
              const difference = row.roundsWon - row.roundsLost;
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
                      <span className="body-sm block font-normal whitespace-normal text-ink-soft">
                        {tiebreakText(row.tiebreak, next.team?.name ?? "")}
                      </span>
                    )}
                  </th>
                  <td
                    role="cell"

                    className="tabular font-bold"
                  >
                    {row.points}
                  </td>
                  <td role="cell" className="tabular">
                    {row.played}
                  </td>
                  <td role="cell" className="tabular">
                    {row.wins}
                  </td>
                  <td role="cell" className="tabular">
                    {row.draws}
                  </td>
                  <td role="cell" className="tabular">
                    {row.losses}
                  </td>
                  <td role="cell" className="tabular">
                    {row.roundsWon} – {row.roundsLost}
                  </td>
                  <td role="cell" className="tabular">
                    {difference > 0 ? `+${difference}` : difference}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

// The matches of one group in one round, and who rests
function GroupRound({
  bracket,
  entry,
  group,
  onOpen,
  busy,
  renderPrediction,
  timeZone,
}: {
  bracket: Bracket;
  entry: BracketRound;
  group: BracketGroup;
  onOpen?: (match: BracketMatch, button: HTMLButtonElement) => void;
  busy?: boolean;
  renderPrediction?: (match: BracketMatch) => ReactNode;
  timeZone: string;
}) {
  const matches = entry.matches.filter((m) => m.group?.id === group.id);
  const rests = group.rests.filter((r) => r.round === entry.round);
  if (!matches.length && !rests.length) return null;
  const title = `${roundInSide(bracket, entry)}, groupe ${group.name}`;
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h4 className="body font-bold">{roundInSide(bracket, entry)}</h4>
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
        <p key={rest.team?.id} className="body-sm text-ink-soft">
          Au repos : {rest.team?.name}
        </p>
      ))}
    </section>
  );
}
