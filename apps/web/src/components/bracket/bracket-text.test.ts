import { describe, expect, it } from "@jest/globals";
import type {
  Bracket,
  BracketMatch,
  BracketRound,
  BracketSlot,
} from "@/lib/api/models";
import {
  ffa,
  groupsThenFinal,
  onlyStage,
  roundRobin,
  singleElimination,
  swiss,
} from "@/test/bracket";
import {
  announceChanges,
  announceResult,
  championOf,
  matchStatus,
  nextRound,
  nextText,
  placementPointsText,
  qualifyingText,
  roundName,
  pointsText,
  roundTitle,
  slotOrigin,
  tiebreakText,
} from "./bracket-text";

const slot = (
  name: string | null,
  extra: Partial<BracketSlot> = {},
): BracketSlot => ({
  position: 1,
  state: name ? "assigned" : "open",
  seed: null,
  team: name ? { id: name, name, tag: null } : null,
  score: null,
  winner: false,
  from: null,
  ...extra,
});

const match = (
  label: string,
  slots: BracketSlot[],
  extra: Partial<BracketMatch> = {},
): BracketMatch => ({
  id: label,
  label,
  position: 1,
  state: "pending",
  hasResult: false,
  scheduledAt: null,
  predictionLock: null,
  bestOf: 1,
  group: null,
  winnerTo: null,
  loserTo: null,
  slots,
  ...extra,
});

// Four teams: two semi-finals, then the final
const bracket = (semi: BracketMatch, final: BracketMatch): Bracket =>
  singleElimination({
    stage: { id: "s", name: "Bracket", format: "single_elim", seeding: "auto" },
    rounds: [
      {
        round: 1,
        matches: [
          semi,
          match("Match 2", [slot("Bravo"), slot("Charlie")], { position: 2 }),
        ],
      },
      { round: 2, matches: [final] },
    ],
  });

describe("roundName", () => {
  it.each([
    [3, 3, "Finale"],
    [2, 3, "Demi-finales"],
    [2, 4, "Quarts de finale"],
    [1, 5, "Tour 1"],
  ])("names round %i of %i %p", (round, rounds, name) => {
    expect(roundName(round, rounds)).toBe(name);
  });
});

describe("matchStatus", () => {
  it("says in words what a match waits for", () => {
    expect(matchStatus(match("M", [slot("A"), slot("B")]))).toBe("À jouer");
    expect(matchStatus(match("M", [slot("A"), slot(null)]))).toBe(
      "En attente des équipes",
    );
    expect(
      matchStatus(match("M", [slot("A"), slot(null, { state: "bye" })])),
    ).toBe("Sans adversaire");
    expect(
      matchStatus(match("M", [slot("A"), slot("B")], { state: "stale" })),
    ).toBe("À corriger : les équipes ont changé");
  });
});

describe("announceResult", () => {
  const won = match(
    "Match 1",
    [slot("Alpha", { winner: true }), slot("Delta")],
    { state: "decided", hasResult: true },
  );

  it("says where the winner goes", () => {
    const final = match("Match 3", [slot("Alpha"), slot(null)]);
    expect(announceResult(bracket(won, final), "Match 1")).toBe(
      "Alpha gagne Match 1 et passe en finale.",
    );
  });

  it("names the winner of the tournament after the final", () => {
    const final = match(
      "Match 3",
      [slot("Alpha"), slot("Bravo", { winner: true })],
      { state: "decided", hasResult: true },
    );
    expect(announceResult(bracket(won, final), "Match 3")).toBe(
      "Bravo gagne la finale et remporte le tournoi.",
    );
  });

  it("adds, in the same sentence, the match a correction made stale", () => {
    const final = match("Match 3", [slot("Alpha"), slot("Bravo")], {
      state: "stale",
      hasResult: true,
    });
    expect(announceResult(bracket(won, final), "Match 1")).toBe(
      "Alpha gagne Match 1 et passe en finale. Match 3 est à corriger : ses équipes ont changé.",
    );
  });
});

describe("championOf", () => {
  it("names the winner of the final, and nobody before it is played", () => {
    const won = match(
      "Match 1",
      [slot("Alpha", { winner: true }), slot("Delta")],
      {
        state: "decided",
      },
    );
    const open = match("Match 3", [slot("Alpha"), slot(null)]);
    expect(championOf(bracket(won, open))).toBeNull();
    const final = match(
      "Match 3",
      [slot("Alpha"), slot("Bravo", { winner: true })],
      {
        state: "decided",
      },
    );
    expect(championOf(bracket(won, final))).toBe("Bravo");
  });
});

