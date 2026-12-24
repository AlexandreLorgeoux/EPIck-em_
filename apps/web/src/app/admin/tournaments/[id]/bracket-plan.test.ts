import { describe, expect, it } from "@jest/globals";
import { choicesOf } from "./bracket-plan";
import { defaultFfa } from "./ffa-settings";
import { defaultFinalStage } from "./final-stage-settings";
import { defaultRoundRobin } from "./round-robin-settings";

describe("choicesOf", () => {
  it("keeps the defaults a plan leaves out", () => {
    expect(
      choicesOf({ format: "single_elim", seeding: "auto", bestOf: 1 }),
    ).toEqual({
      format: "single_elim",
      seeding: "auto",
      bestOf: 1,
      grandFinalReset: true,
      rounds: null,
      robin: defaultRoundRobin,
      ffa: defaultFfa,
      final: defaultFinalStage,
    });
  });

  it("fills the groups, the points and the final of a round robin", () => {
    const choices = choicesOf({
      format: "round_robin",
      seeding: "manual",
      bestOf: 3,
      groups: 2,
      points: { win: 2, draw: 1, loss: 0 },
      finalStage: {
        format: "double_elim",
        seeding: "manual",
        bestOf: 5,
        perGroup: 2,
        grandFinalReset: false,
      },
    });
    expect(choices.robin).toEqual({
      ...defaultRoundRobin,
      groups: 2,
      points: { win: "2", draw: "1", loss: "0" },
    });
    // Hand placements belong to the source's groups: drawn again
    expect(choices.final).toEqual({
      ...defaultFinalStage,
      enabled: true,
      format: "double_elim",
      seeding: "auto",
      perGroup: 2,
      bestOf: 5,
      grandFinalReset: false,
    });
  });

  it("fills the rounds of a Swiss stage", () => {
    expect(
      choicesOf({ format: "swiss", seeding: "auto", bestOf: 1, rounds: 4 })
        .rounds,
    ).toBe(4);
  });

  it("fills an FFA stage as typed", () => {
    expect(
      choicesOf({
        format: "ffa",
        seeding: "auto",
        bestOf: 1,
        rounds: 3,
        lobbySize: 8,
        placementPoints: [10, 6, 3],
        cuts: [{ afterRound: 2, keep: 8 }],
      }).ffa,
    ).toEqual({
      rounds: "3",
      lobbySize: "8",
      points: "10, 6, 3",
      cuts: { 2: "8" },
    });
  });
});
