import { describe, expect, it } from "@jest/globals";
import { explainProblem, formatName, summaryText } from "./import-source";

describe("explainProblem", () => {
  it.each([
    ["several_phases", { count: 2 }, /2 phases/],
    [
      "unsupported_format",
      { phase: "Poules", format: "SWISS" },
      /ronde suisse : ce format n'est pas importé/,
    ],
    ["too_few_entrants", { entrants: 300, max: 256 }, /256 au plus/],
    ["too_few_entrants", { entrants: 1 }, /au moins 2 inscrits/],
    ["unknown_structure", { set: "Losers Round 1" }, /Losers Round 1/],
    ["group_too_small", { group: "B" }, /poule B/],
  ])("words %s in French", (code, params, expected) => {
    expect(explainProblem({ code, message: "en", params })).toMatch(expected);
  });

  it("falls back for a code it does not know", () => {
    expect(explainProblem({ code: "new", message: "x" })).toMatch(
      /ne peut pas être importé/,
    );
  });
});

describe("formatName", () => {
  it("names a format, or quotes one it does not know", () => {
    expect(formatName("DOUBLE_ELIMINATION")).toBe("double élimination");
    expect(formatName("WEIRD")).toBe("format « WEIRD »");
  });
});

describe("summaryText", () => {
  it("counts what was imported", () => {
    expect(
      summaryText({ entrants: 8, matches: 7, results: 3, upcoming: false }),
    ).toBe("8 inscrits, 7 matchs et 3 résultats importés");
  });
  it("says an upcoming event has no bracket yet", () => {
    expect(
      summaryText({ entrants: 8, matches: 0, results: 0, upcoming: true }),
    ).toMatch(/à venir/);
  });
});
