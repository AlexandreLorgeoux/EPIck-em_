import { describe, expect, it } from "@jest/globals";
import type { ResultSheet } from "@/lib/api/models";
import { optionLines, roundsFromValues, savedValue, statInputs } from "./games";

const sheet = (bestOf: number): ResultSheet => ({
  matchId: "m1",
  label: "Match 1",
  bestOf,
  game: { id: "g1", name: "Valorant" },
  stats: [
    {
      id: "map",
      name: "Carte",
      type: "choice",
      scope: "round",
      options: ["Ascent", "Bind"],
      hidden: false,
    },
    {
      id: "rw",
      name: "Rounds",
      type: "number",
      scope: "team",
      options: [],
      hidden: false,
    },
    {
      id: "k",
      name: "Kills",
      type: "number",
      scope: "player",
      options: [],
      hidden: false,
    },
  ],
  teams: [
    { slot: 1, name: "Alpha", players: [{ id: "p1", handle: "Nova" }] },
    { slot: 2, name: "Delta", players: [{ id: "p2", handle: "Orion" }] },
  ],
  result: null,
});

describe("statInputs", () => {
  it("asks a round statistic once, a team one per team, a player one per player", () => {
    expect(
      statInputs(sheet(1), 0).map((input) => [input.name, input.subject]),
    ).toEqual([
      ["rounds.0.stats.map", null],
      ["rounds.0.stats.rw.1", "Alpha"],
      ["rounds.0.stats.rw.2", "Delta"],
      ["rounds.0.stats.k.p1", "Nova"],
      ["rounds.0.stats.k.p2", "Orion"],
    ]);
  });
});

describe("roundsFromValues", () => {
  it("sends nothing when the detail is empty", () => {
    expect(roundsFromValues(sheet(1), {}, [13, 9])).toBeUndefined();
    expect(roundsFromValues(sheet(3), {}, [2, 0])).toBeUndefined();
  });

  it("gives a best of 1 the match score, with the filled statistics", () => {
    expect(
      roundsFromValues(
        sheet(1),
        {
          "rounds.0.stats.map": "Bind",
          "rounds.0.stats.rw.1": "13",
          "rounds.0.stats.k.p2": " ",
        },
        [13, 9],
      ),
    ).toEqual([
      {
        scores: [13, 9],
        stats: [
          { statId: "map", value: "Bind" },
          { statId: "rw", slot: 1, value: 13 },
        ],
      },
    ]);
  });

  it("drops the empty games at the end of a best-of, not in the middle", () => {
    expect(
      roundsFromValues(
        sheet(3),
        {
          "rounds.0.scores.0": "13",
          "rounds.0.scores.1": "9",
          "rounds.2.stats.k.p1": "4",
        },
        [2, 0],
      ),
    ).toEqual([
      { scores: [13, 9] },
      { scores: [null, null] },
      {
        scores: [null, null],
        stats: [{ statId: "k", playerId: "p1", value: 4 }],
      },
    ]);
  });
});

it("finds the saved value of an input, for a correction", () => {
  const corrected = {
    ...sheet(1),
    result: {
      version: 1,
      winnerSlot: 1,
      rounds: [
        {
          scores: [13, 9] as [number, number],
          stats: [{ statId: "k", playerId: "p2", value: 17 }],
        },
      ],
    },
  };
  const [, , , nova, orion] = statInputs(corrected, 0);
  expect(savedValue(corrected, 0, orion)).toBe("17");
  expect(savedValue(corrected, 0, nova)).toBe("");
});

it("reads one option a line", () => {
  expect(optionLines(" Ascent\n\nBind \n")).toEqual(["Ascent", "Bind"]);
});