describe("the path of the bracket", () => {
  // 8 teams: matches 1 to 4, then 5 and 6, then the final
  const label = (round: number, position: number) =>
    `Match ${[0, 4, 6][round - 1] + position}`;
  const paths = singleElimination({
    stage: {
      id: "s1",
      name: "Bracket",
      format: "single_elim",
      seeding: "auto",
    },
    rounds: [4, 2, 1].map((count, i) => ({
      round: i + 1,
      matches: Array.from({ length: count }, (_, p) =>
        match(label(i + 1, p + 1), [slot(null), slot(null, { position: 2 })], {
          id: `r${i + 1}m${p + 1}`,
          position: p + 1,
        }),
      ),
    })),
  });

  it("says where the winner of each match goes", () => {
    const next = paths.rounds.flatMap(({ matches }) =>
      matches.map((m) => nextText(paths, m)),
    );
    expect(next).toEqual([
      "Le vainqueur joue Match 5",
      "Le vainqueur joue Match 5",
      "Le vainqueur joue Match 6",
      "Le vainqueur joue Match 6",
      "Le vainqueur joue Match 7",
      "Le vainqueur joue Match 7",
      "Le vainqueur remporte le tournoi",
    ]);
  });

  it("says which match gives each slot its team", () => {
    const from = (round: number, position: number) =>
      paths.rounds[round - 1].matches[position - 1].slots.map(slotOrigin);
    expect(from(1, 1)).toEqual(["À déterminer", "À déterminer"]);
    expect(from(2, 2)).toEqual([
      "Vainqueur de Match 3",
      "Vainqueur de Match 4",
    ]);
    expect(from(3, 1)).toEqual([
      "Vainqueur de Match 5",
      "Vainqueur de Match 6",
    ]);
  });
});

describe("double elimination", () => {
  const ref = (label: string) => ({ id: label, label });
  // 4 teams: Match 1 and 2, the winners final, the losers bracket (Match 4
  // and 5), the grand final and its reset
  const doubleBracket = (
    grandFinal: Partial<BracketMatch> = {},
    reset: Partial<BracketMatch> = {},
  ): Bracket => {
    const round = (
      side: BracketRound["bracket"],
      n: number,
      ...matches: BracketMatch[]
    ): BracketRound => ({ bracket: side, round: n, matches });
    return {
      stage: {
        id: "s1",
        position: 1,
        name: "Bracket",
        format: "double_elim",
        seeding: "auto",
        points: null,
        swissRounds: null,
        ffa: null,
      },
      groups: [],
      stages: onlyStage({ name: "Bracket", format: "double_elim" }),
      rounds: [
        round(
          "winners",
          1,
          match(
            "Match 1",
            [slot("Alpha", { winner: true }), slot("Delta", { position: 2 })],
            {
              state: "decided",
              hasResult: true,
              winnerTo: ref("Match 3"),
              loserTo: ref("Match 4"),
            },
          ),
          match("Match 2", [slot("Bravo"), slot("Charlie")], {
            position: 2,
            winnerTo: ref("Match 3"),
            loserTo: ref("Match 4"),
          }),
        ),
        round(
          "winners",
          2,
          match("Match 3", [slot("Alpha"), slot(null)], {
            winnerTo: ref("Match 6"),
            loserTo: ref("Match 5"),
          }),
        ),
        round(
          "losers",
          1,
          match(
            "Match 4",
            [
              slot("Delta", { from: { kind: "loser", match: ref("Match 1") } }),
              slot(null, { from: { kind: "loser", match: ref("Match 2") } }),
            ],
            { winnerTo: ref("Match 5") },
          ),
        ),
        round(
          "losers",
          2,
          match("Match 5", [slot(null), slot(null)], {
            winnerTo: ref("Match 6"),
          }),
        ),
        round(
          "grand_final",
          1,
          match("Match 6", [slot("Alpha"), slot("Bravo")], {
            id: "Match 6",
            ...grandFinal,
          }),
        ),
        round(
          "grand_final",
          2,
          match("Match 7", [slot(null), slot(null)], {
            id: "Match 7",
            ...reset,
          }),
        ),
      ],
    };
  };

  it("names each round with its side of the bracket", () => {
    const b = doubleBracket();
    expect(b.rounds.map((r) => roundTitle(b, r))).toEqual([
      "Tableau des gagnants : demi-finales",
      "Tableau des gagnants : finale",
      "Tableau des perdants : tour 1",
      "Tableau des perdants : finale",
      "Grande finale",
      "Grande finale : revanche",
    ]);
  });

  it("says where the winner and the loser go, and when the reset is played", () => {
    const b = doubleBracket();
    const [m1] = b.rounds[0].matches;
    expect(nextText(b, m1)).toBe(
      "Le vainqueur joue Match 3, le perdant Match 4",
    );
    expect(nextText(b, b.rounds[4].matches[0])).toBe(
      "Le vainqueur remporte le tournoi, sauf si le tableau des perdants gagne : revanche en Match 7",
    );
    expect(nextText(b, b.rounds[5].matches[0])).toBe(
      "Le vainqueur remporte le tournoi",
    );
    expect(slotOrigin(b.rounds[2].matches[0].slots[1])).toBe(
      "Perdant de Match 2",
    );
  });

  it("tells who drops to the losers bracket", () => {
    expect(announceResult(doubleBracket(), "Match 1")).toBe(
      "Alpha gagne Match 1 et joue Match 3 ; Delta passe dans le tableau des perdants (Match 4).",
    );
  });

  it("crowns the grand final winner when the reset is not needed", () => {
    const b = doubleBracket(
      {
        state: "decided",
        hasResult: true,
        slots: [slot("Alpha", { winner: true }), slot("Bravo")],
      },
      { state: "skipped" },
    );
    expect(championOf(b)).toBe("Alpha");
    expect(announceResult(b, "Match 6")).toBe(
      "Alpha gagne la grande finale et remporte le tournoi.",
    );
    expect(matchStatus(b.rounds[5].matches[0])).toBe(
      "Pas nécessaire : le tableau des gagnants a gagné la grande finale",
    );
  });

  it("waits for the reset when the losers bracket side wins the grand final", () => {
    const grandFinal = {
      state: "decided" as const,
      hasResult: true,
      slots: [slot("Alpha"), slot("Bravo", { winner: true })],
    };
    const b = doubleBracket(grandFinal, {
      slots: [slot("Alpha"), slot("Bravo")],
    });
    expect(championOf(b)).toBeNull();
    expect(announceResult(b, "Match 6")).toBe(
      "Bravo gagne la grande finale : revanche en Match 7.",
    );
    const played = doubleBracket(grandFinal, {
      state: "decided",
      hasResult: true,
      slots: [slot("Alpha", { winner: true }), slot("Bravo")],
    });
    expect(championOf(played)).toBe("Alpha");
    expect(announceResult(played, "Match 7")).toBe(
      "Alpha gagne la revanche et remporte le tournoi.",
    );
  });
});

