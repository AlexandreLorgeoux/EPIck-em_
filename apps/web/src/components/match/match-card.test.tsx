/**
 * @jest-environment jsdom
 */
import { describe, expect, it } from "@jest/globals";
import { render, screen, within } from "@testing-library/react";
import { expectNoAxeViolations } from "@/test/axe";
import { match } from "@/test/matches";
import type { BracketMatch } from "@/lib/api/models";
import { MatchCard } from "./match-card";

function renderCard(m: BracketMatch, href?: string) {
  return render(
    <MatchCard
      item={{ match: m, round: "Demi-finales" }}
      timeZone="Europe/Paris"
      tournament="Coupe d'hiver"
      href={href}
    />,
  );
}

describe("MatchCard", () => {
  it("says where the match is played and names it for screen readers", () => {
    renderCard(match(1, null));
    expect(screen.getByText(/Demi-finales · Match 1/).textContent).toContain(
      "Coupe d'hiver",
    );
    expect(
      screen.getByRole("heading", { name: "Alpha contre Bravo" }),
    ).toBeTruthy();
  });

  it("shows a live match with its LIVE badge", () => {
    renderCard(match(1, "started"));
    expect(screen.getByText("En direct")).toBeTruthy();
    expect(screen.queryByText("0")).toBeNull();
  });

  it("marks the winner of a played match in words, with the scores", () => {
    renderCard(match(1, "played"));
    expect(screen.getByText("Terminé")).toBeTruthy();
    const rows = screen.getAllByRole("listitem");
    expect(rows.map((row) => row.textContent)).toEqual([
      "AlphaVainqueur2",
      "Bravo1",
    ]);
  });

  it("says when an upcoming match starts and that predictions are open", () => {
    const soon = new Date(Date.now() + 2 * 3600_000).toISOString();
    renderCard(match(1, null, soon));
    const time = screen.getByText((_, el) => el?.tagName === "TIME");
    expect(time.getAttribute("dateTime")).toBe(soon);
    expect(time.textContent).toContain("dans 2 heures");
    expect(screen.getByText(/Pronostics ouverts/)).toBeTruthy();
  });

  it("says a match waits for its teams", () => {
    renderCard(match(1, "teams-unknown"));
    expect(screen.getByText("En attente des équipes")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Match 1" })).toBeTruthy();
  });

  it("links the teams and scores, with a name that says where it goes", () => {
    renderCard(match(1, "played"), "/tournaments/coupe/bracket");
    const link = screen.getByRole("link", {
      name: "Alpha contre Bravo : voir le match",
    });
    expect(link.getAttribute("href")).toBe("/tournaments/coupe/bracket");
    expect(within(link).getAllByRole("listitem")).toHaveLength(2);
  });

  it("passes the axe checks in every state", async () => {
    for (const lock of [null, "started", "played", "teams-unknown"] as const) {
      const { container, unmount } = renderCard(match(1, lock), "/t");
      await expectNoAxeViolations(container);
      unmount();
    }
  });
});
