/**
 * @jest-environment jsdom
 */
import { describe, expect, it, jest } from "@jest/globals";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Bracket } from "@/lib/api/models";
import { expectNoAxeViolations } from "@/test/axe";
import { groupsThenFinal, onlyStage, singleElimination } from "@/test/bracket";
import { BracketSwitcher } from "./bracket-switcher";

const bracket: Bracket = singleElimination({
  stage: { id: "s1", name: "Bracket", format: "single_elim", seeding: "auto" },
  rounds: [
    {
      round: 1,
      matches: [
        {
          id: "m1",
          label: "Match 1",
          position: 1,
          state: "decided",
          hasResult: true,
          scheduledAt: "2026-12-05T13:00:00.000Z",
          predictionLock: "played",
          slots: [
            {
              position: 1,
              state: "assigned",
              seed: 1,
              team: { id: "a", name: "Alpha", tag: null },
              score: 2,
              winner: true,
            },
            {
              position: 2,
              state: "assigned",
              seed: 2,
              team: { id: "b", name: "Bravo", tag: null },
              score: 0,
              winner: false,
            },
          ],
        },
      ],
    },
  ],
});

describe("BracketSwitcher, read-only", () => {
  it("shows both views without any result button", async () => {
    const ui = userEvent.setup();
    const { container } = render(
      <BracketSwitcher bracket={bracket} timeZone="Europe/Paris" />,
    );
    // 13:00 UTC is 14:00 in Paris in December, read with its zone
    const start = container.querySelector("time")!;
    expect(start.getAttribute("datetime")).toBe("2026-12-05T13:00:00.000Z");
    expect(start.textContent).toBe("sam. 5 déc., 14:00 (heure de Paris)");
    expect(screen.getByRole("heading", { name: "Finale" })).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: /Saisir|Corriger/ }),
    ).toBeNull();
    await expectNoAxeViolations(container);

    await ui.click(screen.getByRole("button", { name: "Tableau" }));
    const header = screen
      .getAllByRole("columnheader")
      .map((h) => h.textContent);
    expect(header).toEqual([
      "Match",
      "Début",
      "Équipe 1",
      "Score",
      "Équipe 2",
      "État",
      "Suite",
    ]);
    expect(screen.getByRole("cell", { name: "2 – 0" })).toBeTruthy();
    await expectNoAxeViolations(container);
  });
});

describe("BracketSwitcher, double elimination", () => {
  const ref = (label: string) => ({ id: label, label });
  const open = (from: string, kind: "winner" | "loser" = "winner") => ({
    position: 1,
    state: "open" as const,
    seed: null,
    team: null,
    score: null,
    winner: false,
    from: { kind, match: ref(from) },
  });
  const pending = (label: string, extra: object = {}) => ({
    id: label,
    label,
    position: 1,
    bestOf: 1,
    group: null,
    state: "pending" as const,
    hasResult: false,
    scheduledAt: null,
    predictionLock: "teams-unknown" as const,
    winnerTo: null,
    loserTo: null,
    slots: [open("Match 1"), { ...open("Match 2", "loser"), position: 2 }],
    ...extra,
  });
  const double: Bracket = {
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
      {
        bracket: "winners",
        round: 1,
        matches: [
          pending("Match 1", {
            winnerTo: ref("Match 3"),
            loserTo: ref("Match 2"),
          }),
        ],
      },
      {
        bracket: "losers",
        round: 1,
        matches: [pending("Match 2", { winnerTo: ref("Match 3") })],
      },
      {
        bracket: "grand_final",
        round: 1,
        matches: [pending("Match 3")],
      },
    ],
  };

  it("draws each side under its own heading, in both views", async () => {
    const ui = userEvent.setup();
    const { container } = render(
      <BracketSwitcher bracket={double} timeZone="Europe/Paris" />,
    );
    expect(
      screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent),
    ).toEqual([
      "Tableau des gagnants",
      "Tableau des perdants",
      "Grande finale",
    ]);
    expect(
      screen.getAllByRole("heading", { level: 4 }).map((h) => h.textContent),
    ).toEqual(["Match 1", "Match 2", "Match 3"]);
    expect(
      screen.getByText("Le vainqueur joue Match 3, le perdant Match 2"),
    ).toBeTruthy();
    expect(screen.getAllByText("Perdant de Match 2")).toHaveLength(3);
    await expectNoAxeViolations(container);

    await ui.click(screen.getByRole("button", { name: "Tableau" }));
    expect(
      screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent),
    ).toEqual([
      "Tableau des gagnants : finale",
      "Tableau des perdants : finale",
      "Grande finale",
    ]);
    await expectNoAxeViolations(container);
  });

  it("says a beaten team drops to the losers bracket, not out", () => {
    const team = (name: string, winner: boolean, position: number) => ({
      position,
      state: "assigned" as const,
      seed: position,
      team: { id: name, name, tag: null },
      score: winner ? 2 : 0,
      winner,
      from: null,
    });
    const played: Bracket = {
      ...double,
      rounds: [
        {
          ...double.rounds[0],
          matches: [
            {
              ...double.rounds[0].matches[0],
              state: "decided",
              hasResult: true,
              slots: [team("Alpha", true, 1), team("Bravo", false, 2)],
            },
          ],
        },
        ...double.rounds.slice(1),
      ],
    };
    render(<BracketSwitcher bracket={played} timeZone="Europe/Paris" />);
    expect(screen.getByText("Défaite")).toBeTruthy();
    expect(screen.queryByText("Éliminé")).toBeNull();
  });
});

