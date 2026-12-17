import { describe, expect, it } from "@jest/globals";
import {
  explainResultIssue,
  resultSummaryText,
  scoreText,
  type ResultIssue,
} from "./import-results";

const issue = (over: Partial<ResultIssue>): ResultIssue => ({
  code: "x",
  message: "english",
  ...over,
});

describe("explainResultIssue", () => {
  it("says what is wrong and how to fix it, with the numbers of the API", () => {
    expect(
      explainResultIssue(
        issue({
          code: "number_invalid",
          field: "score1",
          params: { min: 0, max: 1000000 },
        }),
      ),
    ).toBe(
      "« score1 » doit être un nombre entier de 0 à 1000000, par exemple 2.",
    );
    expect(
      explainResultIssue(
        issue({
          code: "unknown_match",
          params: { stage: 1, bracket: "winners", round: 5, match: 1 },
        }),
      ),
    ).toBe(
      "Aucun match à l'étape 1, tableau winners, tour 5, match 1 : vérifie ces numéros sur la page de l'arbre.",
    );
    expect(
      explainResultIssue(
        issue({ code: "duplicate_row", params: { first: 2 } }),
      ),
    ).toMatch(/déjà écrit à la ligne 2/);
    expect(
      explainResultIssue(
        issue({ code: "unchanged", params: { label: "Match 1", version: 1 } }),
      ),
    ).toMatch(/Match 1 a déjà ce résultat \(version 1\)/);
    expect(
      explainResultIssue(issue({ code: "unknown_column", field: "colour" })),
    ).toMatch(/Colonnes acceptées : stage, bracket, round/);
  });

  it("says a match that waits for an earlier one", () => {
    expect(explainResultIssue(issue({ code: "not_ready" }))).toMatch(
      /dépendent de matchs sans résultat/,
    );
  });

  it("explains in French what the normal way of entering a result refused", () => {
    expect(
      explainResultIssue(
        issue({
          code: "rejected",
          field: "winner",
          message: "winnerSlot must be the slot with the higher score",
        }),
      ),
    ).toMatch(/Le vainqueur doit avoir le plus haut score/);
    expect(
      explainResultIssue(
        issue({
          code: "rejected",
          field: "reason",
          message:
            "reason is required to correct Match 1: say why the result changes",
        }),
      ),
    ).toMatch(
      /Ce match a déjà un résultat : explique en quelques mots pourquoi il change/,
    );
    expect(
      explainResultIssue(
        issue({
          code: "rejected",
          message:
            "A match cannot end in a tie: enter the score that decided it",
        }),
      ),
    ).toMatch(/ne peut pas finir à égalité/);
  });

  it("falls back to the API's own words for something it does not know", () => {
    expect(
      explainResultIssue(issue({ code: "rejected", message: "Something new" })),
    ).toBe("Something new");
  });
});

describe("resultSummaryText", () => {
  it("counts the results and agrees the words", () => {
    expect(resultSummaryText({ results: 3, recorded: 2, corrected: 1 })).toBe(
      "3 résultats : 2 nouveaux, 1 correction",
    );
    expect(resultSummaryText({ results: 1, recorded: 1, corrected: 0 })).toBe(
      "1 résultat : 1 nouveau, 0 correction",
    );
  });
});

describe("scoreText", () => {
  it("writes the two scores", () => {
    expect(scoreText([3, 1])).toBe("3 – 1");
  });
});