describe("announceChanges", () => {
  const played = (label: string, position: number, done: boolean) => ({
    ...match(
      label,
      [
        slot("Alpha", { winner: done, score: done ? 2 : null }),
        slot("Bravo", { position: 2, score: done ? 0 : null }),
      ],
      done ? { state: "decided", hasResult: true } : {},
    ),
    id: label,
    position,
  });
  const state = (first: boolean, second: boolean): Bracket =>
    singleElimination({
      stage: {
        id: "s1",
        name: "Bracket",
        format: "single_elim",
        seeding: "auto",
      },
      rounds: [
        {
          round: 1,
          matches: [played("Match 1", 1, first), played("Match 2", 2, second)],
        },
        { round: 2, matches: [played("Match 3", 1, false)] },
      ],
    });

  it("says one result, sums up several, and is silent without any", () => {
    expect(announceChanges(state(false, false), state(true, false))).toBe(
      "Alpha gagne Match 1 et passe en finale.",
    );
    expect(announceChanges(state(false, false), state(true, true))).toBe(
      "2 résultats mis à jour : Match 1, Match 2.",
    );
    expect(announceChanges(state(true, true), state(true, true))).toBe("");
  });
});

describe("round robin", () => {
  it("names each round a matchday", () => {
    const b = roundRobin();
    expect(b.rounds.map((r) => roundTitle(b, r))).toEqual([
      "Journée 1",
      "Journée 2",
      "Journée 3",
    ]);
  });

  it("tells a win and a draw with the group", () => {
    const b = roundRobin();
    expect(announceResult(b, "m2")).toBe(
      "Alpha bat Charlie 2 – 0 dans le groupe A.",
    );
    expect(announceResult(b, "m1")).toBe(
      "Match nul entre Alpha et Bravo, 1 – 1 dans le groupe A.",
    );
  });

  it("crowns the leader of a single group once every match is played", () => {
    const b = roundRobin();
    expect(championOf(b)).toBeNull();
    b.rounds[2].matches[0] = {
      ...b.rounds[2].matches[0],
      state: "decided",
      hasResult: true,
    };
    expect(championOf(b)).toBe("Alpha");
    b.groups.push({ ...b.groups[0], id: "g2", name: "B" });
    expect(championOf(b)).toBeNull();
  });

  it("explains the tiebreaks and the points in words", () => {
    expect(tiebreakText("round_difference", "Bravo")).toBe(
      "Devant Bravo grâce à la différence de manches",
    );
    expect(tiebreakText("rounds_won", "Bravo")).toBe(
      "Devant Bravo grâce aux manches gagnées",
    );
    expect(pointsText({ win: 2, draw: 1, loss: 0 })).toBe(
      "Victoire 2 points, nul 1 point, défaite 0 point",
    );
  });
});

