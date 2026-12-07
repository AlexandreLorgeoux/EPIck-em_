/**
 * @jest-environment jsdom
 */
import "@/test/mock-navigation";
import { afterEach, describe, expect, it } from "@jest/globals";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import type { LeaderboardEntry, OverallLeaderboard } from "@/lib/api/models";
import { AuthProvider } from "@/lib/auth/auth-provider";
import { expectNoAxeViolations } from "@/test/axe";
import { fakeApi, signedOut, user } from "@/test/fake-api";
import { OverallBoard } from "./overall-board";

const entry = (rank: number, id: string, points: number): LeaderboardEntry => ({
  rank,
  user: { id, displayName: `Joueur ${id}` },
  points,
  correctPicks: 2,
  predictions: 5,
});

const board = (over: Partial<OverallLeaderboard> = {}): OverallLeaderboard => ({
  page: 1,
  pageSize: 20,
  total: 2,
  entries: [entry(1, "x", 12), entry(2, user.id, 8)],
  me: entry(2, user.id, 8),
  ...over,
});

function setup(first: OverallLeaderboard, signedIn = true) {
  const fake = fakeApi({
    "GET /auth/me": signedIn ? [200, user] : [401, signedOut],
    "POST /auth/refresh": [401, signedOut],
    "GET /leaderboard": [200, first],
  });
  const view = render(
    <AuthProvider>
      <OverallBoard />
    </AuthProvider>,
  );
  return { fake, ...view };
}

afterEach(cleanup);

describe("OverallBoard", () => {
  it("ranks everyone and marks my row, with my place above the table", async () => {
    const { container } = setup(board());
    expect(
      await screen.findByText("Tu es 2e sur 2 avec 8 points."),
    ).toBeTruthy();
    const mine = screen
      .getAllByRole("row")
      .find((row) => row.getAttribute("aria-current") === "true")!;
    expect(within(mine).getByRole("rowheader").textContent).toBe(
      `Joueur ${user.id} (toi)`,
    );
    await act(() => expectNoAxeViolations(container));
  });

  it("puts my row first when I am on another page", async () => {
    const far = entry(57, user.id, 1);
    setup(board({ total: 60, entries: [entry(1, "x", 12)], me: far }));
    await screen.findByText("Tu es 57e sur 60 avec 1 point.");
    const rows = within(screen.getAllByRole("rowgroup")[1]).getAllByRole("row");
    expect(rows[0].getAttribute("aria-current")).toBe("true");
    expect(
      screen.getByRole("navigation", { name: "Pages du classement" }),
    ).toBeTruthy();
  });

  it("asks a visitor to sign in to see their place", async () => {
    setup(board({ me: null }), false);
    const link = await screen.findByRole("link", { name: "Connecte-toi" });
    expect(link.getAttribute("href")).toBe("/login?next=%2Fleaderboards");
  });

  it("says when nobody predicted yet", async () => {
    setup(board({ total: 0, entries: [], me: null }));
    expect(
      await screen.findByText("Personne n'a encore fait de pronostic."),
    ).toBeTruthy();
  });
});
