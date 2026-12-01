import type {
  Bracket,
  BracketMatch,
  BracketRound,
  BracketSlot,
} from "@/lib/api/models";

type LooseSlot = Omit<BracketSlot, "from"> & Partial<Pick<BracketSlot, "from">>;
type LooseMatch = Omit<
  BracketMatch,
  "bestOf" | "group" | "winnerTo" | "loserTo" | "slots"
> &
  Partial<Pick<BracketMatch, "bestOf" | "group" | "winnerTo" | "loserTo">> & {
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
  fixture: Omit<Bracket, "stage" | "rounds" | "groups"> & {
    stage: Omit<Bracket["stage"], "points">;
    rounds: LooseRound[];
  },
): Bracket {
  const at = (round: number, position: number) =>
    fixture.rounds
      .find((r) => r.round === round)
      ?.matches.find((m) => m.position === position);
  const ref = (match: LooseMatch | undefined) =>
    match ? { id: match.id, label: match.label } : null;
  return {
    ...fixture,
    stage: { ...fixture.stage, points: null },
    groups: [],
    rounds: fixture.rounds.map((entry) => ({
      ...entry,
      bracket: entry.bracket ?? "winners",
      matches: entry.matches.map((match) => ({
        ...match,
        bestOf: match.bestOf ?? 1,
        group: match.group ?? null,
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

const team = (name: string) => ({ id: `id-${name}`, name, tag: null });

/**
 * A round robin of one group of three: Alpha and Bravo drew 1-1 (Match
 * 1), Alpha beat Charlie 2-0 (Match 2), Bravo against Charlie is still to
 * play (Match 3). One team rests each round.
 */
export function roundRobin(): Bracket {
  const group = { id: "g1", name: "A" };
  const slot = (
    position: number,
    name: string,
    extra: Partial<BracketSlot> = {},
  ): BracketSlot => ({
    position,
    state: "assigned",
    seed: null,
    team: team(name),
    score: null,
    winner: false,
    from: null,
    ...extra,
  });
  const match = (
    n: number,
    slots: BracketSlot[],
    extra: Partial<BracketMatch> = {},
  ): BracketMatch => ({
    id: `m${n}`,
    label: `Match ${n}`,
    position: 1,
    bestOf: 1,
    group,
    state: "pending",
    hasResult: false,
    scheduledAt: null,
    predictionLock: null,
    winnerTo: null,
    loserTo: null,
    slots,
    ...extra,
  });
  const played = { state: "decided" as const, hasResult: true };
  const row = (
    rank: number,
    name: string,
    counts: [number, number, number, number, number, number],
  ) => {
    const [wins, draws, losses, roundsWon, roundsLost, points] = counts;
    return {
      rank,
      team: team(name),
      played: wins + draws + losses,
      wins,
      draws,
      losses,
      roundsWon,
      roundsLost,
      points,
      tiebreak: null,
    };
  };
  return {
    stage: {
      id: "s1",
      name: "Poules",
      format: "round_robin",
      seeding: "auto",
      points: { win: 3, draw: 1, loss: 0 },
    },
    rounds: [
      {
        bracket: "winners",
        round: 1,
        matches: [
          match(
            1,
            [slot(1, "Alpha", { score: 1 }), slot(2, "Bravo", { score: 1 })],
            { ...played, predictionLock: "played" },
          ),
        ],
      },
      {
        bracket: "winners",
        round: 2,
        matches: [
          match(
            2,
            [
              slot(1, "Charlie", { score: 0 }),
              slot(2, "Alpha", { score: 2, winner: true }),
            ],
            { ...played, predictionLock: "played" },
          ),
        ],
      },
      {
        bracket: "winners",
        round: 3,
        matches: [match(3, [slot(1, "Bravo"), slot(2, "Charlie")])],
      },
    ],
    groups: [
      {
        ...group,
        standings: [
          row(1, "Alpha", [1, 1, 0, 3, 1, 4]),
          row(2, "Bravo", [0, 1, 0, 1, 1, 1]),
          row(3, "Charlie", [0, 0, 1, 0, 2, 0]),
        ],
        rests: [
          { round: 1, team: team("Charlie") },
          { round: 2, team: team("Bravo") },
          { round: 3, team: team("Alpha") },
        ],
      },
    ],
  };
}
