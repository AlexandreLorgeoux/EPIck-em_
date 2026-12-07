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
  ResultSheet,
} from "@/lib/api/models";
import { expectNoAxeViolations } from "@/test/axe";
import { fakeApi } from "@/test/fake-api";
import { withToasts } from "@/test/toasts";
import { ResultForm } from "./result-form";

const slot = (position: number, name: string): BracketSlot => ({
  position,
  state: "assigned",
  seed: position,
  team: { id: `team-${name}`, name, tag: null },
  score: null,
  winner: false,
  from: null,
});

const match = (bestOf: number): BracketMatch => ({
  id: "m1",
  label: "Match 1",
  position: 1,
  bestOf,
  group: null,
  state: "pending",
  winnerTo: null,
  loserTo: null,
  hasResult: false,
  scheduledAt: null,
  predictionLock: null,
  slots: [slot(1, "Alpha"), slot(2, "Delta")],
});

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
      id: "k",
      name: "Kills",
      type: "number",
      scope: "player",
      options: [],
      hidden: false,
    },
    {
      id: "mvp",
      name: "MVP",
      type: "player",
      scope: "round",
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

function setup(bestOf: number) {
  const fake = fakeApi({
    "GET /matches/m1/result": [200, sheet(bestOf)],
    "POST /matches/m1/result": [201, {} as Bracket],
  });
  const onSaved = jest.fn();
  const view = render(
    withToasts(
      <ResultForm
        match={match(bestOf)}
        onSaved={onSaved}
        onCancel={() => {}}
      />,
    ),
  );
  return { fake, onSaved, ui: userEvent.setup(), ...view };
}

const posted = (fake: ReturnType<typeof fakeApi>) =>
  fake.calls.find((c) => c.route === "POST /matches/m1/result")?.body;

describe("ResultForm with the game's statistics", () => {
  it("asks the statistics of a best of 1, sent as its one round", async () => {
    const { fake, onSaved, ui, container } = setup(1);
    const group = await screen.findByRole("group", {
      name: "Statistiques du match (facultatif)",
    });
    await expectNoAxeViolations(container);

    await ui.type(screen.getByLabelText("Score d'Alpha"), "13");
    await ui.type(screen.getByLabelText("Score de Delta"), "9");
    await ui.click(screen.getByRole("radio", { name: "Alpha" }));
    await ui.selectOptions(within(group).getByLabelText("Carte"), "Bind");
    await ui.type(within(group).getByLabelText("Kills, Orion"), "17");
    await ui.selectOptions(within(group).getByLabelText("MVP"), "Nova");
    await ui.click(
      screen.getByRole("button", { name: "Enregistrer le résultat" }),
    );

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(posted(fake)).toEqual({
      scores: [13, 9],
      winnerSlot: 1,
      rounds: [
        {
          scores: [13, 9],
          stats: [
            { statId: "map", value: "Bind" },
            { statId: "k", playerId: "p2", value: 17 },
            { statId: "mvp", value: "p1" },
          ],
        },
      ],
    });
  });

  it("asks each game of a best of 3, and puts the API's error on its round", async () => {
    const { fake, ui, container } = setup(3);
    const game2 = await screen.findByRole("group", { name: "Manche 2" });
    expect(screen.getAllByRole("group", { name: /^Manche/ })).toHaveLength(3);
    await expectNoAxeViolations(container);

    await ui.type(screen.getByLabelText("Score d'Alpha"), "2");
    await ui.type(screen.getByLabelText("Score de Delta"), "0");
    await ui.click(screen.getByRole("radio", { name: "Alpha" }));
    const game1 = screen.getByRole("group", { name: "Manche 1" });
    await ui.type(within(game1).getByLabelText("Alpha, manche 1"), "13");
    await ui.type(within(game1).getByLabelText("Delta, manche 1"), "9");
    await ui.type(within(game2).getByLabelText("Alpha, manche 2"), "12");
    await ui.type(within(game2).getByLabelText("Delta, manche 2"), "12");

    const refused =
      "round 2 cannot end in a tie: enter the score that decided it";
    fake.set("POST /matches/m1/result", [
      400,
      { message: [refused], errors: { "rounds.1.scores": [refused] } },
    ]);
    await ui.click(
      screen.getByRole("button", { name: "Enregistrer le résultat" }),
    );

    expect(
      await within(game2).findByText(
        "La manche 2 ne peut pas finir à égalité : saisis le score qui l'a décidée.",
      ),
    ).toBeTruthy();
    const first = within(game2).getByLabelText("Alpha, manche 2");
    expect(first.getAttribute("aria-invalid")).toBe("true");
    await waitFor(() => expect(document.activeElement).toBe(first));
    // The third game, left empty, is not sent
    expect(posted(fake)).toMatchObject({
      rounds: [{ scores: [13, 9] }, { scores: [12, 12] }],
    });
    await expectNoAxeViolations(container);
  });

  it("starts a correction from the saved rounds and statistics", async () => {
    const saved = {
      ...sheet(1),
      result: {
        version: 1,
        winnerSlot: 1,
        rounds: [
          {
            scores: [13, 9] as [number, number],
            stats: [
              { statId: "map", value: "Ascent" },
              { statId: "k", playerId: "p1", value: 21 },
            ],
          },
        ],
      },
    };
    fakeApi({ "GET /matches/m1/result": [200, saved] });
    render(
      withToasts(
        <ResultForm
          match={{ ...match(1), hasResult: true }}
          onSaved={() => {}}
          onCancel={() => {}}
        />,
      ),
    );
    expect(
      (await screen.findByLabelText<HTMLSelectElement>("Carte")).value,
    ).toBe("Ascent");
    expect(screen.getByLabelText<HTMLInputElement>("Kills, Nova").value).toBe(
      "21",
    );
  });

  it("takes the score alone when the game has nothing to ask", async () => {
    const fake = fakeApi({
      "GET /matches/m1/result": [200, { ...sheet(1), stats: [] }],
    });
    render(
      withToasts(
        <ResultForm match={match(1)} onSaved={() => {}} onCancel={() => {}} />,
      ),
    );
    await waitFor(() => expect(fake.count("GET /matches/m1/result")).toBe(1));
    expect(screen.queryByRole("group", { name: /Statistiques/ })).toBeNull();
  });
});
