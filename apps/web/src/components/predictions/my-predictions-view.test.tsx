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
import {
  act,
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { MyAnswer, Prediction, Question } from "@/lib/api/models";
import { SETTLE_MS } from "@/lib/live/use-tournament-stream";
import { expectNoAxeViolations } from "@/test/axe";
import { fakeApi } from "@/test/fake-api";
import { FakeEventSource } from "@/test/fake-event-source";
import { MyPredictionsView } from "./my-predictions-view";

const alpha = { id: "a", name: "Alpha", tag: null };
const bravo = { id: "b", name: "Bravo", tag: null };
const winter = { id: "t1", slug: "hiver", name: "Coupe d'hiver" };
const spring = { id: "t2", slug: "printemps", name: "Coupe de printemps" };

const prediction = (
  n: number,
  tournament: Prediction["tournament"],
  over: Partial<Prediction> = {},
): Prediction => ({
  id: `p${n}`,
  tournament,
  match: {
    id: `m${n}`,
    label: `Match ${n}`,
    round: 1,
    scheduledAt: null,
    teams: [alpha, bravo],
  },
  team: alpha,
  score: null,
  status: "pending",
  points: 0,
  locked: false,
  ...over,
});

const mine = [
  prediction(1, winter, { status: "correct", points: 3, locked: true }),
  prediction(2, winter, { status: "wrong", locked: true, team: bravo }),
  prediction(3, spring),
];

const board = (rank: number) => ({
  version: "1",
  page: 1,
  pageSize: 1,
  total: 10,
  entries: [],
  me: {
    rank,
    user: { id: "u1", displayName: "Zywoo" },
    points: 3,
    correctPicks: 1,
    predictions: 2,
  },
});

const winnerAnswer = (
  tournament: MyAnswer["tournament"],
  lock: Question["lock"],
  cancelledReason: string | null = null,
): MyAnswer => ({
  tournament,
  question: {
    id: `q-${tournament.id}`,
    template: "tournament_winner",
    prompt: "Qui va remporter le tournoi ?",
    points: 5,
    picks: 1,
    options: [
      { id: "o1", label: "Alpha" },
      { id: "o2", label: "Bravo" },
    ],
    locksAt: null,
    lock,
    answered: true,
    cancelledReason,
  },
  optionIds: ["o2"],
  submittedAt: "2026-12-30T10:00:00.000Z",
});

function api(predictions = mine, answers: MyAnswer[] = []) {
  return fakeApi({
    "GET /me/answers": [200, answers],
    "GET /me/predictions": [200, predictions],
    "GET /tournaments/t1/leaderboard": [200, board(2)],
    "GET /tournaments/t2/leaderboard": [200, board(1)],
  });
}

async function renderView(props: Parameters<typeof MyPredictionsView>[0] = {}) {
  const view = render(<MyPredictionsView {...props} />);
  // The predictions, then the ranks
  await waitFor(() =>
    expect(screen.queryByText("Chargement de tes pronostics…")).toBeNull(),
  );
  return view;
}

const section = (name: RegExp) =>
  within(screen.getByRole("heading", { name }).closest("section")!);

beforeEach(() => FakeEventSource.install());
afterEach(() => {
  cleanup();
  jest.useRealTimers();
});

describe("MyPredictionsView", () => {
  it("groups predictions by tournament, newest first, with points and rank", async () => {
    api();
    await renderView();
    expect(
      screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent),
    ).toEqual(["Coupe de printemps", "Coupe d'hiver"]);
    expect(screen.getByText("Total : 3 points")).toBeTruthy();
    const winterSection = section(/Coupe d'hiver/);
    expect(winterSection.getByText("3 points")).toBeTruthy();
    const rank = winterSection.getByRole("link", { name: /au classement/ });
    expect(rank.textContent).toBe("2e au classement");
    expect(rank.getAttribute("href")).toBe("/tournaments/hiver/leaderboard");
    expect(winterSection.getByText("Juste")).toBeTruthy();
    expect(winterSection.getByText("Faux")).toBeTruthy();
  });

  it("links an open prediction to where it can still change", async () => {
    api();
    await renderView();
    expect(
      screen
        .getByRole("link", { name: "Modifier mon pronostic sur Match 3" })
        .getAttribute("href"),
    ).toBe("/tournaments/printemps/bracket");
    // Locked ones cannot change
    expect(screen.getAllByRole("link", { name: /Modifier/ })).toHaveLength(1);
  });

  it("filters by status", async () => {
    api();
    await renderView();
    await userEvent.setup().click(screen.getByLabelText("Justes (1)"));
    expect(screen.getAllByRole("row")).toHaveLength(2);
    expect(screen.queryByRole("heading", { name: /printemps/ })).toBeNull();
  });

  it("shows only one tournament in its tab", async () => {
    const fake = api([mine[2]]);
    await renderView({ tournament: { id: "t2", slug: "printemps" } });
    expect(fake.calls[0].route).toBe("GET /me/predictions");
    expect(screen.queryByText(/Total :/)).toBeNull();
    expect(
      screen.getByRole("heading", { name: "Pronostics, Coupe de printemps" }),
    ).toBeTruthy();
  });

  it("lists Pick'em answers, with a way to change an open one", async () => {
    api(
      [mine[0]],
      [
        winnerAnswer(winter, { reason: null, at: null }),
        winnerAnswer(
          spring,
          { reason: "cancelled", at: null },
          "Question en double",
        ),
      ],
    );
    const { container } = await renderView();
    const open = section(/Coupe d'hiver/);
    expect(open.getByText("Bravo")).toBeTruthy();
    expect(
      open
        .getByRole("link", {
          name: "Modifier ma réponse : Qui va remporter le tournoi ?",
        })
        .getAttribute("href"),
    ).toBe("/tournaments/hiver/questions");
    const cancelled = section(/Coupe de printemps/);
    expect(cancelled.getByText("Annulée")).toBeTruthy();
    expect(cancelled.getByText("Question en double")).toBeTruthy();
    await act(() => expectNoAxeViolations(container));

    // The filters count them too
    await userEvent.setup().click(screen.getByLabelText("Annulés (1)"));
    expect(screen.queryByRole("heading", { name: /hiver/ })).toBeNull();
    expect(screen.getByLabelText("En attente (1)")).toBeTruthy();
  });

  it("says what to do when there is no prediction yet", async () => {
    api([]);
    await renderView();
    expect(screen.getByText(/pas encore de pronostic/)).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: "Voir les tournois" })
        .getAttribute("href"),
    ).toBe("/tournaments");
  });

  it("updates pending predictions when a result comes", async () => {
    jest.useFakeTimers();
    const fake = api();
    await renderView();
    fake.set("GET /me/predictions", [
      200,
      [
        mine[0],
        mine[1],
        { ...mine[2], status: "correct", points: 3, locked: true },
      ],
    ]);
    await act(async () => {
      FakeEventSource.last.sync("1");
      await jest.advanceTimersByTimeAsync(SETTLE_MS);
    });
    await act(async () => {
      FakeEventSource.last.change("2");
      await jest.advanceTimersByTimeAsync(SETTLE_MS);
    });
    // Read again: the predictions, then the ranks
    expect(await screen.findByText("Total : 6 points")).toBeTruthy();
  });

  it("explains a failed read and retries", async () => {
    const fake = fakeApi({
      "GET /me/predictions": [503, { message: "Down" }],
      "GET /me/answers": [200, []],
    });
    await renderView();
    expect(screen.getByRole("alert")).toBeTruthy();
    fake.set("GET /me/predictions", [200, []]);
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "Réessayer" }));
    expect(await screen.findByText(/pas encore de pronostic/)).toBeTruthy();
  });

  it("passes the axe checks", async () => {
    api();
    const { container } = await renderView();
    // The links settle while axe runs: inside act
    await act(() => expectNoAxeViolations(container));
  });
});
