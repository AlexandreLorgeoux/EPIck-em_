/**
 * @jest-environment jsdom
 */
import "@/test/mock-navigation";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from "@jest/globals";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Prediction, PredictionStatus } from "@/lib/api/models";
import { AuthProvider } from "@/lib/auth/auth-provider";
import { addSeenResults, readSeenResults } from "@/lib/seen-results";
import { expectNoAxeViolations } from "@/test/axe";
import { fakeApi, signedOut, user } from "@/test/fake-api";
import { ResultsRecap } from "./results-recap";

const KEY = `oc-seen-results:${user.id}`;

const prediction = (
  id: string,
  status: PredictionStatus,
  points = 0,
): Prediction => ({
  id,
  tournament: { id: "t1", slug: "coupe", name: "Coupe" },
  match: {
    id: `m-${id}`,
    label: "Match 1",
    round: 1,
    scheduledAt: null,
    teams: [],
  },
  team: null,
  score: null,
  status,
  points,
  locked: status !== "pending",
});

const me = (rank: number) => ({
  rank,
  user: { id: user.id, displayName: user.displayName },
  points: 12,
  correctPicks: 3,
  predictions: 5,
});

function setup(predictions: Prediction[], rank: number | null) {
  const fake = fakeApi({
    "GET /auth/me": [200, user],
    "GET /me/predictions": [200, predictions],
    "GET /leaderboard":
      rank === null
        ? [500, {}]
        : [200, { page: 1, pageSize: 1, total: 9, entries: [], me: me(rank) }],
  });
  const view = render(
    <AuthProvider>
      <ResultsRecap />
    </AuthProvider>,
  );
  return { fake, ...view };
}

const visited = (results: string[], rank: number | null) =>
  localStorage.setItem(KEY, JSON.stringify({ results, rank }));
const remembered = (results: string[], rank: number | null) =>
  waitFor(() => expect(readSeenResults(user.id)).toEqual({ results, rank }));
const recap = () =>
  screen.findByRole("dialog", { name: "Pendant ton absence" });
const lines = () =>
  screen.getAllByRole("listitem").map((line) => line.textContent);

beforeEach(() => {
  localStorage.clear();
  // jsdom does not implement showModal and close
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
});

afterEach(() => {
  cleanup();
  jest.restoreAllMocks();
});

describe("ResultsRecap", () => {
  it("only remembers the results on a first visit", async () => {
    setup([prediction("p1", "correct", 3), prediction("p2", "pending")], 5);
    await remembered(["p1"], 5);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("says what was missed, once", async () => {
    visited(["p1"], 5);
    const predictions = [
      prediction("p1", "correct", 3),
      prediction("p2", "correct", 5),
      prediction("p3", "correct", 3),
      prediction("p4", "wrong"),
      prediction("p5", "pending"),
    ];
    const { container, unmount } = setup(predictions, 3);
    await recap();
    expect(lines()).toEqual([
      "2 pronostics justes sur 3",
      "8 points de plus",
      "▲ 2 places gagnées : tu es 3e au classement général",
    ]);
    expect(
      screen
        .getByRole("link", { name: "Voir le classement" })
        .getAttribute("href"),
    ).toBe("/leaderboards");
    await expectNoAxeViolations(container);

    await userEvent.setup().keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();

    unmount();
    const { fake } = setup(predictions, 3);
    await waitFor(() => expect(fake.count("GET /leaderboard")).toBe(1));
    await remembered(["p1", "p2", "p3", "p4"], 3);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("invents no place or point that was not won", async () => {
    visited([], 2);
    setup([prediction("p1", "wrong")], 4);
    await recap();
    expect(lines()).toEqual([
      "0 pronostic juste sur 1",
      "Tu es 4e au classement général",
    ]);
  });

  it("does without the rank when it fails to load", async () => {
    visited([], 2);
    setup([prediction("p1", "correct", 3)], null);
    await recap();
    expect(lines()).toEqual(["1 pronostic juste sur 1", "3 points de plus"]);
    // The last known one is kept for the next time
    await remembered(["p1"], 2);
  });

  it("leaves out what another page already showed", async () => {
    visited([], 5);
    const predictions = [prediction("p1", "correct", 3)];
    addSeenResults(user.id, predictions);
    setup(predictions, 4);
    await remembered(["p1"], 4);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("waits for the next visit when another window is open", async () => {
    visited([], 5);
    const other = document.body.appendChild(document.createElement("dialog"));
    other.open = true;
    try {
      const { fake } = setup([prediction("p1", "correct", 3)], 4);
      await waitFor(() => expect(fake.count("GET /leaderboard")).toBe(1));
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(screen.queryByText("Pendant ton absence")).toBeNull();
      expect(readSeenResults(user.id)?.results).toEqual([]);
    } finally {
      other.remove();
    }
  });

  it("asks nothing for a visitor", async () => {
    const fake = fakeApi({
      "GET /auth/me": [401, signedOut],
      "POST /auth/refresh": [401, signedOut],
    });
    render(
      <AuthProvider>
        <ResultsRecap />
      </AuthProvider>,
    );
    await waitFor(() => expect(fake.count("POST /auth/refresh")).toBe(1));
    expect(fake.count("GET /me/predictions")).toBe(0);
  });

  it("stays quiet when the browser refuses storage", async () => {
    jest.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });
    jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });
    const { fake } = setup([prediction("p1", "correct", 3)], 4);
    await waitFor(() => expect(fake.count("GET /leaderboard")).toBe(1));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