describe("Swiss", () => {
  // Round 1 played, as when the admin can pair round 2
  const played = () => {
    const b = swiss();
    b.rounds[0].matches[1] = {
      ...b.rounds[0].matches[1],
      state: "decided",
      hasResult: true,
    };
    return b;
  };

  it("names each round, and tells a win without a group", () => {
    const b = swiss();
    expect(roundTitle(b, b.rounds[0])).toBe("Ronde 1");
    expect(announceResult(b, "m1")).toBe("Alpha bat Charlie 2 – 1.");
  });

  it("knows the next round, and when it can be paired", () => {
    expect(nextRound(swiss())).toEqual({ round: 2, left: 1 });
    expect(nextRound(played())).toEqual({ round: 2, left: 0 });
    const last = played();
    last.stage.swissRounds = 1;
    expect(nextRound(last)).toBeNull();
    expect(nextRound(roundRobin())).toBeNull();
  });

  it("crowns the leader only once every round is played", () => {
    const b = played();
    // Round 1 is over, but 2 more rounds are to come
    expect(championOf(b)).toBeNull();
    b.stage.swissRounds = 1;
    expect(championOf(b)).toBe("Alpha");
  });

  it("explains the Buchholz tiebreak in words", () => {
    expect(tiebreakText("buchholz", "Bravo")).toBe(
      "Devant Bravo grâce au Buchholz : ses adversaires ont gagné plus de matchs",
    );
  });
});

describe("stage chaining", () => {
  it("names the rank a final slot waits for", () => {
    const { final } = groupsThenFinal();
    const [first, second] = final.rounds[0].matches[0].slots;
    expect(slotOrigin(first)).toBe("1er du groupe A");
    expect(slotOrigin(second)).toBe("2e du groupe A");
    // After a Swiss stage, a rank in its standings
    expect(
      slotOrigin({
        ...second,
        from: {
          kind: "rank",
          stage: { position: 1, name: "Suisse" },
          group: null,
          rank: 3,
        },
      }),
    ).toBe("3e de la phase Suisse");
  });

  it("says who goes through to the next stage", () => {
    const { groups, final } = groupsThenFinal();
    expect(qualifyingText(groups)).toBe(
      "Les 2 premiers passent en phase finale.",
    );
    const two = {
      ...groups,
      groups: [groups.groups[0], { ...groups.groups[0], id: "g2", name: "B" }],
    };
    expect(qualifyingText(two)).toBe(
      "Les 2 premiers de chaque groupe passent en phase finale.",
    );
    two.groups[1] = { ...two.groups[1], qualifying: [1] };
    expect(qualifyingText(two)).toBe(
      "Les places qualificatives passent en phase finale.",
    );
    // The last stage sends nobody further
    expect(qualifyingText(final)).toBeNull();
  });

  it("crowns nobody in a stage before the last one", () => {
    const { groups } = groupsThenFinal();
    groups.rounds[2].matches[0] = {
      ...groups.rounds[2].matches[0],
      state: "decided",
      hasResult: true,
    };
    expect(championOf(groups)).toBeNull();
  });
});

describe("FFA", () => {
  it("names each round, and tells the winner of a lobby", () => {
    const b = ffa();
    expect(roundTitle(b, b.rounds[0])).toBe("Manche 1");
    expect(announceResult(b, "m1")).toBe("Charlie gagne Lobby 1.");
  });

  it("knows the next round, and crowns the leader after the last", () => {
    const b = ffa();
    expect(nextRound(b)).toEqual({ round: 2, left: 0 });
    // Round 2 is to come
    expect(championOf(b)).toBeNull();
    b.stage.ffa!.rounds = 1;
    expect(nextRound(b)).toBeNull();
    expect(championOf(b)).toBe("Charlie");
  });

  it("explains the points of each place and the FFA tiebreaks", () => {
    expect(placementPointsText([10, 7, 1])).toBe(
      "1re place 10 points, 2e 7, 3e 1, les suivantes 0 point",
    );
    expect(tiebreakText("best_placement", "Bravo")).toBe(
      "Devant Bravo grâce à sa meilleure place dans un lobby",
    );
    expect(tiebreakText("wins", "Bravo")).toBe(
      "Devant Bravo grâce à plus de victoires",
    );
  });
});
