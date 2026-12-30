/**
 * @jest-environment jsdom
 */
import "@/test/mock-navigation";
import { afterEach, describe, expect, it } from "@jest/globals";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Tournament } from "@/lib/api/models";
import { expectNoAxeViolations } from "@/test/axe";
import { mockPathname, mockRouter } from "@/test/mock-navigation";
import { TournamentsView } from "./tournaments-view";

const base: Tournament = {
  id: "t1",
  slug: "coupe-d-hiver",
  name: "Coupe d'hiver",
  game: { id: "g1", name: "Arène Turbo" },
  description: null,
  rulesText: null,
  venueMode: "online",
  venue: null,
  participantKind: "team",
  teamMinStarters: 1,
  teamMaxStarters: 1,
  teamMaxSubstitutes: 0,
  startsAt: "2026-12-16T11:55:32.044Z",
  endsAt: null,
  timezone: "Europe/Paris",
  status: "running",
  owner: { id: "u1", displayName: "Organisatrice" },
  origin: "internal",
  readOnly: false,
  source: null,
};

const tournaments: Tournament[] = [
  base,
  {
    ...base,
    id: "t2",
    slug: "open-printemps",
    name: "Open Printemps",
    game: { id: "g2", name: "Givre et Gloire" },
    status: "published",
    startsAt: null,
  },
  {
    ...base,
    id: "t3",
    slug: "coupe-terminee",
    name: "Coupe Terminée",
    status: "finished",
  },
];

afterEach(() => {
  cleanup();
  mockPathname.current = "/tournaments";
  mockRouter.replace.mockReset();
});

describe("TournamentsView", () => {
  it("shows tournaments and the date-to-announce state", async () => {
    mockPathname.current = "/tournaments";
    const { container } = render(<TournamentsView tournaments={tournaments} />);

    expect(screen.getByRole("link", { name: "Open Printemps" })).toBeTruthy();
    expect(screen.getByText(/date à annoncer/i)).toBeTruthy();
    expect(screen.queryByText("début —")).toBeNull();
    await expectNoAxeViolations(container);
  });

  it("filters by status and reflects the active filter in links", async () => {
    mockPathname.current = "/tournaments";
    render(<TournamentsView tournaments={tournaments} status="running" />);

    expect(screen.getByRole("link", { name: "Coupe d'hiver" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Open Printemps" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Coupe Terminée" })).toBeNull();

    const active = screen.getByRole("link", { name: "En cours" });
    expect(active.getAttribute("aria-current")).toBe("true");
    expect(
      screen.getByRole("link", { name: "Tous" }).getAttribute("href"),
    ).toBe("/tournaments");
    expect(
      screen.getByRole("link", { name: "Terminés" }).getAttribute("href"),
    ).toBe("/tournaments?status=finished");
  });

  it("filters by game and updates the URL when the game changes", async () => {
    mockPathname.current = "/tournaments";
    render(<TournamentsView tournaments={tournaments} game="g2" />);

    expect(screen.getByRole("link", { name: "Open Printemps" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Coupe d'hiver" })).toBeNull();

    const select = screen.getByLabelText("Jeu");
    await userEvent.setup().selectOptions(select, "g1");
    expect(mockRouter.replace).toHaveBeenCalledWith("/tournaments?game=g1");
  });

  it("shows an explicit empty state when no tournament matches", async () => {
    render(
      <TournamentsView tournaments={tournaments} status="finished" game="g2" />,
    );
    expect(screen.getByRole("status").textContent).toContain(
      "Aucun tournoi ne correspond à ces filtres.",
    );
  });

  it("shows an explicit empty state when there is no tournament", async () => {
    render(<TournamentsView tournaments={[]} />);
    expect(screen.getByRole("status").textContent).toContain(
      "Aucun tournoi pour l’instant",
    );
  });
});
