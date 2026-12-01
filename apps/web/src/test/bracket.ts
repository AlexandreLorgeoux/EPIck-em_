import type {
  Bracket,
  BracketMatch,
  BracketRound,
  BracketSlot,
} from "@/lib/api/models";

type LooseSlot = Omit<BracketSlot, "from"> & Partial<Pick<BracketSlot, "from">>;
type LooseMatch = Omit<
  BracketMatch,
  "bestOf" | "winnerTo" | "loserTo" | "slots"
> &
  Partial<Pick<BracketMatch, "bestOf" | "winnerTo" | "loserTo">> & {
    slots: LooseSlot[];
  };
type LooseRound = Omit<BracketRound, "bracket" | "matches"> &
  Partial<Pick<BracketRound, "bracket">> & { matches: LooseMatch[] };

/**
 * A single-elimination bracket as the API sends it, from a shorter
 * fixture: the paths (winnerTo, slot origins) follow the positions, as the
 * engine plans them, so matches 1 and 2 of a round feed match 1 of the
 * next. What the fixture gives (not null) is kept.
 */
export function singleElimination(
  fixture: Omit<Bracket, "rounds"> & { rounds: LooseRound[] },
): Bracket {
  const at = (round: number, position: number) =>
    fixture.rounds
      .find((r) => r.round === round)
      ?.matches.find((m) => m.position === position);
  const ref = (match: LooseMatch | undefined) =>
    match ? { id: match.id, label: match.label } : null;
  return {
    ...fixture,
    rounds: fixture.rounds.map((entry) => ({
      ...entry,
      bracket: entry.bracket ?? "winners",
      matches: entry.matches.map((match) => ({
        ...match,
        bestOf: match.bestOf ?? 1,
        winnerTo:
          match.winnerTo ??
          ref(at(entry.round + 1, Math.ceil(match.position / 2))),
        loserTo: match.loserTo ?? null,
        slots: match.slots.map((slot) => {
          const feeder = ref(
            at(entry.round - 1, 2 * (match.position - 1) + slot.position),
          );
          return {
            ...slot,
            from:
              slot.from ??
              (feeder ? { kind: "winner" as const, match: feeder } : null),
          };
        }),
      })),
    })),
  };
}
