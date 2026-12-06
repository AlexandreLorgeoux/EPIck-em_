"use client";

import { useId } from "react";
import { controlClass } from "@/components/form-field";
import { FieldError } from "@/components/messages";
import type { ResultSheet } from "@/lib/api/models";
import {
  roundCount,
  savedValue,
  statInputs,
  type StatInput,
} from "@/lib/games";

// Labels of the detail's fields, by API field name, for the form's errors
export function roundLabels(sheet: ResultSheet): Record<string, string> {
  const labels: Record<string, string> = { rounds: "Manches" };
  for (let i = 0; i < roundCount(sheet); i++) {
    labels[`rounds.${i}.scores`] = `Score de la manche ${i + 1}`;
    for (const input of statInputs(sheet, i)) {
      labels[input.name] = inputLabel(sheet, input, i);
    }
  }
  return labels;
}

const inputLabel = (sheet: ResultSheet, input: StatInput, round: number) => {
  const stat = sheet.stats.find((s) => s.id === input.statId)!;
  const who = input.subject ? `, ${input.subject}` : "";
  return sheet.bestOf > 1
    ? `${stat.name}${who}, manche ${round + 1}`
    : `${stat.name}${who}`;
};

/**
 * The detail of a match, round by round: each game's score in a best-of,
 * and the statistics the game records. Everything is optional. A best of 1
 * takes the match score: only its statistics are asked.
 */
export function RoundDetails({
  sheet,
  errors,
}: {
  sheet: ResultSheet;
  errors: Record<string, string>;
}) {
  const id = useId();
  const multi = sheet.bestOf > 1;
  const teams = sheet.teams.map((t) => t.name ?? `Équipe ${t.slot}`);
  const players = sheet.teams.flatMap((t) => t.players);

  return (
    <fieldset className="flex flex-col gap-4">
      <legend className="oc-field__label">
        {multi ? "Détail des manches" : "Statistiques du match"}{" "}
        <span className="font-normal">(facultatif)</span>
      </legend>
      <p id={`${id}-hint`} className="oc-field__hint">
        {multi
          ? `Le score de chaque manche jouée${sheet.stats.length ? " et ses statistiques" : ""}. Laisse vides les manches non jouées.`
          : `Les statistiques de ${sheet.game.name}, à remplir si tu les as.`}
      </p>
      {errors.rounds && (
        <FieldError id={`${id}-rounds-error`}>{errors.rounds}</FieldError>
      )}

      {Array.from({ length: roundCount(sheet) }, (_, round) => {
        const scoresError = errors[`rounds.${round}.scores`];
        const saved = sheet.result?.rounds[round];
        const inputs = statInputs(sheet, round);
        const body = (
          <>
            {multi && (
              <div className="flex flex-wrap gap-4">
                {teams.map((team, slot) => {
                  const inputId = `${id}-r${round}-s${slot}`;
                  return (
                    <div key={slot} className="flex flex-col gap-1">
                      <label htmlFor={inputId}>
                        {team}, manche {round + 1}
                      </label>
                      <input
                        id={inputId}
                        name={`rounds.${round}.scores.${slot}`}
                        type="number"
                        inputMode="numeric"
                        min={0}
                        step={1}
                        defaultValue={saved?.scores[slot] ?? ""}
                        aria-invalid={scoresError ? true : undefined}
                        aria-describedby={
                          scoresError ? `${id}-r${round}-error` : undefined
                        }
                        className={`${controlClass} w-28 tabular-nums`}
                      />
                    </div>
                  );
                })}
              </div>
            )}
            {scoresError && (
              <FieldError id={`${id}-r${round}-error`}>
                {scoresError}
              </FieldError>
            )}
            {inputs.length > 0 && (
              <div className="grid gap-3 sm:grid-cols-2">
                {inputs.map((input) => (
                  <StatField
                    key={input.name}
                    id={`${id}-${input.name}`}
                    input={input}
                    label={inputLabel({ ...sheet, bestOf: 1 }, input, round)}
                    sheet={sheet}
                    players={players}
                    defaultValue={savedValue(sheet, round, input)}
                    error={errors[input.name]}
                  />
                ))}
              </div>
            )}
          </>
        );
        return multi ? (
          <fieldset
            key={round}
            className="flex flex-col gap-3 border-t border-line pt-3"
          >
            <legend className="heading">Manche {round + 1}</legend>
            {body}
          </fieldset>
        ) : (
          <div key={round} className="flex flex-col gap-3">
            {body}
          </div>
        );
      })}
    </fieldset>
  );
}

function StatField({
  id,
  input,
  label,
  sheet,
  players,
  defaultValue,
  error,
}: {
  id: string;
  input: StatInput;
  label: string;
  sheet: ResultSheet;
  players: { id: string; handle: string }[];
  defaultValue: string;
  error?: string;
}) {
  const stat = sheet.stats.find((s) => s.id === input.statId)!;
  const common = {
    id,
    name: input.name,
    defaultValue,
    "aria-invalid": error ? (true as const) : undefined,
    "aria-describedby": error ? `${id}-error` : undefined,
    className: controlClass,
  };
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id}>
        {label}
        {stat.hidden && <span className="font-normal"> (masquée)</span>}
      </label>
      {stat.type === "number" ? (
        <input
          {...common}
          type="number"
          inputMode="numeric"
          step={1}
          className={`${controlClass} tabular-nums`}
        />
      ) : (
        <select {...common}>
          <option value="">—</option>
          {stat.type === "choice"
            ? // A value saved before the list changed stays choosable
              [
                ...stat.options,
                ...(defaultValue && !stat.options.includes(defaultValue)
                  ? [defaultValue]
                  : []),
              ].map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))
            : players.map((player) => (
                <option key={player.id} value={player.id}>
                  {player.handle}
                </option>
              ))}
        </select>
      )}
      {error && <FieldError id={`${id}-error`}>{error}</FieldError>}
    </div>
  );
}
