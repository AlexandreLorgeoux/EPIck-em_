"use client";

import { useId } from "react";
import { controlClass } from "@/components/styles";

// As typed: the API explains a wrong value
export interface FfaChoice {
  rounds: string;
  lobbySize: string;
  // "10, 7, 5"
  points: string;
  // Teams kept after each round; empty keeps everybody
  cuts: Record<number, string>;
}

export const defaultFfa: FfaChoice = {
  rounds: "3",
  lobbySize: "16",
  points: "10, 7, 5, 4, 3, 2, 1",
  cuts: {},
};

// What POST /tournaments/:id/bracket takes for an FFA stage
export function ffaBody(choice: FfaChoice) {
  return {
    rounds: Number(choice.rounds),
    lobbySize: Number(choice.lobbySize),
    placementPoints: choice.points
      .split(/[,;\s]+/)
      .filter(Boolean)
      .map(Number),
    cuts: Object.entries(choice.cuts)
      .filter(
        ([round, keep]) => keep.trim() && Number(round) < Number(choice.rounds),
      )
      .map(([round, keep]) => ({
        afterRound: Number(round),
        keep: Number(keep),
      })),
  };
}

/**
 * An FFA stage: how many rounds, how many teams per lobby, the points of
 * each place, and the cuts that keep only the best for the next round.
 */
export function FfaSettings({
  teams,
  value,
  onChange,
}: {
  teams: number;
  value: FfaChoice;
  onChange: (next: FfaChoice) => void;
}) {
  const ids = { rounds: useId(), size: useId(), points: useId(), cut: useId() };
  const set = (patch: Partial<FfaChoice>) => onChange({ ...value, ...patch });
  const size = Number(value.lobbySize);
  // Said only for a size the API takes
  const lobbies =
    Number.isInteger(size) && size >= 2 && size <= 16
      ? Math.ceil(Math.max(teams, 1) / size)
      : null;
  // Rounds after which a cut can come: all but the last, up to 20
  const rounds = Math.min(20, Math.max(1, Math.floor(Number(value.rounds))));

  return (
    <fieldset className="flex flex-col gap-4">
      <legend className="oc-field__label">FFA</legend>
      <div className="flex flex-col gap-1">
        <label htmlFor={ids.rounds} className="oc-field__label">
          Nombre de manches
        </label>
        <input
          id={ids.rounds}
          type="number"
          inputMode="numeric"
          min={1}
          max={20}
          step={1}
          value={value.rounds}
          onChange={(event) => set({ rounds: event.target.value })}
          className={`${controlClass} w-28 tabular-nums`}
        />
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor={ids.size} className="oc-field__label">
          Équipes par lobby
        </label>
        <p id={`${ids.size}-hint`} className="oc-field__hint">
          {lobbies
            ? `De 2 à 16. Avec ${teams} équipes : ${lobbies} ${lobbies > 1 ? "lobbies" : "lobby"} à la première manche, équilibrés selon le seeding.`
            : "De 2 à 16."}
        </p>
        <input
          id={ids.size}
          type="number"
          inputMode="numeric"
          min={2}
          max={16}
          step={1}
          value={value.lobbySize}
          aria-describedby={`${ids.size}-hint`}
          onChange={(event) => set({ lobbySize: event.target.value })}
          className={`${controlClass} w-28 tabular-nums`}
        />
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor={ids.points} className="oc-field__label">
          Points par place
        </label>
        <p id={`${ids.points}-hint`} className="oc-field__hint">
          De la 1re place à la dernière qui marque, séparés par des virgules :
          les places suivantes valent 0 point.
        </p>
        <input
          id={ids.points}
          type="text"
          inputMode="numeric"
          value={value.points}
          aria-describedby={`${ids.points}-hint`}
          onChange={(event) => set({ points: event.target.value })}
          className={`${controlClass} tabular-nums`}
        />
      </div>
      {rounds > 1 && (
        <fieldset className="flex flex-col gap-2">
          <legend className="oc-field__label">Coupures (facultatif)</legend>
          <p id={`${ids.cut}-hint`} className="oc-field__hint">
            Le nombre d&apos;équipes gardées pour la manche suivante. Vide :
            toutes continuent.
          </p>
          {Array.from({ length: rounds - 1 }, (_, i) => i + 1).map((round) => (
            <div key={round} className="flex flex-wrap items-center gap-2">
              <label htmlFor={`${ids.cut}-${round}`} className="w-56">
                Équipes gardées après la manche {round}
              </label>
              <input
                id={`${ids.cut}-${round}`}
                type="number"
                inputMode="numeric"
                min={2}
                step={1}
                value={value.cuts[round] ?? ""}
                aria-describedby={`${ids.cut}-hint`}
                onChange={(event) =>
                  set({
                    cuts: { ...value.cuts, [round]: event.target.value },
                  })
                }
                className={`${controlClass} w-28 tabular-nums`}
              />
            </div>
          ))}
        </fieldset>
      )}
    </fieldset>
  );
}
