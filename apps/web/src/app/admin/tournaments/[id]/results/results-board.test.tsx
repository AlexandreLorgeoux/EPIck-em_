/**
 * @jest-environment jsdom
 */
import { describe, expect, it, jest } from "@jest/globals";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type {
  Bracket,
  BracketMatch,
  BracketSlot,
  Tournament,
} from "@/lib/api/models";
import { expectNoAxeViolations } from "@/test/axe";
import {
  ffa,
  groupsThenFinal,
  roundRobin,
  singleElimination,
  swiss,
} from "@/test/bracket";
import { fakeApi } from "@/test/fake-api";
import { ResultsBoard } from "./results-board";
import { toastMessages, withToasts } from "@/test/toasts";

const tournament: Tournament = {
  id: "t1",
  slug: "winter-cup",
  name: "Winter Cup",
  game: { id: "g1", name: "Rocket League" },
  description: null,
  rulesText: null,
  venueMode: "online",
  venue: null,
  participantKind: "team",
  teamMinStarters: 1,
  teamMaxStarters: 1,
  teamMaxSubstitutes: 0,
  startsAt: null,
  endsAt: null,
  timezone: "Europe/Paris",
  status: "running",
  owner: { id: "u1", displayName: "admin" },
  origin: "internal",
  readOnly: false,
  source: null,
};

