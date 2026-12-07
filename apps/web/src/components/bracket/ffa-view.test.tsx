/**
 * @jest-environment jsdom
 */
import { describe, expect, it } from "@jest/globals";
import { render, screen, within } from "@testing-library/react";
import { expectNoAxeViolations } from "@/test/axe";
import { ffa } from "@/test/bracket";
import { BracketSwitcher } from "./bracket-switcher";

describe("FfaView", () => {
  it("explains the points, the cut and the tiebreaks in words", () => {
    render(<BracketSwitcher bracket={ffa()} timeZone="Europe/Paris" />);
    expect(
      screen.getByText(
        /2 manches, lobbies de 16 équipes au plus\. Points par place : 1re place 10 points, 2e 7, 3e 5, les suivantes 0 point\./,
      ),
    ).toBeTruthy();
    expect(
      screen.getByText(
        "Après la manche 1, seules les 2 premières équipes continuent.",
      ),
    ).toBeTruthy();
    expect(
      screen.getByText(
        "Manche 2 : composée selon le classement quand la manche 1 sera terminée.",
      ),
    ).toBeTruthy();
  });

  it("ranks the teams by points, with their best place and status", async () => {
    const { container } = render(
      <BracketSwitcher bracket={ffa()} timeZone="Europe/Paris" />,
    );
    const rows = within(
      screen.getByRole("table", { name: "Classement" }),
    ).getAllByRole("row");
    expect(
      [...rows[0].querySelectorAll("th")].map((th) => th.textContent),
    ).toEqual([
      "Rang",
      "Équipe",
      "Points",
      "Lobbies joués",
      "Victoires",
      "Meilleure place",
      "Statut",
    ]);
    expect(rows[1].textContent).toBe("1Charlie10111reEn course");
    await expectNoAxeViolations(container);
  });

  it("lists a played lobby by place, with the points of each team", () => {
    render(<BracketSwitcher bracket={ffa()} timeZone="Europe/Paris" />);
    const round = screen.getByRole("region", { name: "Manche 1" });
    // The lobby's teams, in a list ordered by place
    const places = round.querySelector("ol")!;
    expect(
      within(places)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual([
      "1reCharlie10 points",
      "2eAlpha7 points",
      "3eDelta5 points",
      "4eBravo0 point",
    ]);
  });

  it("marks the teams cut after a round", () => {
    const bracket = ffa();
    bracket.groups[0].rests = [
      { round: 2, team: { id: "id-Delta", name: "Delta", tag: null } },
      { round: 2, team: { id: "id-Bravo", name: "Bravo", tag: null } },
    ];
    render(<BracketSwitcher bracket={bracket} timeZone="Europe/Paris" />);
    const rows = within(
      screen.getByRole("table", { name: "Classement" }),
    ).getAllByRole("row");
    expect(
      rows.slice(1).map((row) => row.lastElementChild?.textContent),
    ).toEqual([
      "En course",
      "En course",
      "Éliminée après la manche 1",
      "Éliminée après la manche 1",
    ]);
  });
});
