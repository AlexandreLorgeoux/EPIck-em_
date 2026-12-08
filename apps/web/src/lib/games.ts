import type {
  GameKind,
  ResultSheet,
  RoundStatValue,
  StatScope,
  StatType,
} from "@/lib/api/models";

export const gameKinds: { value: GameKind; label: string }[] = [
  { value: "esport", label: "Esport" },
  { value: "board_game", label: "Jeu de société" },
  { value: "sport", label: "Sport" },
  { value: "other", label: "Autre" },
];

export const statTypes: { value: StatType; label: string; hint: string }[] = [
  { value: "number", label: "Nombre", hint: "par exemple les éliminations" },
  {
    value: "choice",
    label: "Choix dans une liste",
    hint: "par exemple la carte ou le personnage",
  },
  { value: "player", label: "Joueur", hint: "par exemple le MVP" },
];

export const statScopes: { value: StatScope; label: string }[] = [
  { value: "round", label: "Par manche" },
  { value: "team", label: "Par équipe" },
  { value: "player", label: "Par joueur" },
];

const labelOf =
  <T extends string>(list: { value: T; label: string }[]) =>
  (value: T) =>
    list.find((item) => item.value === value)?.label ?? value;

export const kindLabel = labelOf(gameKinds);
export const typeLabel = labelOf(statTypes);
export const scopeLabel = labelOf(statScopes);

// "Ascent\n Bind \n\nHaven" gives ["Ascent", "Bind", "Haven"]
export const optionLines = (text: string) =>
  text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

// ---------------------------------------------------------------------------
// Result form: rounds and statistics
// ---------------------------------------------------------------------------

// The input of one statistic value. Its name is the API field the value
// is checked under, so an error lands next to it:
// "rounds.0.stats.<statId>", then ".<slot>" or ".<playerId>"
export interface StatInput {
  name: string;
  statId: string;
  slot?: 1 | 2;
  playerId?: string;
  // Who the value is about, for the label: a team or a player
  subject: string | null;
}

// Every value a round asks, in the order of the statistics: a round
// statistic once, a team one per team, a player one per player
export function statInputs(sheet: ResultSheet, round: number): StatInput[] {
  const base = (statId: string) => `rounds.${round}.stats.${statId}`;
  return sheet.stats.flatMap((stat): StatInput[] => {
    if (stat.scope === "round") {
      return [{ name: base(stat.id), statId: stat.id, subject: null }];
    }
    if (stat.scope === "team") {
      return sheet.teams.map((team) => ({
        name: `${base(stat.id)}.${team.slot}`,
        statId: stat.id,
        slot: team.slot,
        subject: team.name,
      }));
    }
    return sheet.teams.flatMap((team) =>
      team.players.map((player) => ({
        name: `${base(stat.id)}.${player.id}`,
        statId: stat.id,
        playerId: player.id,
        subject: player.handle,
      })),
    );
  });
}

// The value a saved result has for an input, to start a correction from
export function savedValue(
  sheet: ResultSheet,
  round: number,
  input: StatInput,
): string {
  const saved = sheet.result?.rounds[round]?.stats.find(
    (v) =>
      v.statId === input.statId &&
      v.slot === input.slot &&
      v.playerId === input.playerId,
  );
  return saved === undefined ? "" : String(saved.value);
}

// How many rounds the form shows: one for a best of 1, every game of a
// best-of (the last ones stay empty when the match ended early)
export const roundCount = (sheet: ResultSheet) => Math.max(1, sheet.bestOf);

// Whether the form has a detail to ask at all
export const asksRounds = (sheet: ResultSheet) =>
  sheet.bestOf > 1 || sheet.stats.length > 0;

const toNumber = (value: string) => (value === "" ? null : Number(value));

/**
 * The rounds to send with a result, from the form's values, or undefined
 * when the detail is left empty. A best of 1 takes the match score as its
 * round score. Empty rounds at the end (a 2–0 in a best of 3) are dropped;
 * an empty round in the middle is sent, for the API to point at it.
 */
export function roundsFromValues(
  sheet: ResultSheet,
  values: Record<string, string>,
  matchScores: [number | null, number | null],
) {
  const rounds = Array.from({ length: roundCount(sheet) }, (_, i) => {
    const stats: RoundStatValue[] = [];
    for (const input of statInputs(sheet, i)) {
      const raw = values[input.name]?.trim() ?? "";
      if (!raw) continue;
      const stat = sheet.stats.find((s) => s.id === input.statId)!;
      stats.push({
        statId: input.statId,
        ...(input.slot && { slot: input.slot }),
        ...(input.playerId && { playerId: input.playerId }),
        value: stat.type === "number" ? Number(raw) : raw,
      });
    }
    const scores: [number | null, number | null] =
      sheet.bestOf === 1
        ? matchScores
        : [
            toNumber(values[`rounds.${i}.scores.0`]?.trim() ?? ""),
            toNumber(values[`rounds.${i}.scores.1`]?.trim() ?? ""),
          ];
    const empty =
      !stats.length && (sheet.bestOf === 1 || scores.every((s) => s === null));
    return { scores, stats, empty };
  });
  while (rounds.length && rounds[rounds.length - 1].empty) rounds.pop();
  if (!rounds.length) return undefined;
  return rounds.map(({ scores, stats }) => ({
    scores,
    ...(stats.length && { stats }),
  }));
}
