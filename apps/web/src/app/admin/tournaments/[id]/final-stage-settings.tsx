"use client";

import { useId } from "react";
import { ordinal } from "@/components/bracket/bracket-text";
import { controlClass } from "@/components/styles";
import type { SeedingMode } from "@/lib/api/models";
import { groupName } from "./round-robin-settings";

export interface FinalStageChoice {
  enabled: boolean;
  format: "single_elim" | "double_elim";
  // auto: the first of every group, then the second...; manual: the
  // admin places each qualified team in the bracket
  seeding: SeedingMode;
  perGroup: number;
  // manual: "A:1" for each seed of the bracket, best first
  placements: string[];
  bestOf: number;
  grandFinalReset: boolean;
}

export const defaultFinalStage: FinalStageChoice = {
  enabled: false,
  format: "single_elim",
  seeding: "auto",
  perGroup: 2,
  placements: [],
  bestOf: 1,
  grandFinalReset: true,
};

// The order the API uses in auto: the first of every group, then the second
const autoOrder = (groups: number, perGroup: number) =>
  Array.from({ length: perGroup * groups }, (_, i) => {
    const group = i % groups;
    return `${groupName(group)}:${Math.floor(i / groups) + 1}`;
  });

// The seeds of the bracket, best first: the admin's list while it fits
const placementsOf = (choice: FinalStageChoice, groups: number) =>
  choice.placements.length === choice.perGroup * groups
    ? choice.placements
    : autoOrder(groups, choice.perGroup);

const placeName = (place: string) => {
  const [group, rank] = place.split(":");
  return `${ordinal(Number(rank))} du groupe ${group}`;
};

// What POST /tournaments/:id/bracket takes as finalStage, or nothing
export function finalStageBody(choice: FinalStageChoice, groups: number) {
  if (!choice.enabled) return {};
  const { format, seeding, perGroup, bestOf, grandFinalReset } = choice;
  return {
    finalStage: {
      format,
      seeding,
      bestOf,
      ...(format === "double_elim" ? { grandFinalReset } : {}),
      ...(seeding === "auto"
        ? { perGroup }
        : {
            placements: placementsOf(choice, groups).map((place) => {
              const [group, rank] = place.split(":");
              return { group, rank: Number(rank) };
            }),
          }),
    },
  };
}

/**
 * The bracket after a round robin or a Swiss stage: its format, how many
 * teams of each group go through, and where they are placed. It opens
 * once every match of the first stage is played.
 */
