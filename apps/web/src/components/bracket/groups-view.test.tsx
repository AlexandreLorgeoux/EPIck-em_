/**
 * @jest-environment jsdom
 */
import { describe, expect, it } from "@jest/globals";
import { render, screen, within } from "@testing-library/react";
import { expectNoAxeViolations } from "@/test/axe";
import { roundRobin } from "@/test/bracket";
import { BracketSwitcher } from "./bracket-switcher";

describe("BracketSwitcher, round robin", () => {
  it("shows the standings and the matches of each group, without a bracket", async () => {
    const { container } = render(
      <BracketSwitcher bracket={roundRobin()} timeZone="Europe/Paris" />,
    );
    // No tree to draw: no switch between tree and table
    expect(screen.queryByRole("button", { name: "Arbre" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Groupe A" })).toBeTruthy();
    expect(
      screen.getByText("Victoire 3 points, nul 1 point, défaite 0 point."),
    ).toBeTruthy();

    const standings = screen.getByRole("table", {
      name: "Classement du groupe A",
    });
    const rows = within(standings)
      .getAllByRole("row")
      .slice(1)
      .map((row) =>
        [...row.querySelectorAll("th, td")].map((cell) => cell.textContent),
      );
    expect(rows).toEqual([
      ["1", "Alpha", "4", "2", "1", "1", "0", "3 – 1", "+2"],
      ["2", "Bravo", "1", "1", "0", "1", "0", "1 – 1", "0"],
      ["3", "Charlie", "0", "1", "0", "0", "1", "0 – 2", "-2"],
    ]);

    const day1 = screen.getByRole("region", { name: "Journée 1, groupe A" });
    expect(within(day1).getAllByText("Nul")).toHaveLength(2);
    expect(within(day1).getByText("Au repos : Charlie")).toBeTruthy();
    const day2 = screen.getByRole("region", { name: "Journée 2, groupe A" });
    expect(within(day2).getByText("Vainqueur")).toBeTruthy();
    // Beaten, not out: the team plays on in its group
    expect(within(day2).getByText("Défaite")).toBeTruthy();
    expect(within(day2).queryByText("Éliminé")).toBeNull();
    await expectNoAxeViolations(container);
  });

  it("says in words why two teams on the same points are in that order", () => {
    const bracket = roundRobin();
    const [alpha, bravo] = bracket.groups[0].standings;
    bracket.groups[0].standings = [
      { ...alpha, points: 4, tiebreak: "head_to_head" },
      { ...bravo, points: 4 },
      bracket.groups[0].standings[2],
    ];
    render(<BracketSwitcher bracket={bracket} timeZone="Europe/Paris" />);
    expect(
      screen.getByRole("rowheader", {
        name: "Alpha Devant Bravo grâce à la confrontation directe",
      }),
    ).toBeTruthy();
  });
});