describe("BracketSwitcher, several stages", () => {
  it("moves between stages and says the final waits for its teams", async () => {
    const ui = userEvent.setup();
    const onStage = jest.fn();
    const { final } = groupsThenFinal();
    const { container } = render(
      <BracketSwitcher
        bracket={final}
        timeZone="Europe/Paris"
        onStage={onStage}
      />,
    );
    const stages = screen.getByRole("group", { name: "Phases" });
    const buttons = within(stages).getAllByRole("button");
    expect(
      buttons.map((b) => [b.textContent, b.getAttribute("aria-pressed")]),
    ).toEqual([
      ["Poules · en cours", "false"],
      ["Phase finale · en attente", "true"],
    ]);
    expect(
      screen.getByText(
        "Les équipes de cette phase seront connues quand tous les matchs de la phase Poules seront joués.",
      ),
    ).toBeTruthy();
    expect(screen.getAllByText("1er du groupe A").length).toBeGreaterThan(0);
    expect(screen.getAllByText("2e du groupe A").length).toBeGreaterThan(0);
    await ui.click(buttons[1]);
    expect(onStage).not.toHaveBeenCalled();
    await ui.click(buttons[0]);
    expect(onStage).toHaveBeenCalledWith(1);
    await expectNoAxeViolations(container);
  });

  it("marks the places that qualify in the standings", async () => {
    const { groups } = groupsThenFinal();
    const { container } = render(
      <BracketSwitcher
        bracket={groups}
        timeZone="Europe/Paris"
        onStage={() => {}}
      />,
    );
    expect(
      screen.getByText(/Les 2 premiers passent en phase finale\./),
    ).toBeTruthy();
    const rows = within(
      screen.getByRole("table", { name: "Classement du groupe A" }),
    ).getAllByRole("row");
    expect(rows[0].textContent).toContain("Qualification");
    expect(
      rows.slice(1).map((row) => row.lastElementChild?.textContent),
    ).toEqual(["Place qualificative", "Place qualificative", ""]);
    await expectNoAxeViolations(container);
  });

  it("says who went through once the stage is complete", () => {
    const { groups } = groupsThenFinal();
    const done = {
      ...groups,
      stages: groups.stages.map((s) => ({ ...s, state: "complete" as const })),
    };
    render(<BracketSwitcher bracket={done} timeZone="Europe/Paris" />);
    const rows = within(
      screen.getByRole("table", { name: "Classement du groupe A" }),
    ).getAllByRole("row");
    expect(
      rows.slice(1).map((row) => row.lastElementChild?.textContent),
    ).toEqual(["Qualifiée", "Qualifiée", "Éliminée"]);
  });

  it("shows no stage choice for a tournament of one stage", () => {
    render(
      <BracketSwitcher
        bracket={bracket}
        timeZone="Europe/Paris"
        onStage={() => {}}
      />,
    );
    expect(screen.queryByRole("group", { name: "Phases" })).toBeNull();
  });
});