export function FinalStageSettings({
  groups,
  smallest,
  value,
  onChange,
}: {
  // 1 for a Swiss stage
  groups: number;
  // Teams in the smallest group: no more can go through
  smallest: number;
  value: FinalStageChoice;
  onChange: (next: FinalStageChoice) => void;
}) {
  const ids = {
    enabled: useId(),
    perGroup: useId(),
    reset: useId(),
    bestOf: useId(),
    seeds: useId(),
  };
  const set = (patch: Partial<FinalStageChoice>) =>
    onChange({ ...value, ...patch });
  const most = Math.max(1, smallest);
  const placements = placementsOf(value, groups);
  const places = Array.from({ length: groups }, (_, group) =>
    Array.from(
      { length: most },
      (_, rank) => `${groupName(group)}:${rank + 1}`,
    ),
  ).flat();
  const swiss = groups === 1;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <label
          htmlFor={ids.enabled}
          className="flex min-h-11 items-center gap-2"
        >
          <input
            id={ids.enabled}
            type="checkbox"
            checked={value.enabled}
            aria-describedby={`${ids.enabled}-hint`}
            onChange={(event) => set({ enabled: event.target.checked })}
          />
          Ajouter une phase finale
        </label>
        <p id={`${ids.enabled}-hint`} className="oc-field__hint">
          Les meilleures équipes jouent ensuite un arbre. Il se remplit quand
          tous les matchs de la première phase sont joués, et suit chaque
          correction.
        </p>
      </div>

      {value.enabled && (
        <fieldset className="flex flex-col gap-4">
          <legend className="oc-field__label">Phase finale</legend>
          <fieldset className="flex flex-col gap-2">
            <legend className="oc-field__label">
              Format de la phase finale
            </legend>
            <label className="flex min-h-11 items-center gap-2">
              <input
                type="radio"
                name="final-format"
                checked={value.format === "single_elim"}
                onChange={() => set({ format: "single_elim" })}
              />
              Élimination simple
            </label>
            <label className="flex min-h-11 items-center gap-2">
              <input
                type="radio"
                name="final-format"
                checked={value.format === "double_elim"}
                onChange={() => set({ format: "double_elim" })}
              />
              Double élimination
            </label>
          </fieldset>
          {value.format === "double_elim" && (
            <label
              htmlFor={ids.reset}
              className="flex min-h-11 items-center gap-2"
            >
              <input
                id={ids.reset}
                type="checkbox"
                checked={value.grandFinalReset}
                onChange={(event) =>
                  set({ grandFinalReset: event.target.checked })
                }
              />
              Revanche en grande finale
            </label>
          )}

          <div className="flex flex-col gap-1">
            <label htmlFor={ids.perGroup} className="oc-field__label">
              {swiss ? "Nombre de qualifiés" : "Qualifiés par groupe"}
            </label>
            <p id={`${ids.perGroup}-hint`} className="oc-field__hint">
              {swiss
                ? `Les premiers du classement, ${most} au plus.`
                : `Les premiers de chaque groupe, ${most} au plus : le plus petit groupe a ${most} équipes.`}
            </p>
            <input
              id={ids.perGroup}
              type="number"
              inputMode="numeric"
              min={1}
              max={most}
              step={1}
              value={value.perGroup}
              aria-describedby={`${ids.perGroup}-hint`}
              onChange={(event) =>
                set({
                  perGroup: Math.min(
                    most,
                    Math.max(1, Number(event.target.value)),
                  ),
                })
              }
              className={`${controlClass} w-28 tabular-nums`}
            />
          </div>

          <fieldset className="flex flex-col gap-2">
            <legend className="oc-field__label">Placement des qualifiés</legend>
            <label className="flex min-h-11 items-center gap-2">
              <input
                type="radio"
                name="final-seeding"
                checked={value.seeding === "auto"}
                onChange={() => set({ seeding: "auto" })}
              />
              {swiss
                ? "Dans l'ordre du classement"
                : "Les premiers de groupe d'abord : avec 2 ou 4 groupes, deux équipes d'un même groupe ne se croisent pas au premier tour"}
            </label>
            <label className="flex min-h-11 items-center gap-2">
              <input
                type="radio"
                name="final-seeding"
                checked={value.seeding === "manual"}
                onChange={() => set({ seeding: "manual", placements })}
              />
              Je choisis la place de chaque tête de série
            </label>
          </fieldset>

          {value.seeding === "manual" && (
            <fieldset className="flex flex-col gap-2">
              <legend className="oc-field__label">
                Têtes de série de la phase finale
              </legend>
              <p className="oc-field__hint">
                La tête de série 1 affronte la dernière au premier tour, la 2
                l&apos;avant-dernière, et ainsi de suite.
              </p>
              <ol className="flex flex-col gap-2">
                {placements.map((place, i) => (
                  <li key={i} className="flex flex-wrap items-center gap-2">
                    <label
                      htmlFor={`${ids.seeds}-${i}`}
                      className="w-36 tabular-nums"
                    >
                      Tête de série {i + 1}
                    </label>
                    <select
                      id={`${ids.seeds}-${i}`}
                      value={place}
                      onChange={(event) => {
                        const next = [...placements];
                        next[i] = event.target.value;
                        set({ placements: next });
                      }}
                      className={controlClass}
                    >
                      {places.map((option) => (
                        <option key={option} value={option}>
                          {swiss
                            ? `${ordinal(Number(option.split(":")[1]))} du classement`
                            : placeName(option)}
                        </option>
                      ))}
                    </select>
                  </li>
                ))}
              </ol>
            </fieldset>
          )}

          <div className="flex flex-col gap-1">
            <label htmlFor={ids.bestOf} className="oc-field__label">
              Format des matchs de la phase finale
            </label>
            <select
              id={ids.bestOf}
              value={value.bestOf}
              onChange={(event) => set({ bestOf: Number(event.target.value) })}
              className={`${controlClass} self-start`}
            >
              <option value={1}>BO1 : une manche</option>
              <option value={3}>BO3 : deux manches gagnantes</option>
              <option value={5}>BO5 : trois manches gagnantes</option>
            </select>
          </div>
        </fieldset>
      )}
    </div>
  );
}
