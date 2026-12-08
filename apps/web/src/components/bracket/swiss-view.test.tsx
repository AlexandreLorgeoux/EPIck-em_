/**
 * @jest-environment jsdom
 */
import { describe, expect, it } from "@jest/globals";
import { render, screen, within } from "@testing-library/react";
import { expectNoAxeViolations } from "@/test/axe";
import { swiss } from "@/test/bracket";
import { BracketSwitcher } from "./bracket-switcher";

describe("BracketSwitcher, Swiss", () => {
  it("shows the standings with the Buchholz score, then each round", async () => {
    const { container } = render(
      <BracketSwitcher bracket={swiss()} timeZone="Europe/Paris" />,
    );
    expect(screen.queryByRole("button", { name: "Arbre" })).toBeNull();
    expect(screen.getByText(/^3 rondes\./)).toBeTruthy();

    const standings = screen.getByRole("table", { name: "Classement" });
    const rows = within(standings)
      .getAllByRole("row")
      .slice(1)
      .map((row) =>
        [...row.querySelectorAll("th, td")].map((cell) => cell.textContent),
      );
    expect(rows[0]).toEqual([
      "1",
      "AlphaDevant Echo grâce à la différence de manches",
      "1",
      "0",
      "0",
      "2 – 1",
      "+1",
    ]);
    expect(rows.map((row) => row.length)).toEqual([7, 7, 7, 7, 7]);

    const round1 = screen.getByRole("region", { name: "Ronde 1" });
    expect(within(round1).getByText("Vainqueur")).toBeTruthy();
    expect(
      within(round1).getByText("Exempt : Echo, victoire sans jouer"),
    ).toBeTruthy();
    // Round 2 does not exist yet: paired once round 1 is over
    expect(
      screen.getByText(
        "Ronde 2 : appariée selon le classement quand la ronde 1 sera terminée.",
      ),
    ).toBeTruthy();
    await expectNoAxeViolations(container);
  });

  it("explains a Buchholz tiebreak in words", () => {
    const bracket = swiss();
    bracket.groups[0].standings[0].tiebreak = "buchholz";
    render(<BracketSwitcher bracket={bracket} timeZone="Europe/Paris" />);
    expect(
      screen.getByRole("rowheader", {
        name: "Alpha Devant Echo grâce au Buchholz : ses adversaires ont gagné plus de matchs",
      }),
    ).toBeTruthy();
  });
});
