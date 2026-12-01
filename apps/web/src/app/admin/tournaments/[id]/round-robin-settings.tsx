"use client";

import { useId } from "react";
import { controlClass } from "@/components/styles";
import type { TournamentTeam } from "@/lib/api/models";

export interface RoundRobinChoice {
  groups: number;
  // snake: dealt by seed; manual: the admin picks each team's group
  draw: "snake" | "manual";
  // Manual groups: index of the group of each team
  groupOf: Record<string, number>;
  // As typed: the API explains a wrong value
  points: { win: string; draw: string; loss: string };
}

export const defaultRoundRobin: RoundRobinChoice = {
  groups: 1,
  draw: "snake",
  groupOf: {},
  points: { win: "3", draw: "1", loss: "0" },
};

export const groupName = (index: number) => String.fromCharCode(65 + index);

// What POST /tournaments/:id/bracket takes for a round robin
export function roundRobinBody(
  choice: RoundRobinChoice,
  teams: TournamentTeam[],
) {
  const points = {
    win: Number(choice.points.win),
    draw: Number(choice.points.draw),
    loss: Number(choice.points.loss),
  };
  if (choice.draw === "snake") {
    return { groups: choice.groups, groupDraw: "snake", points };
  }
  // Teams in seeding order inside each group, best first
  const groupTeams = Array.from({ length: choice.groups }, (_, group) =>
    teams
      .filter((team) => (choice.groupOf[team.id] ?? 0) === group)
      .map((team) => team.id),
  );
  return { groups: choice.groups, groupDraw: "manual", groupTeams, points };
}

/**
 * The groups of a round robin: how many, how teams are dealt into them,
 * and the points of a win, a draw and a loss.
 */
export function RoundRobinSettings({
  teams,
  value,
  onChange,
}: {
  // In seeding order
  teams: TournamentTeam[];
  value: RoundRobinChoice;
  onChange: (next: RoundRobinChoice) => void;
}) {
  const ids = { groups: useId(), points: useId() };
  const most = Math.max(1, Math.floor(teams.length / 2));
  const set = (patch: Partial<RoundRobinChoice>) =>
    onChange({ ...value, ...patch });
  const pointsFields = [
    ["win", "Victoire"],
    ["draw", "Nul"],
    ["loss", "Défaite"],
  ] as const;

  return (
    <fieldset className="flex flex-col gap-4">
      <legend className="oc-field__label">Poules</legend>
      <div className="flex flex-col gap-1">
        <label htmlFor={ids.groups} className="oc-field__label">
          Nombre de groupes
        </label>
        <p id={`${ids.groups}-hint`} className="oc-field__hint">
          Au moins 2 équipes par groupe : {most} groupe{most > 1 ? "s" : ""} au
          plus avec {teams.length} équipes.
        </p>
        <input
          id={ids.groups}
          type="number"
          inputMode="numeric"
          min={1}
          max={most}
          step={1}
          value={value.groups}
          aria-describedby={`${ids.groups}-hint`}
          onChange={(event) =>
            set({
              groups: Math.min(most, Math.max(1, Number(event.target.value))),
            })
          }
          className={`${controlClass} w-28 tabular-nums`}
        />
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="oc-field__label">Répartition</legend>
        <label className="flex min-h-11 items-center gap-2">
          <input
            type="radio"
            name="groupDraw"
            value="snake"
            checked={value.draw === "snake"}
            onChange={() => set({ draw: "snake" })}
          />
          En serpentin selon le seeding : 1, 2, 3 ouvrent les groupes, puis 4,
          5, 6 dans l&apos;ordre inverse
        </label>
        <label className="flex min-h-11 items-center gap-2">
          <input
            type="radio"
            name="groupDraw"
            value="manual"
            checked={value.draw === "manual"}
            onChange={() => set({ draw: "manual" })}
          />
          Je choisis le groupe de chaque équipe
        </label>
      </fieldset>

      {value.draw === "manual" && (
        <ul className="flex flex-col gap-2">
          {teams.map((team) => {
            const selectId = `${ids.groups}-${team.id}`;
            return (
              <li key={team.id} className="flex flex-wrap items-center gap-3">
                <label htmlFor={selectId} className="grow">
                  Groupe de {team.name}
                </label>
                <select
                  id={selectId}
                  value={value.groupOf[team.id] ?? 0}
                  onChange={(event) =>
                    set({
                      groupOf: {
                        ...value.groupOf,
                        [team.id]: Number(event.target.value),
                      },
                    })
                  }
                  className={controlClass}
                >
                  {Array.from({ length: value.groups }, (_, group) => (
                    <option key={group} value={group}>
                      Groupe {groupName(group)}
                    </option>
                  ))}
                </select>
              </li>
            );
          })}
        </ul>
      )}

      <fieldset className="flex flex-col gap-2">
        <legend className="oc-field__label">Points par match</legend>
        <div className="flex flex-wrap gap-4">
          {pointsFields.map(([field, label]) => (
            <div key={field} className="flex flex-col gap-1">
              <label htmlFor={`${ids.points}-${field}`}>{label}</label>
              <input
                id={`${ids.points}-${field}`}
                type="number"
                inputMode="numeric"
                min={0}
                max={100}
                step={1}
                value={value.points[field]}
                onChange={(event) =>
                  set({
                    points: { ...value.points, [field]: event.target.value },
                  })
                }
                className={`${controlClass} w-28 tabular-nums`}
              />
            </div>
          ))}
        </div>
      </fieldset>
    </fieldset>
  );
}
