"use client";

import { useState, type ReactNode } from "react";
import type { Bracket, BracketMatch } from "@/lib/api/models";
import { BracketView } from "./bracket-view";
import { FfaView } from "./ffa-view";
import { GroupsView } from "./groups-view";
import { StageNav } from "./stage-nav";
import { SwissView } from "./swiss-view";
import { TableView } from "./table-view";

type View = "bracket" | "table";

const views: { value: View; label: string }[] = [
  { value: "bracket", label: "Arbre" },
  { value: "table", label: "Tableau" },
];

/**
 * The matches of a tournament as a bracket or as a table, which show the
 * same data; a round robin, Swiss or FFA stage has no bracket: standings
 * and a list of matches or lobbies. With several stages, `onStage` moves between them.
 * `children` goes between the switch and the matches (the admin's result
 * form). Without `onOpen`, the views are read-only.
 */
export function BracketSwitcher({
  bracket,
  onOpen,
  busy,
  renderPrediction,
  timeZone,
  onStage,
  children,
}: {
  bracket: Bracket;
  // Shows another stage, by position
  onStage?: (position: number) => void;
  // The tournament's: start times are shown in it
  timeZone: string;
  onOpen?: (match: BracketMatch, button: HTMLButtonElement) => void;
  busy?: boolean;
  // The visitor's prediction on a match, shown in both views
  renderPrediction?: (match: BracketMatch) => ReactNode;
  children?: ReactNode;
}) {
  const [view, setView] = useState<View>("bracket");
  const format = bracket.stage.format;
  if (format === "round_robin" || format === "swiss" || format === "ffa") {
    const Standings =
      format === "swiss" ? SwissView : format === "ffa" ? FfaView : GroupsView;
    return (
      <>
        {onStage && (
          <StageNav bracket={bracket} onStage={onStage} busy={busy} />
        )}
        {children}
        <Standings
          bracket={bracket}
          onOpen={onOpen}
          busy={busy}
          renderPrediction={renderPrediction}
          timeZone={timeZone}
        />
      </>
    );
  }
  const Matches = view === "bracket" ? BracketView : TableView;
  return (
    <>
      {onStage && <StageNav bracket={bracket} onStage={onStage} busy={busy} />}
      <div role="group" aria-label="Affichage" className="flex gap-2">
        {views.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={view === option.value}
            onClick={() => setView(option.value)}
            // Pressed: filled like the main action, and aria-pressed
            className={`oc-btn ${
              view === option.value ? "oc-btn--primary" : "oc-btn--secondary"
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
      {children}
      <Matches
        bracket={bracket}
        onOpen={onOpen}
        busy={busy}
        renderPrediction={renderPrediction}
        timeZone={timeZone}
      />
    </>
  );
}
