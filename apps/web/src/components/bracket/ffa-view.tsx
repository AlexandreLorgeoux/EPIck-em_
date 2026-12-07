import { useId, type ReactNode } from "react";
import type { Bracket, BracketMatch } from "@/lib/api/models";
import {
  matchStatus,
  needsAttention,
  placeName,
  placementPointsText,
} from "./bracket-text";
import { MatchAction } from "./match-parts";
import { MatchStart } from "./match-start";
import { StandingsTable, type StandingColumn } from "./standings-table";

const points = (n: number) => `${n} point${n > 1 ? "s" : ""}`;

/**
 * One lobby: its teams, ranked by placement with their points once it is
 * played, in slot order before. An ordered list is the text equivalent of
 * the result.
 */
function LobbyCard({
  match,
  onOpen,
  busy,
  renderPrediction,
  timeZone,
}: {
  match: BracketMatch;
  onOpen?: (match: BracketMatch, button: HTMLButtonElement) => void;
  busy?: boolean;
  renderPrediction?: (match: BracketMatch) => ReactNode;
  timeZone: string;
}) {
  const played = match.state === "decided" && match.hasResult;
  const slots = played
    ? [...match.slots].sort((a, b) => (a.placement ?? 0) - (b.placement ?? 0))
    : match.slots;
  const List = played ? "ol" : "ul";
  return (
    <li
      className={`oc-card flex flex-col gap-2 ${
        needsAttention(match) ? "border-2 border-dashed border-loss" : ""
      }`}
    >
      <p className="body-sm font-bold">
        {match.label}
        <span className="font-normal text-ink-soft">
          {" · "}
          <MatchStart match={match} timeZone={timeZone} />
        </span>
      </p>
      <List className="flex flex-col gap-1">
        {slots.map((slot) => (
          <li
            key={slot.position}
            className="flex items-baseline justify-between gap-2"
          >
            <span className="flex items-baseline gap-2">
              {played && slot.placement && (
                <span className="tabular w-10 shrink-0 text-ink-soft">
                  {placeName(slot.placement)}
                </span>
              )}
              <span className={slot.winner ? "font-bold" : undefined}>
                {slot.team?.name ?? "À déterminer"}
              </span>
            </span>
            {played && slot.points != null && (
              <span className="tabular shrink-0 font-bold">
                {points(slot.points)}
              </span>
            )}
          </li>
        ))}
      </List>
      <p className="body-sm text-ink-soft">{matchStatus(match)}</p>
      {renderPrediction?.(match)}
      {onOpen && <MatchAction match={match} onOpen={onOpen} disabled={busy} />}
    </li>
  );
}

/**
 * An FFA stage: the standings summed over the rounds, then each round's
 * lobbies. Rounds are made one at a time from the standings, so the next
 * one is announced until it exists.
 */
export function FfaView({
  bracket,
  onOpen,
  busy,
  renderPrediction,
  timeZone,
}: {
  bracket: Bracket;
  // Opens the result form of a lobby; left out, the view is read-only
  onOpen?: (match: BracketMatch, button: HTMLButtonElement) => void;
  busy?: boolean;
  renderPrediction?: (match: BracketMatch) => ReactNode;
  timeZone: string;
}) {
  const id = useId();
  const settings = bracket.stage.ffa!;
  const [group] = bracket.groups;
  // A team that sits out a round was cut after the round before
  const cutAfter = new Map<string, number>();
  for (const rest of group?.rests ?? []) {
    if (rest.team && !cutAfter.has(rest.team.id)) {
      cutAfter.set(rest.team.id, rest.round - 1);
    }
  }
  const columns: StandingColumn[] = [
    { title: "Points", cell: (row) => row.points, main: true },
    { title: "Lobbies joués", cell: (row) => row.played },
    { title: "Victoires", cell: (row) => row.wins },
    {
      title: "Meilleure place",
      cell: (row) =>
        row.bestPlacement === null ? "Aucune" : placeName(row.bestPlacement),
    },
    ...(settings.cuts.length
      ? [
          {
            title: "Statut",
            cell: (row) => {
              const round = row.team ? cutAfter.get(row.team.id) : undefined;
              return round ? `Éliminée après la manche ${round}` : "En course";
            },
          } satisfies StandingColumn,
        ]
      : []),
  ];
  const last = bracket.rounds.at(-1)?.round ?? 0;

  return (
    <div className="flex flex-col gap-10">
      <div className="body-sm flex flex-col gap-1 text-ink-soft">
        <p>
          {settings.rounds} manche{settings.rounds > 1 ? "s" : ""}, lobbies de{" "}
          {settings.lobbySize} équipes au plus. Points par place :{" "}
          {placementPointsText(settings.points)}. À égalité de points, la
          meilleure place départage, puis le nombre de victoires.
        </p>
        {settings.cuts.map((cut) => (
          <p key={cut.afterRound}>
            Après la manche {cut.afterRound}, seules les {cut.keep} premières
            équipes continuent.
          </p>
        ))}
      </div>
      {/* The scrolled table is already a region named "Classement" */}
      {group && (
        <div className="flex flex-col gap-4">
          <StandingsTable
            id={`${id}-standings`}
            title="Classement"
            level={2}
            standings={group.standings}
            columns={columns}
          />
        </div>
      )}
      <section aria-labelledby={`${id}-rounds`} className="flex flex-col gap-6">
        <h2 id={`${id}-rounds`} className="title">
          Manches
        </h2>
        {bracket.rounds.map((entry) => (
          <section
            key={entry.round}
            aria-label={`Manche ${entry.round}`}
            className="flex flex-col gap-2"
          >
            <h3 className="body font-bold">Manche {entry.round}</h3>
            <ul className="flex flex-col gap-3">
              {entry.matches.map((match) => (
                <LobbyCard
                  key={match.id}
                  match={match}
                  onOpen={onOpen}
                  busy={busy}
                  renderPrediction={renderPrediction}
                  timeZone={timeZone}
                />
              ))}
            </ul>
          </section>
        ))}
        {last < settings.rounds && (
          <p className="body-sm text-ink-soft">
            Manche {last + 1} : composée selon le classement quand la manche{" "}
            {last} sera terminée.
          </p>
        )}
      </section>
    </div>
  );
}
