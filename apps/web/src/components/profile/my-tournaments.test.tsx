/**
 * @jest-environment jsdom
 */
import "@/test/mock-navigation";
import { afterEach, describe, expect, it } from "@jest/globals";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import type { Prediction } from "@/lib/api/models";
import { expectNoAxeViolations } from "@/test/axe";
import { fakeApi, user } from "@/test/fake-api";
import { MyTournaments } from "./my-tournaments";

const prediction = (
  tournament: Prediction["tournament"],
  points: number,
): Prediction => ({
  id: `${tournament.id}-${points}`,
  tournament,
  match: {
    id: "m",
    label: "Match 1",
    round: 1,
    scheduledAt: null,
    teams: [null, null],
  },
  team: null,
  score: null,
  status: points ? "correct" : "pending",
  points,
  locked: false,
});

const winter = { id: "t1", slug: "winter-cup", name: "Winter Cup" };
const spring = { id: "t2", slug: "spring-cup", name: "Spring Cup" };
const ranked = (rank: number, total: number) => ({
  version: "1",
  page: 1,
  pageSize: 1,
  total,
  entries: [],
  me: {
    rank,
    user: { id: user.id, displayName: user.displayName },
    points: 0,
    correctPicks: 0,
    predictions: 1,
  },
});

afterEach(cleanup);

describe("MyTournaments", () => {
  it("lists each tournament I predicted in, with my place and points", async () => {
    fakeApi({
      "GET /me/predictions": [
        200,
        [prediction(winter, 3), prediction(winter, 2), prediction(spring, 0)],
      ],
      "GET /tournaments/t1/leaderboard": [200, ranked(1, 12)],
      "GET /tournaments/t2/leaderboard": [500, { message: "Boom" }],
    });
    const { container } = render(<MyTournaments />);
    const cards = await screen.findAllByRole("listitem");
    expect(cards).toHaveLength(2);
    expect(within(cards[0]).getByRole("heading").textContent).toBe(
      "Winter Cup",
    );
    expect(within(cards[0]).getByText("1er sur 12")).toBeTruthy();
    expect(within(cards[0]).getByText("5 points · 2 pronostics")).toBeTruthy();
    expect(
      within(cards[0])
        .getByRole("link", { name: "Voir le classement de Winter Cup" })
        .getAttribute("href"),
    ).toBe("/tournaments/winter-cup/leaderboard");
    // A ranking that fails does not hide the tournament
    expect(
      within(cards[1]).getByText("Place indisponible pour l'instant"),
    ).toBeTruthy();
    await act(() => expectNoAxeViolations(container));
  });

  it("points to the tournaments when I have not predicted yet", async () => {
    fakeApi({ "GET /me/predictions": [200, []] });
    render(<MyTournaments />);
    expect(
      (
        await screen.findByRole("link", { name: "Choisis un tournoi" })
      ).getAttribute("href"),
    ).toBe("/tournaments");
  });
});
