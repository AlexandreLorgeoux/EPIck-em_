import { describe, expect, it } from "@jest/globals";
import {
  explainIssue,
  importFormat,
  summaryText,
  whereText,
  type ImportIssue,
} from "./import";

const issue = (over: Partial<ImportIssue>): ImportIssue => ({
  code: "x",
  message: "english",
  ...over,
});

describe("whereText", () => {
  it("names the line of a CSV file and the path in a JSON one", () => {
    expect(whereText({ line: 5 })).toBe("Ligne 5");
    expect(whereText({ path: "teams[2].players[0]" })).toBe(
      "teams[2].players[0]",
    );
    expect(whereText({})).toBe("Fichier");
  });
});

describe("importFormat", () => {
  it("reads .json as JSON and anything else as CSV", () => {
    expect(importFormat("equipes.JSON")).toBe("json");
    expect(importFormat("equipes.csv")).toBe("csv");
    expect(importFormat("equipes.txt")).toBe("csv");
  });
});

describe("explainIssue", () => {
  it("says what is wrong and how to fix it, with the numbers of the API", () => {
    expect(
      explainIssue(
        issue({
          code: "name_length",
          field: "player",
          params: { min: 2, max: 32, length: 1 },
        }),
      ),
    ).toBe("« player » doit faire entre 2 et 32 caractères : il en a 1.");
    expect(
      explainIssue(issue({ code: "unknown_column", field: "colour" })),
    ).toMatch(
      /La colonne « colour » n'existe pas\. Colonnes acceptées : team, tag, player/,
    );
    expect(
      explainIssue(issue({ code: "seed_duplicate", params: { seed: 3 } })),
    ).toMatch(/tête de série 3/);
    expect(
      explainIssue(
        issue({
          code: "player_in_other_team",
          params: { handle: "nova", team: "Meteors" },
        }),
      ),
    ).toMatch(/« nova » est déjà dans l'équipe Meteors/);
  });

  it("pluralizes the roster problems and says when there is no substitute", () => {
    expect(
      explainIssue(
        issue({
          code: "roster_starters",
          params: { starters: 1, min: 2, max: 2 },
        }),
      ),
    ).toMatch(/1 titulaire : il en faut 2\./);
    expect(
      explainIssue(
        issue({
          code: "roster_starters",
          params: { starters: 6, min: 2, max: 5 },
        }),
      ),
    ).toMatch(/6 titulaires : il en faut de 2 à 5/);
    expect(
      explainIssue(
        issue({
          code: "roster_substitutes",
          params: { substitutes: 2, max: 0 },
        }),
      ),
    ).toMatch(/ce tournoi n'en accepte pas/);
  });

  it("tells solo from team tournaments", () => {
    expect(
      explainIssue(
        issue({ code: "wrong_kind", params: { tournament: "solo" } }),
      ),
    ).toMatch(/en solo/);
    expect(
      explainIssue(
        issue({ code: "wrong_kind", params: { tournament: "team" } }),
      ),
    ).toMatch(/par équipes/);
  });

  it("falls back to the API's own words for a code it does not know", () => {
    expect(
      explainIssue(issue({ code: "something_new", message: "Something new" })),
    ).toBe("Something new");
  });
});

describe("summaryText", () => {
  it("counts teams, players and registrations", () => {
    expect(
      summaryText({
        teams: { created: 2, reused: 1 },
        players: { created: 5, reused: 1 },
        registrations: { created: 2, updated: 1 },
      }),
    ).toBe(
      "3 équipes (dont 1 déjà connue) · 6 joueurs (dont 1 déjà connu) · 2 nouvelles inscriptions, 1 inscription mise à jour",
    );
  });

  it("leaves teams out of a solo import", () => {
    expect(
      summaryText({
        teams: { created: 0, reused: 0 },
        players: { created: 1, reused: 0 },
        registrations: { created: 1, updated: 0 },
      }),
    ).toBe("1 joueur · 1 nouvelle inscription, 0 inscription mise à jour");
  });
});