const slot = (
  position: number,
  name: string | null,
  extra: Partial<BracketSlot> = {},
): BracketSlot => ({
  position,
  state: name ? "assigned" : "open",
  seed: null,
  team: name ? { id: `id-${name}`, name, tag: null } : null,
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

const bracketOf = (semis: BracketMatch[], final: BracketMatch): Bracket =>
  singleElimination({
    stage: {
      id: "s1",
      name: "Bracket",
      format: "single_elim",
      seeding: "auto",
    },
    rounds: [
      { round: 1, matches: semis },
      { round: 2, matches: [{ ...final, position: 1 }] },
    ],
  });

// Alpha against Delta, Bravo against Charlie, the final still open
const start = bracketOf(
  [
    match(1, [slot(1, "Alpha"), slot(2, "Delta")]),
    match(2, [slot(1, "Bravo"), slot(2, "Charlie")]),
  ],
  match(3, [slot(1, null), slot(2, null)]),
);

// After Match 1: Alpha won 3-1 and is in the final
const afterMatch1 = bracketOf(
  [
    match(
      1,
      [
        slot(1, "Alpha", { score: 3, winner: true }),
        slot(2, "Delta", { score: 1 }),
      ],
      { state: "decided", hasResult: true },
    ),
    start.rounds[0].matches[1],
  ],
  match(3, [slot(1, "Alpha"), slot(2, null)]),
);

function setup(bracket: Bracket = start) {
  const fake = fakeApi({
    "GET /tournaments/t1": [200, tournament],
    "GET /tournaments/t1/bracket": [200, bracket],
  });
  const refresh = jest.fn<(slug: string) => Promise<void>>(async () => {});
  const view = render(
    withToasts(<ResultsBoard id="t1" onResultSaved={refresh} />),
  );
  return { fake, refresh, ui: userEvent.setup(), ...view };
}

const card = (label: string) =>
  screen.getByRole("heading", { level: 3, name: label }).closest("li")!;

describe("ResultsBoard", () => {
  it("draws the rounds and says in words who won and who is out", async () => {
    setup(afterMatch1);
    await screen.findByRole("heading", { name: "Demi-finales" });
    expect(screen.getByRole("heading", { name: "Finale" })).toBeTruthy();

    const played = within(card("Match 1"));
    expect(
      played.getByText("Vainqueur").closest("span")?.parentElement?.textContent,
    ).toContain("Alpha");
    expect(played.getByText("Éliminé")).toBeTruthy();
    expect(played.getByText("Terminé")).toBeTruthy();
    expect(
      within(card("Match 3")).getByText("En attente des équipes"),
    ).toBeTruthy();
    expect(
      within(card("Match 3")).getByText("Vainqueur de Match 2"),
    ).toBeTruthy();
  });

  it("shows the same matches as a table", async () => {
    const { ui } = setup(afterMatch1);
    const table = await screen.findByRole("button", { name: "Tableau" });
    await ui.click(table);
    expect(table.getAttribute("aria-pressed")).toBe("true");

    const rows = (round: string) =>
      within(screen.getByRole("table", { name: round }))
        .getAllByRole("row")
        .slice(1)
        .map((row) =>
          [...row.children].slice(0, 7).map((cell) => cell.textContent),
        );
    expect(rows("Demi-finales")).toEqual([
      [
        "Match 1",
        // Played without a planned time
        "—Pas d'horaire",
        "Alpha Vainqueur",
        "3 – 1",
        "Delta Éliminé",
        "Terminé",
        "Le vainqueur joue Match 3",
      ],
      [
        "Match 2",
        "Horaire à définir",
        "Bravo",
        "—",
        "Charlie",
        "À jouer",
        "Le vainqueur joue Match 3",
      ],
    ]);
    expect(rows("Finale")).toEqual([
      [
        "Match 3",
        "Horaire à définir",
        "Alpha",
        "—",
        "Vainqueur de Match 2",
        "En attente des équipes",
        "Le vainqueur remporte le tournoi",
      ],
    ]);
  });

  it("enters a result, announces where the winner goes, and returns focus", async () => {
    const { fake, refresh, ui } = setup();
    await ui.click(
      await screen.findByRole("button", {
        name: "Saisir le résultat de Match 1",
      }),
    );
    const heading = screen.getByRole("heading", {
      name: "Résultat de Match 1 : Alpha contre Delta",
    });
    expect(document.activeElement).toBe(heading);
    // No reason to give on a first entry
    expect(screen.queryByLabelText("Raison de la correction")).toBeNull();

    await ui.type(screen.getByLabelText("Score d'Alpha"), "3");
    await ui.type(screen.getByLabelText("Score de Delta"), "1");
    await ui.click(screen.getByRole("radio", { name: "Alpha" }));
    fake.set("POST /matches/m1/result", [201, afterMatch1]);
    await ui.click(
      screen.getByRole("button", { name: "Enregistrer le résultat" }),
    );

    await waitFor(() =>
      expect(toastMessages("polite")).toEqual([
        "Alpha gagne Match 1 et passe en finale.",
      ]),
    );
    expect(
      fake.calls.find((c) => c.route === "POST /matches/m1/result")?.body,
    ).toEqual({
      scores: [3, 1],
      winnerSlot: 1,
    });
    // The public page is refreshed for visitors
    expect(refresh).toHaveBeenCalledWith("winter-cup");
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole("button", { name: "Corriger de Match 1" }),
      ),
    );
  });

  it("corrects a result from the table, with a reason", async () => {
    const { fake, ui } = setup(afterMatch1);
    await ui.click(await screen.findByRole("button", { name: "Tableau" }));
    await ui.click(screen.getByRole("button", { name: "Corriger de Match 1" }));

    // Starts from the current result
    expect(screen.getByLabelText<HTMLInputElement>("Score d'Alpha").value).toBe(
      "3",
    );
    expect(
      screen.getByRole<HTMLInputElement>("radio", { name: "Alpha" }).checked,
    ).toBe(true);

    const corrected = bracketOf(
      [
        match(
          1,
          [
            slot(1, "Alpha", { score: 1 }),
            slot(2, "Delta", { score: 3, winner: true }),
          ],
          { state: "decided", hasResult: true },
        ),
        start.rounds[0].matches[1],
      ],
      match(3, [slot(1, "Delta"), slot(2, null)]),
    );
    fake.set("POST /matches/m1/result", [201, corrected]);
    await ui.clear(screen.getByLabelText("Score d'Alpha"));
    await ui.type(screen.getByLabelText("Score d'Alpha"), "1");
    await ui.clear(screen.getByLabelText("Score de Delta"));
    await ui.type(screen.getByLabelText("Score de Delta"), "3");
    await ui.click(screen.getByRole("radio", { name: "Delta" }));
    await ui.type(
      screen.getByLabelText("Raison de la correction"),
      "Scores inversés",
    );
    await ui.click(
      screen.getByRole("button", { name: "Enregistrer la correction" }),
    );

    await waitFor(() =>
      expect(toastMessages("polite")).toEqual([
        "Delta gagne Match 1 et passe en finale.",
      ]),
    );
    expect(fake.calls.at(-2)?.body).toEqual({
      scores: [1, 3],
      winnerSlot: 2,
      reason: "Scores inversés",
    });
  });

  it("asks for games won in a best of 3, and explains a wrong score", async () => {
    const bo3 = bracketOf(
      start.rounds[0].matches.map((m) => ({ ...m, bestOf: 3 })),
      start.rounds[1].matches[0],
    );
    const { fake, ui } = setup(bo3);
    const refused =
      "Match 1 is a best of 3: enter the games won, the winner has 2";
    fake.set("POST /matches/m1/result", [
      400,
      { message: [refused], errors: { scores: [refused] } },
    ]);
    await ui.click(
      await screen.findByRole("button", {
        name: "Saisir le résultat de Match 1",
      }),
    );
    const alpha = screen.getByLabelText("Score d'Alpha");
    const described = () =>
      alpha
        .getAttribute("aria-describedby")!
        .split(" ")
        .map((id) => document.getElementById(id)?.textContent);
    expect(described()).toEqual([
      "Match en BO3 : saisis les manches gagnées. Le vainqueur en a 2, par exemple 2 – 1.",
    ]);

    await ui.type(alpha, "3");
    await ui.type(screen.getByLabelText("Score de Delta"), "1");
    await ui.click(screen.getByRole("radio", { name: "Alpha" }));
    await ui.click(
      screen.getByRole("button", { name: "Enregistrer le résultat" }),
    );
    await waitFor(() => expect(document.activeElement).toBe(alpha));
    expect(described()[1]).toBe(
      "Match 1 se joue en BO3 : saisis les manches gagnées, le vainqueur en a 2 (par exemple 2 – 1).",
    );
  });

  it("enters a draw in a round robin, which an elimination bracket does not offer", async () => {
    const { fake, ui } = setup(roundRobin());
    await ui.click(
      await screen.findByRole("button", {
        name: "Saisir le résultat de Match 3",
      }),
    );
    await ui.type(screen.getByLabelText("Score de Bravo"), "2");
    await ui.type(screen.getByLabelText("Score de Charlie"), "2");
    await ui.click(screen.getByRole("radio", { name: "Match nul" }));
    fake.set("POST /matches/m3/result", [201, roundRobin()]);
    await ui.click(
      screen.getByRole("button", { name: "Enregistrer le résultat" }),
    );
    await waitFor(() =>
      expect(
        fake.calls.find((c) => c.route === "POST /matches/m3/result")?.body,
      ).toEqual({ scores: [2, 2], winnerSlot: null }),
    );
  });

  it("offers no draw in an elimination bracket", async () => {
    const { ui } = setup();
    await ui.click(
      await screen.findByRole("button", {
        name: "Saisir le résultat de Match 1",
      }),
    );
    expect(screen.queryByRole("radio", { name: "Match nul" })).toBeNull();
  });

  it("explains a refused score in French and focuses what to fix", async () => {
    const { fake, refresh, ui } = setup();
    fake.set("POST /matches/m1/result", [
      400,
      {
        message: [
          "A match cannot end in a tie: enter the score that decided it",
        ],
        errors: {
          scores: [
            "A match cannot end in a tie: enter the score that decided it",
          ],
        },
      },
    ]);
    await ui.click(
      await screen.findByRole("button", {
        name: "Saisir le résultat de Match 1",
      }),
    );
    await ui.type(screen.getByLabelText("Score d'Alpha"), "2");
    await ui.type(screen.getByLabelText("Score de Delta"), "2");
    await ui.click(screen.getByRole("radio", { name: "Alpha" }));
    await ui.click(
      screen.getByRole("button", { name: "Enregistrer le résultat" }),
    );

    const alpha = screen.getByLabelText("Score d'Alpha");
    await waitFor(() => expect(document.activeElement).toBe(alpha));
    expect(alpha.getAttribute("aria-invalid")).toBe("true");
    expect(
      document.getElementById(alpha.getAttribute("aria-describedby")!)
        ?.textContent,
    ).toBe(
      "Un match ne peut pas finir à égalité : saisis le score qui a départagé les équipes.",
    );
    // Nothing announced until a result is saved
    expect(toastMessages("polite")).toEqual([]);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("points out a match made stale by a correction, in the same announcement", async () => {
    const staleFinal = bracketOf(
      afterMatch1.rounds[0].matches,
      match(
        3,
        [slot(1, "Alpha", { score: 2 }), slot(2, "Bravo", { score: 0 })],
        {
          state: "stale",
          hasResult: true,
        },
      ),
    );
    const { fake, ui } = setup(afterMatch1);
    await ui.click(
      await screen.findByRole("button", { name: "Corriger de Match 1" }),
    );
    fake.set("POST /matches/m1/result", [201, staleFinal]);
    await ui.type(screen.getByLabelText("Raison de la correction"), "Erreur");
    await ui.click(
      screen.getByRole("button", { name: "Enregistrer la correction" }),
    );

    await waitFor(() =>
      expect(toastMessages("polite")).toEqual([
        "Alpha gagne Match 1 et passe en finale. Match 3 est à corriger : ses équipes ont changé.",
      ]),
    );
    expect(
      screen.getByText(/Match 3 est à corriger : un résultat précédent/),
    ).toBeTruthy();
    expect(
      within(card("Match 3")).getByText("À corriger : les équipes ont changé"),
    ).toBeTruthy();
  });

  it("cancels the form and returns to the match", async () => {
    const { ui } = setup();
    const open = await screen.findByRole("button", {
      name: "Saisir le résultat de Match 2",
    });
    await ui.click(open);
    await ui.click(screen.getByRole("button", { name: "Annuler" }));
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole("button", { name: "Saisir le résultat de Match 2" }),
      ),
    );
  });

  it("keeps the tournament's admin sections one link away", async () => {
    setup();
    const nav = await screen.findByRole("navigation", {
      name: "Administration du tournoi",
    });
    const results = within(nav).getByRole("link", { name: "Résultats" });
    expect(results.getAttribute("aria-current")).toBe("page");
    expect(
      within(nav).getByRole("link", { name: "Horaires" }).getAttribute("href"),
    ).toBe("/admin/tournaments/t1#horaires");
  });

  it("says when the tournament has no bracket yet", async () => {
    fakeApi({
      "GET /tournaments/t1": [200, { ...tournament, status: "draft" }],
      "GET /tournaments/t1/bracket": [
        404,
        { message: "This tournament has no bracket yet" },
      ],
    });
    render(<ResultsBoard id="t1" />);
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Ce tournoi n'a pas encore d'arbre : génère-le depuis la page du tournoi.",
    );
  });

  it("passes the axe checks in both views, form open", async () => {
    const { ui, container } = setup(afterMatch1);
    await ui.click(
      await screen.findByRole("button", { name: "Corriger de Match 1" }),
    );
    await expectNoAxeViolations(container);
    await ui.click(screen.getByRole("button", { name: "Tableau" }));
    await expectNoAxeViolations(container);
  });
});

