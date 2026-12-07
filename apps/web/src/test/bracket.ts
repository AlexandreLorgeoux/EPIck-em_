import type {
  Bracket,
  BracketMatch,
  BracketRound,
  BracketSlot,
  Standing,
  StageSummary,
} from "@/lib/api/models";

// The stage list of a tournament with this one stage, being played
export const onlyStage = (
  stage: Pick<Bracket["stage"], "name" | "format">,
): StageSummary[] => [
  { position: 1, name: stage.name, format: stage.format, state: "running" },
];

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
  fixture: Omit<Bracket, "stage" | "rounds" | "groups" | "stages"> & {
    stage: Omit<
      Bracket["stage"],
      "points" | "swissRounds" | "ffa" | "position"
    > &
      Partial<Pick<Bracket["stage"], "position">>;
    rounds: LooseRound[];
    // One stage, being played, when left out
    stages?: Bracket["stages"];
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
    stage: {
      ...fixture.stage,
      position: fixture.stage.position ?? 1,
      points: null,
      swissRounds: null,
      ffa: null,
    },
    stages: fixture.stages ?? onlyStage(fixture.stage),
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
      buchholz: null,
      bestPlacement: null,
      tiebreak: null,
    };
  };
  return {
    stage: {
      id: "s1",
      position: 1,
      name: "Poules",
      format: "round_robin",
      seeding: "auto",
      points: { win: 3, draw: 1, loss: 0 },
      swissRounds: null,
      ffa: null,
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
    stages: onlyStage({ name: "Poules", format: "round_robin" }),
    groups: [
      {
        ...group,
        qualifying: [],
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

/**
 * A Swiss stage of five teams over 3 rounds, in round 1: Alpha beat
 * Charlie 2-1 (Match 1), Bravo against Delta is still to play (Match 2),
 * Echo has the bye.
 */
export function swiss(): Bracket {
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
    position: n,
    bestOf: 1,
    group: null,
    state: "pending",
    hasResult: false,
    scheduledAt: null,
    predictionLock: null,
    winnerTo: null,
    loserTo: null,
    slots,
    ...extra,
  });
  const row = (
    rank: number,
    name: string,
    [wins, losses, roundsWon, roundsLost]: [number, number, number, number],
    tiebreak: Standing["tiebreak"] = null,
  ): Standing => ({
    rank,
    team: team(name),
    played: wins + losses,
    wins,
    draws: 0,
    losses,
    roundsWon,
    roundsLost,
    points: wins,
    buchholz: 0,
    bestPlacement: null,
    tiebreak,
  });
  return {
    stage: {
      id: "s1",
      position: 1,
      name: "Suisse",
      format: "swiss",
      seeding: "manual",
      points: null,
      swissRounds: 3,
      ffa: null,
    },
    rounds: [
      {
        bracket: "winners",
        round: 1,
        matches: [
          match(
            1,
            [
              slot(1, "Alpha", { score: 2, winner: true }),
              slot(2, "Charlie", { score: 1 }),
            ],
            { state: "decided", hasResult: true, predictionLock: "played" },
          ),
          match(2, [slot(1, "Bravo"), slot(2, "Delta")]),
        ],
      },
    ],
    stages: onlyStage({ name: "Suisse", format: "swiss" }),
    groups: [
      {
        id: "g1",
        name: "A",
        qualifying: [],
        standings: [
          row(1, "Alpha", [1, 0, 2, 1], "round_difference"),
          row(2, "Echo", [1, 0, 0, 0]),
          row(3, "Bravo", [0, 0, 0, 0], "seed"),
          row(4, "Delta", [0, 0, 0, 0], "round_difference"),
          row(5, "Charlie", [0, 1, 1, 2]),
        ],
        rests: [{ round: 1, team: team("Echo") }],
      },
    ],
  };
}

/**
 * The round robin above, then a final where its first two meet: the
 * final's slots name their rank in the group until it is complete.
 */
export function groupsThenFinal(): { groups: Bracket; final: Bracket } {
  const stages: StageSummary[] = [
    { position: 1, name: "Poules", format: "round_robin", state: "running" },
    {
      position: 2,
      name: "Phase finale",
      format: "single_elim",
      state: "waiting",
    },
  ];
  const first = roundRobin();
  const groups: Bracket = {
    ...first,
    stages,
    groups: first.groups.map((g) => ({ ...g, qualifying: [1, 2] })),
  };
  const rank = (position: number): BracketSlot => ({
    position,
    state: "open",
    seed: null,
    team: null,
    score: null,
    winner: false,
    from: {
      kind: "rank",
      stage: { position: 1, name: "Poules" },
      group: "A",
      rank: position,
    },
  });
  const final = singleElimination({
    stage: {
      id: "s2",
      position: 2,
      name: "Phase finale",
      format: "single_elim",
      seeding: "auto",
    },
    stages,
    rounds: [
      {
        round: 1,
        matches: [
          {
            id: "m4",
            label: "Match 4",
            position: 1,
            state: "pending",
            hasResult: false,
            scheduledAt: null,
            predictionLock: "teams-unknown",
            slots: [rank(1), rank(2)],
          },
        ],
      },
    ],
  });
  return { groups, final };
}

/**
 * An FFA stage of four teams in one lobby, over 2 rounds with a cut that
 * keeps 2: round 1 (Lobby 1) is played, Charlie 1st, Alpha 2nd, Delta
 * 3rd, Bravo 4th; round 2 is not made yet.
 */
export function ffa(): Bracket {
  const placed = (
    position: number,
    name: string,
    placement: number,
    points: number,
  ): BracketSlot => ({
    position,
    state: "assigned",
    seed: position,
    team: team(name),
    score: null,
    placement,
    points,
    winner: placement === 1,
    from: null,
  });
  const row = (
    rank: number,
    name: string,
    points: number,
    bestPlacement: number,
  ): Standing => ({
    rank,
    team: team(name),
    played: 1,
    wins: bestPlacement === 1 ? 1 : 0,
    draws: 0,
    losses: bestPlacement === 1 ? 0 : 1,
    roundsWon: 0,
    roundsLost: 0,
    points,
    buchholz: null,
    bestPlacement,
    tiebreak: null,
  });
  return {
    stage: {
      id: "s1",
      position: 1,
      name: "FFA",
      format: "ffa",
      seeding: "manual",
      points: null,
      swissRounds: null,
      ffa: {
        rounds: 2,
        lobbySize: 16,
        points: [10, 7, 5],
        cuts: [{ afterRound: 1, keep: 2 }],
      },
    },
    stages: onlyStage({ name: "FFA", format: "ffa" }),
    rounds: [
      {
        bracket: "winners",
        round: 1,
        matches: [
          {
            id: "m1",
            label: "Lobby 1",
            position: 1,
            bestOf: 1,
            group: null,
            state: "decided",
            hasResult: true,
            scheduledAt: null,
            predictionLock: "played",
            winnerTo: null,
            loserTo: null,
            slots: [
              placed(1, "Alpha", 2, 7),
              placed(2, "Bravo", 4, 0),
              placed(3, "Charlie", 1, 10),
              placed(4, "Delta", 3, 5),
            ],
          },
        ],
      },
    ],
    groups: [
      {
        id: "g1",
        name: "A",
        qualifying: [],
        standings: [
          row(1, "Charlie", 10, 1),
          row(2, "Alpha", 7, 2),
          row(3, "Delta", 5, 3),
          row(4, "Bravo", 0, 4),
        ],
        rests: [],
      },
    ],
  };
}
