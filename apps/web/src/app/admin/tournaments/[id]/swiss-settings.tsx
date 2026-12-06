"use client";

import { useId } from "react";
import { controlClass } from "@/components/styles";

// Enough rounds for a single team to win them all, as the API defaults
export const defaultSwissRounds = (teams: number) =>
  Math.max(1, Math.ceil(Math.log2(Math.max(teams, 2))));

// Past this, two teams would have to meet twice
export const maxSwissRounds = (teams: number) => Math.max(1, teams - 1);

/**
 * The number of rounds of a Swiss stage. Null keeps the default, which
 * follows the number of teams.
 */
export function SwissSettings({
  teams,
  value,
  onChange,
}: {
  teams: number;
  value: number | null;
  onChange: (rounds: number | null) => void;
}) {
  const id = useId();
  const fallback = defaultSwissRounds(teams);
  const most = maxSwissRounds(teams);
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="oc-field__label">
        Nombre de rondes
      </label>
      <p id={`${id}-hint`} className="oc-field__hint">
        {fallback} par défaut avec {teams} équipes : assez pour qu&apos;une
        seule équipe gagne toutes ses rondes. {most} au plus, sinon deux équipes
        se rencontreraient deux fois.
      </p>
      <input
        id={id}
        type="number"
        inputMode="numeric"
        min={1}
        max={most}
        step={1}
        value={value ?? fallback}
        aria-describedby={`${id}-hint`}
        onChange={(event) =>
          onChange(Math.min(most, Math.max(1, Number(event.target.value))))
        }
        className={`${controlClass} w-28 tabular-nums`}
      />
    </div>
  );
}