describe("ResultsBoard, Swiss", () => {
  // Round 1 is over: Bravo beat Delta
  const roundOver = () => {
    const b = swiss();
    b.rounds[0].matches[1] = {
      ...b.rounds[0].matches[1],
      state: "decided",
      hasResult: true,
    };
    return b;
  };

  it("waits for the round to be played before pairing the next", async () => {
    setup(swiss());
    expect(
      await screen.findByText(
        "À générer quand la ronde 1 sera terminée : encore 1 match à jouer.",
      ),
    ).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Générer la ronde 2" }),
    ).toBeNull();
  });

  it("pairs the next round and says who plays", async () => {
    const { fake, refresh, ui, container } = setup(roundOver());
    const paired = roundOver();
    paired.rounds.push({
      bracket: "winners",
      round: 2,
      matches: [
        { ...paired.rounds[0].matches[0], id: "m3", label: "Match 3" },
        { ...paired.rounds[0].matches[1], id: "m4", label: "Match 4" },
      ],
    });
    paired.groups[0].rests.push({
      round: 2,
      team: { id: "id-Charlie", name: "Charlie", tag: null },
    });
    fake.set("POST /tournaments/t1/bracket/rounds", [201, paired]);
    await screen.findByRole("heading", { name: "Ronde 2 sur 3" });
    await expectNoAxeViolations(container);
    await ui.click(screen.getByRole("button", { name: "Générer la ronde 2" }));

    await waitFor(() =>
      expect(toastMessages("polite")).toContain(
        "Ronde 2 générée : 2 matchs. Exempt : Charlie.",
      ),
    );
    expect(refresh).toHaveBeenCalledWith("winter-cup");
    expect(screen.getByRole("heading", { name: "Ronde 3 sur 3" })).toBeTruthy();
  });

  it("explains a refused pairing in French", async () => {
    const { fake, ui } = setup(roundOver());
    fake.set("POST /tournaments/t1/bracket/rounds", [
      409,
      { message: "Round 1 is not finished: 1 match left to play" },
    ]);
    await ui.click(
      await screen.findByRole("button", { name: "Générer la ronde 2" }),
    );
    expect(
      await screen.findByText(
        "La ronde 1 n'est pas terminée : encore 1 match à jouer avant d'apparier la suivante.",
      ),
    ).toBeTruthy();
  });

  it("moves to the final stage, which is read from the API", async () => {
    const { groups, final } = groupsThenFinal();
    const { fake, ui } = setup(groups);
    await screen.findByRole("table", { name: "Classement du groupe A" });
    fake.set("GET /tournaments/t1/bracket", [200, final]);
    await ui.click(
      screen.getByRole("button", { name: "Phase finale · en attente" }),
    );
    expect(await screen.findAllByText("1er du groupe A")).not.toHaveLength(0);
    expect(fake.calls.at(-1)).toMatchObject({
      route: "GET /tournaments/t1/bracket",
      search: "stage=2",
    });
    expect(
      screen
        .getByRole("button", { name: "Phase finale · en attente" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
  });
});

describe("ResultsBoard, FFA", () => {
  // Round 1 is made but not played yet
  const unplayed = () => {
    const b = ffa();
    const [lobby] = b.rounds[0].matches;
    b.rounds[0].matches[0] = {
      ...lobby,
      state: "pending",
      hasResult: false,
      predictionLock: null,
      slots: lobby.slots.map((slot) => ({
        ...slot,
        placement: null,
        points: null,
        winner: false,
      })),
    };
    return b;
  };

  it("enters the place of each team and announces the winner", async () => {
    const { fake, ui } = setup(unplayed());
    fake.set("POST /matches/m1/placements", [201, ffa()]);
    fake.set("GET /tournaments/t1", [200, tournament]);
    await ui.click(
      await screen.findByRole("button", {
        name: "Saisir le résultat de Lobby 1",
      }),
    );
    expect(
      screen.getByRole("heading", { name: "Résultat de Lobby 1" }),
    ).toBeTruthy();
    for (const [team, place] of [
      ["Place d'Alpha", "2e"],
      ["Place de Bravo", "4e"],
      ["Place de Charlie", "1re"],
      ["Place de Delta", "3e"],
    ]) {
      await ui.selectOptions(screen.getByLabelText(team), place);
    }
    await ui.click(
      screen.getByRole("button", { name: "Enregistrer le classement" }),
    );
    await waitFor(() =>
      expect(toastMessages("polite")).toEqual(["Charlie gagne Lobby 1."]),
    );
    expect(
      fake.calls.find((c) => c.route === "POST /matches/m1/placements")?.body,
    ).toEqual({ placements: [2, 4, 1, 3] });
  });

  it("says next to the team which place is wrong", async () => {
    const { fake, ui } = setup(unplayed());
    const message =
      "placement 1 is already given to slot 1: each place goes to one team";
    fake.set("POST /matches/m1/placements", [
      400,
      { message: [message], errors: { "placements.1": [message] } },
    ]);
    await ui.click(
      await screen.findByRole("button", {
        name: "Saisir le résultat de Lobby 1",
      }),
    );
    await ui.selectOptions(screen.getByLabelText("Place d'Alpha"), "1re");
    await ui.selectOptions(screen.getByLabelText("Place de Bravo"), "1re");
    await ui.click(
      screen.getByRole("button", { name: "Enregistrer le classement" }),
    );
    const bravo = screen.getByLabelText("Place de Bravo");
    await waitFor(() => expect(document.activeElement).toBe(bravo));
    expect(bravo.getAttribute("aria-invalid")).toBe("true");
    expect(
      document.getElementById(bravo.getAttribute("aria-describedby")!)
        ?.textContent,
    ).toBe(
      "«Place de Bravo» : la place 1 est déjà donnée à une autre équipe. Chaque place ne va qu'à une équipe.",
    );
  });

  it("makes the next round and says who the cut left out", async () => {
    const { fake, ui, container } = setup(ffa());
    const next = ffa();
    next.rounds.push({
      bracket: "winners",
      round: 2,
      matches: [
        {
          ...next.rounds[0].matches[0],
          id: "m2",
          label: "Lobby 2",
          state: "pending",
          hasResult: false,
          slots: next.rounds[0].matches[0].slots.slice(0, 2),
        },
      ],
    });
    next.groups[0].rests = [
      { round: 2, team: { id: "id-Delta", name: "Delta", tag: null } },
      { round: 2, team: { id: "id-Bravo", name: "Bravo", tag: null } },
    ];
    fake.set("POST /tournaments/t1/bracket/rounds", [201, next]);
    expect(
      await screen.findByRole("heading", { name: "Manche 2 sur 2" }),
    ).toBeTruthy();
    expect(
      screen.getByText(
        "La manche 1 est terminée. Les lobbies seront composés selon le classement, avec les 2 premières équipes seulement.",
      ),
    ).toBeTruthy();
    await expectNoAxeViolations(container);
    await ui.click(screen.getByRole("button", { name: "Générer la manche 2" }));
    await waitFor(() =>
      expect(toastMessages("polite")).toEqual([
        "Manche 2 générée : 1 lobby. Éliminées : Delta, Bravo.",
      ]),
    );
  });
});
