/**
 * @jest-environment jsdom
 */
import "@/test/mock-navigation";
import {
  afterEach,
  beforeAll,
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
import type { Bracket, BracketMatch, Prediction } from "@/lib/api/models";
import { AuthProvider } from "@/lib/auth/auth-provider";
import { expectNoAxeViolations } from "@/test/axe";
import { ffa, onlyStage } from "@/test/bracket";
import { FakeEventSource } from "@/test/fake-event-source";
import { fakeMotion } from "@/test/motion";
import { fakeApi, signedOut, user } from "@/test/fake-api";
import { toastMessages, withToasts } from "@/test/toasts";
import { PredictionBoard } from "./prediction-board";

const alpha = { id: "a", name: "Alpha", tag: null };
const bravo = { id: "b", name: "Bravo", tag: null };
const organizer = { id: "u0", displayName: "Organisateur" };

const match = (
  n: number,
  predictionLock: BracketMatch["predictionLock"],
): BracketMatch => ({
  id: `m${n}`,
  label: `Match ${n}`,
  position: n,
  state: predictionLock === "played" ? "decided" : "pending",
  hasResult: predictionLock === "played",
  scheduledAt: null,
  predictionLock,
  bestOf: 1,
  group: null,
  winnerTo: null,
  loserTo: null,
  slots: [alpha, bravo].map((team, i) => ({
    position: i + 1,
    state: predictionLock === "teams-unknown" ? "open" : "assigned",
    seed: i + 1,
    team: predictionLock === "teams-unknown" ? null : team,
    score: predictionLock === "played" ? 2 - i : null,
    winner: predictionLock === "played" && i === 0,
    from: null,
  })),
});

const bracketOf = (...matches: BracketMatch[]): Bracket => ({
  stage: {
    id: "s1",
    position: 1,
    name: "Bracket",
    format: "single_elim",
    seeding: "auto",
    points: null,
    swissRounds: null,
    ffa: null,
  },
  groups: [],
  stages: onlyStage({ name: "Bracket", format: "single_elim" }),
  rounds: [{ bracket: "winners", round: 1, matches }],
});

const prediction = (n: number, over: Partial<Prediction> = {}): Prediction => ({
  id: `p${n}`,
  tournament: { id: "t1", slug: "coupe", name: "Coupe" },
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

const bracket = bracketOf(
  match(1, null),
  match(2, "started"),
  match(3, "played"),
  match(4, "played"),
  match(5, "teams-unknown"),
);

const signedIn = (
  predictions: Prediction[],
  more: Parameters<typeof fakeApi>[0] = {},
) =>
  fakeApi({
    "GET /auth/me": [200, user],
    "GET /tournaments/t1/bracket": [200, bracket],
    "GET /me/predictions": [200, predictions],
    ...more,
  });

function renderBoard() {
  const { container } = render(
    withToasts(
      <AuthProvider>
        <PredictionBoard
          tournament={{
            id: "t1",
            slug: "coupe",
            timezone: "Europe/Paris",
            owner: organizer,
          }}
          bracket={bracket}
        />
      </AuthProvider>,
    ),
  );
  return { container, ui: userEvent.setup() };
}

const predictButton = (n: number) =>
  screen.findByRole("button", { name: `Pronostiquer, Match ${n}` });
const card = (n: number) =>
  within(
    screen
      .getByRole("heading", { name: `Match ${n}` })
      .closest("li") as HTMLElement,
  );

// jsdom does not implement showModal and close
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
});

beforeEach(() => FakeEventSource.install());

afterEach(cleanup);

describe("PredictionBoard", () => {
  it("offers visitors to sign in, and comes back to the tournament", async () => {
    fakeApi({
      "GET /auth/me": [401, signedOut],
      "POST /auth/refresh": [401, signedOut],
    });
    renderBoard();
    const link = await screen.findByRole("link", { name: "Connecte-toi" });
    expect(link.getAttribute("href")).toBe(
      "/login?next=%2Ftournaments%2Fcoupe%2Fbracket",
    );
    expect(screen.queryByRole("button", { name: /Pronostiquer/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Mes pronostics" })).toBeNull();
  });

  it("hides prediction actions and explains why for an admin running the tournament", async () => {
    signedIn([]);
    const { container } = render(
      withToasts(
        <AuthProvider>
          <PredictionBoard
            tournament={{
              id: "t1",
              slug: "coupe",
              timezone: "Europe/Paris",
              owner: user,
            }}
            bracket={bracket}
          />
        </AuthProvider>,
      ),
    );
    expect(
      await screen.findByText(
        "Tu organises ce tournoi : en tant qu'administrateur, tu ne peux pas y faire de pronostics.",
      ),
    ).toBeTruthy();
    // Match states stay visible, without a button to predict or edit
    expect(await screen.findByText("Ouvert")).toBeTruthy();
    expect(
      screen.queryByRole("button", {
        name: /Pronostiquer|Modifier mon pronostic/,
      }),
    ).toBeNull();
    await expectNoAxeViolations(container);
  });

  it("shows the state of each match in words", async () => {
    signedIn([
      prediction(2, { locked: true }),
      prediction(3, { locked: true, status: "correct", points: 3 }),
      prediction(4, { locked: true, status: "wrong", team: bravo }),
    ]);
    const { container, ui } = renderBoard();
    await predictButton(1);
    expect(card(1).getByText("Ouvert")).toBeTruthy();
    expect(card(2).getByText("Verrouillé")).toBeTruthy();
    expect(card(3).getByText("Juste")).toBeTruthy();
    expect(card(3).getByText(/3 points/)).toBeTruthy();
    expect(card(4).getByText("Faux")).toBeTruthy();
    expect(card(5).getByText("À venir")).toBeTruthy();
    expect(card(5).getByText(/quand les deux équipes/)).toBeTruthy();
    // Only the open match can be predicted
    expect(
      screen.getAllByRole("button", { name: /Pronostiquer|Modifier/ }),
    ).toHaveLength(1);
    await expectNoAxeViolations(container);

    await ui.click(screen.getByRole("button", { name: "Tableau" }));
    expect(
      screen.getByRole("columnheader", { name: "Mon pronostic" }),
    ).toBeTruthy();
    await predictButton(1);
    await expectNoAxeViolations(container);
  });

  it("saves a winner and an exact score with the keyboard, then edits them", async () => {
    const fake = signedIn([], {
      "POST /predictions": [201, prediction(1, { score: [3, 1] })],
      "PATCH /predictions/p1": [200, prediction(1, { team: bravo })],
    });
    const { container, ui } = renderBoard();
    (await predictButton(1)).focus();
    await ui.keyboard("{Enter}");
    expect(document.activeElement).toBe(
      screen.getByRole("radio", { name: "Alpha" }),
    );
    await expectNoAxeViolations(container);
    await ui.keyboard(" {Tab}3{Tab}1{Enter}");

    const edit = await screen.findByRole("button", {
      name: "Modifier mon pronostic, Match 1",
    });
    expect(document.activeElement).toBe(edit);
    expect(card(1).getByText("Alpha (3 – 1)")).toBeTruthy();
    expect(toastMessages("polite")).toEqual([
      "Pronostic enregistré pour Match 1.",
    ]);
    expect(fake.calls.at(-1)).toEqual({
      route: "POST /predictions",
      body: { matchId: "m1", teamId: "a", score: [3, 1] },
    });

    await ui.click(edit);
    const score = screen.getByLabelText("Score de Alpha") as HTMLInputElement;
    expect(score.value).toBe("3");
    await ui.click(screen.getByRole("radio", { name: "Bravo" }));
    await ui.clear(score);
    await ui.clear(screen.getByLabelText("Score de Bravo"));
    await ui.click(screen.getByRole("button", { name: "Enregistrer" }));
    await waitFor(() =>
      expect(card(1).getByText("Bravo", { selector: "strong" })).toBeTruthy(),
    );
    // Both scores emptied: the exact score is removed
    expect(fake.calls.at(-1)).toEqual({
      route: "PATCH /predictions/p1",
      body: { teamId: "b", score: null },
    });
  });

  it("predicts the winner of an FFA lobby, without a score", async () => {
    const lobbies = ffa();
    const [lobby] = lobbies.rounds[0].matches;
    lobbies.rounds[0].matches[0] = {
      ...lobby,
      state: "pending",
      hasResult: false,
      predictionLock: null,
      slots: lobby.slots.map((slot) => ({
        ...slot,
        placement: null,
        points: null,
        winner: false,
      })),
    };
    const fake = signedIn([], {
      "GET /tournaments/t1/bracket": [200, lobbies],
      "POST /predictions": [201, prediction(1)],
    });
    const { container } = render(
      withToasts(
        <AuthProvider>
          <PredictionBoard
            tournament={{
              id: "t1",
              slug: "coupe",
              timezone: "Europe/Paris",
              owner: organizer,
            }}
            bracket={lobbies}
          />
        </AuthProvider>,
      ),
    );
    const ui = userEvent.setup();
    await ui.click(
      await screen.findByRole("button", { name: "Pronostiquer, Lobby 1" }),
    );
    // Any of the four teams, and no exact score to give
    expect(screen.getAllByRole("radio")).toHaveLength(4);
    expect(screen.queryByRole("group", { name: /Score exact/ })).toBeNull();
    await expectNoAxeViolations(container);
    await ui.click(screen.getByRole("radio", { name: "Charlie" }));
    await ui.click(screen.getByRole("button", { name: "Enregistrer" }));
    await waitFor(() =>
      expect(fake.calls.at(-1)).toEqual({
        route: "POST /predictions",
        body: { matchId: "m1", teamId: "id-Charlie" },
      }),
    );
  });

  it("predicts and edits from the table", async () => {
    const fake = signedIn([], {
      "POST /predictions": [201, prediction(1, { score: [2, 1] })],
    });
    const { container, ui } = renderBoard();
    await predictButton(1);
    await ui.click(screen.getByRole("button", { name: "Tableau" }));
    await ui.click(await predictButton(1));
    const row = screen
      .getByRole("rowheader", { name: "Match 1" })
      .closest("tr") as HTMLElement;
    await ui.click(within(row).getByRole("radio", { name: "Alpha" }));
    await ui.type(within(row).getByLabelText("Score de Alpha"), "2");
    await ui.type(within(row).getByLabelText("Score de Bravo"), "1");
    await expectNoAxeViolations(container);
    await ui.click(within(row).getByRole("button", { name: "Enregistrer" }));

    await waitFor(() =>
      expect(within(row).getByText("Alpha (2 – 1)")).toBeTruthy(),
    );
    expect(fake.count("POST /predictions")).toBe(1);
    expect(document.activeElement).toBe(
      within(row).getByRole("button", {
        name: "Modifier mon pronostic, Match 1",
      }),
    );
    // The bracket has it too
    await ui.click(screen.getByRole("button", { name: "Arbre" }));
    expect(card(1).getByText("Alpha (2 – 1)")).toBeTruthy();
  });

  it("updates the bracket, predictions and window live, in one sentence", async () => {
    const fake = signedIn([prediction(1)]);
    const { ui } = renderBoard();
    await screen.findByRole("button", {
      name: "Modifier mon pronostic, Match 1",
    });
    act(() => FakeEventSource.last.sync("1"));
    expect(screen.getByText("En direct")).toBeTruthy();
    await waitFor(() =>
      expect(fake.count("GET /tournaments/t1/bracket")).toBe(2),
    );

    await ui.click(screen.getByRole("button", { name: "Mes pronostics" }));
    const dialog = screen.getByRole("dialog");
    expect(await within(dialog).findByText("Ouvert")).toBeTruthy();
    fake.set("GET /tournaments/t1/bracket", [
      200,
      bracketOf(match(1, "played"), ...bracket.rounds[0].matches.slice(1)),
    ]);
    fake.set("GET /me/predictions", [
      200,
      [prediction(1, { locked: true, status: "correct", points: 3 })],
    ]);
    act(() => FakeEventSource.last.change("2"));

    expect(await within(dialog).findByText("Juste")).toBeTruthy();
    expect(card(1).getByText("Juste")).toBeTruthy();
    expect(card(1).getByText(/3 points/)).toBeTruthy();
    // The three events of one result are one read and one sentence
    expect(fake.count("GET /tournaments/t1/bracket")).toBe(3);
    await waitFor(() =>
      expect(
        screen.getByRole("status", { name: "Mises à jour", hidden: true })
          .textContent,
      ).toContain("Alpha"),
    );
    // Live updates are not toasts
    expect(toastMessages("polite")).toEqual([]);
  });

  it("does not lose focus when a live update locks the match being edited", async () => {
    const fake = signedIn([]);
    const { ui } = renderBoard();
    await ui.click(await predictButton(1));
    fake.set("GET /tournaments/t1/bracket", [
      200,
      bracketOf(match(1, "started")),
    ]);
    act(() => FakeEventSource.last.sync("1"));
    await waitFor(() => expect(card(1).getByText("Verrouillé")).toBeTruthy());
    expect(document.activeElement?.textContent).toContain("Verrouillé");
  });

  it("gives visitors a live bracket too", async () => {
    fakeApi({
      "GET /auth/me": [401, signedOut],
      "POST /auth/refresh": [401, signedOut],
      "GET /tournaments/t1/bracket": [200, bracketOf(match(9, null))],
    });
    renderBoard();
    await screen.findByRole("link", { name: "Connecte-toi" });
    act(() => FakeEventSource.last.sync("1"));
    expect(
      await screen.findByRole("heading", { name: "Match 9" }),
    ).toBeTruthy();
  });

  it("cancels with Escape, without saving, and gives focus back", async () => {
    const fake = signedIn([]);
    const { ui } = renderBoard();
    await ui.click(await predictButton(1));
    await ui.keyboard("{Escape}");
    expect(document.activeElement).toBe(await predictButton(1));
    expect(fake.count("POST /predictions")).toBe(0);
  });

  it("explains a refused score next to the scores", async () => {
    const message = "score must give the picked team the higher score";
    signedIn([], {
      "POST /predictions": [
        400,
        { message: [message], errors: { score: [message] } },
      ],
    });
    const { ui } = renderBoard();
    await ui.click(await predictButton(1));
    await ui.click(screen.getByRole("radio", { name: "Bravo" }));
    await ui.click(screen.getByRole("button", { name: "Enregistrer" }));
    const error = await screen.findByText(/doit avoir le plus haut score/);
    const input = screen.getByLabelText("Score de Alpha");
    expect(input.getAttribute("aria-describedby")).toBe(error.closest("p")!.id);
    expect(document.activeElement).toBe(input);
  });

  it("shows a match locked when the server refuses the prediction", async () => {
    const fake = signedIn([], {
      "POST /predictions": [
        409,
        { code: "prediction_locked", reason: "started", message: "Locked" },
      ],
    });
    const { ui } = renderBoard();
    await ui.click(await predictButton(1));
    await ui.click(screen.getByRole("radio", { name: "Alpha" }));
    fake.set("GET /tournaments/t1/bracket", [
      200,
      bracketOf(match(1, "started")),
    ]);
    await ui.click(screen.getByRole("button", { name: "Enregistrer" }));
    await waitFor(() => expect(card(1).getByText("Verrouillé")).toBeTruthy());
    expect(toastMessages("error")).toEqual([
      "Pronostic refusé : le match a commencé, les pronostics sont verrouillés.",
    ]);
    // Not lost on a button that is gone
    await waitFor(() =>
      expect(document.activeElement?.textContent).toContain("Verrouillé"),
    );
  });

  it("says until when predictions are open", async () => {
    signedIn([], {
      "GET /tournaments/t1/bracket": [
        200,
        bracketOf({
          ...match(1, null),
          scheduledAt: "2099-12-05T13:00:00.000Z",
        }),
      ],
    });
    renderBoard();
    await waitFor(() =>
      expect(card(1).getByText(/Pronostics ouverts jusqu/).textContent).toBe(
        "Pronostics ouverts jusqu'au sam. 5 déc., 14:00 (heure de Paris)",
      ),
    );
    expect(card(1).getAllByText("sam. 5 déc., 14:00").length).toBe(2);
  });

  it("shows a match locked once it starts, without any event", async () => {
    jest.useFakeTimers({ doNotFake: ["queueMicrotask", "nextTick"] });
    try {
      const startsAt = new Date(Date.now() + 60_000).toISOString();
      const fake = signedIn([], {
        "GET /tournaments/t1/bracket": [
          200,
          bracketOf({ ...match(1, null), scheduledAt: startsAt }),
        ],
      });
      renderBoard();
      await act(async () => {
        await jest.advanceTimersByTimeAsync(100);
      });
      expect(card(1).getByText("Ouvert")).toBeTruthy();
      fake.set("GET /tournaments/t1/bracket", [
        200,
        bracketOf({ ...match(1, "started"), scheduledAt: startsAt }),
      ]);
      await act(async () => {
        await jest.advanceTimersByTimeAsync(61_000);
      });
      expect(card(1).getByText("Verrouillé")).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  });

  it("lets a cancelled prediction be made again", async () => {
    signedIn([prediction(1, { status: "cancelled", team: null })]);
    renderBoard();
    await screen.findByRole("button", {
      name: "Modifier mon pronostic, Match 1",
    });
    expect(card(1).getByText("Annulé")).toBeTruthy();
  });

  it("still shows the matches when predictions fail to load, and retries", async () => {
    const fake = signedIn([], {
      "GET /me/predictions": [500, { message: "Internal server error" }],
    });
    const { ui } = renderBoard();
    expect(screen.getByRole("heading", { name: "Match 1" })).toBeTruthy();
    expect(
      await screen.findByText(/Le serveur a rencontré un problème/),
    ).toBeTruthy();
    fake.set("GET /me/predictions", [200, []]);
    await ui.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(await predictButton(1)).toBeTruthy();
    expect(screen.queryByText(/Le serveur a rencontré/)).toBeNull();
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: "Mes pronostics" }),
    );
  });
});

describe("Prediction animations", () => {
  let motion: ReturnType<typeof fakeMotion>;
  afterEach(() => motion.restore());

  // Match 1 goes from predicted to played, 2 – 1 for Alpha, live
  async function resultComes(
    before: Partial<Prediction>,
    after: Partial<Prediction>,
  ) {
    const fake = signedIn([prediction(1, before)]);
    const view = renderBoard();
    await screen.findByRole("button", {
      name: "Modifier mon pronostic, Match 1",
    });
    expect(motion.animate).not.toHaveBeenCalled();
    fake.set("GET /tournaments/t1/bracket", [
      200,
      bracketOf(match(1, "played")),
    ]);
    fake.set("GET /me/predictions", [
      200,
      [prediction(1, { ...before, ...after, locked: true })],
    ]);
    act(() => FakeEventSource.last.change("2"));
    return { fake, ...view };
  }
  const announced = () =>
    screen.getByRole("status", { name: "Mises à jour" }).textContent;

  it("moves the dot to the picked team, then to my prediction", async () => {
    motion = fakeMotion();
    signedIn([], { "POST /predictions": [201, prediction(1)] });
    const { ui } = renderBoard();
    await ui.click(await predictButton(1));
    await ui.click(screen.getByRole("radio", { name: "Alpha" }));
    expect(motion.moved()).toHaveLength(1);
    expect(motion.moved()[0].closest("label")?.textContent).toContain("Alpha");
    await ui.click(screen.getByRole("button", { name: "Enregistrer" }));
    const edit = await screen.findByRole("button", {
      name: "Modifier mon pronostic, Match 1",
    });
    expect(motion.moved().at(-1)?.closest("p")?.textContent).toBe(
      "Mon pronostic : Alpha",
    );
    // The focus follows the page, not the movement
    expect(document.activeElement).toBe(edit);
  });

  it("stamps a right winner when its result comes, once", async () => {
    motion = fakeMotion();
    const { fake, container } = await resultComes(
      { score: [3, 1] },
      { status: "correct", points: 3 },
    );
    await waitFor(() => expect(card(1).getByText("Juste")).toBeTruthy());
    expect(motion.moved()[0].textContent).toBe("Juste");
    expect(motion.drawn(".oc-motion-ring")).toBe(1);
    expect(motion.drawn(".oc-pick-dot.oc-motion")).toBe(0);
    expect(screen.queryByText("Score exact !")).toBeNull();
    await waitFor(() =>
      expect(announced()).toContain(
        "Ton pronostic sur Match 1 est juste, 3 points.",
      ),
    );
    await expectNoAxeViolations(container);

    // Corrected twice, back to right: no second party
    const calls = motion.animate.mock.calls.length;
    for (const [version, status] of [
      ["3", "wrong"],
      ["4", "correct"],
    ] as const) {
      fake.set("GET /me/predictions", [
        200,
        [prediction(1, { score: [3, 1], status, locked: true })],
      ]);
      act(() => FakeEventSource.last.change(version));
      await waitFor(() =>
        expect(
          card(1).getByText(status === "wrong" ? "Faux" : "Juste"),
        ).toBeTruthy(),
      );
    }
    expect(motion.animate).toHaveBeenCalledTimes(calls);
  });

  it("celebrates an exact score more", async () => {
    motion = fakeMotion();
    await resultComes({ score: [2, 1] }, { status: "correct", points: 5 });
    await waitFor(() =>
      expect(card(1).getByText("Score exact !")).toBeTruthy(),
    );
    expect(motion.drawn(".oc-pick-dot.oc-motion")).toBeGreaterThan(5);
    await waitFor(() =>
      expect(announced()).toContain(
        "Ton pronostic sur Match 1 est juste, score exact, 5 points.",
      ),
    );
  });

  it("waits until the match is on screen", async () => {
    motion = fakeMotion();
    let scrollTo = () => {};
    const disconnect = jest.fn();
    window.IntersectionObserver = class {
      constructor(seen: (entries: { isIntersecting: boolean }[]) => void) {
        scrollTo = () => seen([{ isIntersecting: true }]);
        // What a browser says first, for an element out of sight
        seen([{ isIntersecting: false }]);
      }
      observe() {}
      disconnect = disconnect;
    } as unknown as typeof IntersectionObserver;
    try {
      await resultComes({ score: [2, 1] }, { status: "correct", points: 5 });
      // The result itself does not wait
      await waitFor(() =>
        expect(card(1).getByText("Score exact !")).toBeTruthy(),
      );
      expect(motion.animate).not.toHaveBeenCalled();
      scrollTo();
      expect(motion.drawn(".oc-pick-dot.oc-motion")).toBeGreaterThan(5);
      expect(disconnect).toHaveBeenCalled();
    } finally {
      delete (window as { IntersectionObserver?: unknown })
        .IntersectionObserver;
    }
  });

  it("stays quiet for a wrong prediction", async () => {
    motion = fakeMotion();
    await resultComes({ team: bravo }, { status: "wrong" });
    await waitFor(() => expect(card(1).getByText("Faux")).toBeTruthy());
    expect(motion.animate).toHaveBeenCalledTimes(1);
    expect(motion.drawn()).toBe(0);
    await waitFor(() =>
      expect(announced()).toContain("Ton pronostic sur Match 1 est faux."),
    );
  });

  it("does not play again for a result that is already there", async () => {
    motion = fakeMotion();
    signedIn([
      prediction(3, {
        score: [2, 1],
        locked: true,
        status: "correct",
        points: 5,
      }),
    ]);
    renderBoard();
    await waitFor(() =>
      expect(card(3).getByText("Score exact !")).toBeTruthy(),
    );
    expect(motion.animate).not.toHaveBeenCalled();
  });

  it("shows the same without movement with reduced motion", async () => {
    motion = fakeMotion({ reduced: true });
    await resultComes({ score: [2, 1] }, { status: "correct", points: 5 });
    await waitFor(() =>
      expect(card(1).getByText("Score exact !")).toBeTruthy(),
    );
    expect(card(1).getByText(/5 points/)).toBeTruthy();
    expect(motion.animate).not.toHaveBeenCalled();
    expect(motion.drawn()).toBe(0);
  });
});

describe("My predictions window", () => {
  const openWindow = async (ui: ReturnType<typeof userEvent.setup>) => {
    const button = await screen.findByRole("button", {
      name: "Mes pronostics",
    });
    await ui.click(button);
    return { button, dialog: screen.getByRole("dialog") };
  };

  it("lists match, pick, status and points with totals", async () => {
    signedIn([
      prediction(1, { score: [2, 0] }),
      prediction(3, { locked: true, status: "correct", points: 5 }),
      prediction(6, {
        locked: true,
        status: "correct",
        points: 4,
        tournament: { id: "t2", slug: "autre", name: "Autre coupe" },
      }),
    ]);
    const { container, ui } = renderBoard();
    const { dialog } = await openWindow(ui);
    expect((await within(dialog).findByText(/^Total :/)).textContent).toBe(
      "Total : 9 points",
    );
    const table = within(dialog).getByRole("table", { name: "Coupe" });
    const rows = within(table)
      .getAllByRole("row")
      .map((row) => [...row.children].map((cell) => cell.textContent));
    expect(rows).toEqual([
      ["Match", "Pronostic", "Statut", "Points"],
      ["Match 1Alpha contre Bravo", "Alpha (2 – 0)", "Ouvert", "0"],
      ["Match 3Alpha contre Bravo", "Alpha", "Juste", "5"],
      ["Total du tournoi", "5"],
    ]);
    await expectNoAxeViolations(container);
  });

  it("keeps Tab inside, closes on Escape and returns focus", async () => {
    signedIn([]);
    const { ui } = renderBoard();
    const { button, dialog } = await openWindow(ui);
    await within(dialog).findByText(/pas encore de pronostic/);
    expect(document.activeElement).toBe(
      within(dialog).getByRole("heading", { name: "Mes pronostics" }),
    );
    for (let i = 0; i < 4; i++) {
      await ui.tab();
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
    for (let i = 0; i < 4; i++) {
      await ui.tab({ shift: true });
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
    await ui.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  it("says when it loads, and lets the user retry after an error", async () => {
    const fake = signedIn([]);
    const { ui } = renderBoard();
    await predictButton(1);
    fake.set("GET /me/predictions", [500, {}]);
    const { dialog } = await openWindow(ui);
    expect(within(dialog).getByRole("alert")).toBeTruthy();
    fake.set("GET /me/predictions", [200, [prediction(1)]]);
    await ui.click(within(dialog).getByRole("button", { name: "Réessayer" }));
    expect(await within(dialog).findByRole("table")).toBeTruthy();
    // The button that had focus is gone: focus stays in the window
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  it("shows a loading message first", async () => {
    signedIn([]);
    const { ui } = renderBoard();
    const button = await screen.findByRole("button", {
      name: "Mes pronostics",
    });
    const real = global.fetch;
    global.fetch = (() => new Promise(() => {})) as unknown as typeof fetch;
    await ui.click(button);
    expect(
      within(screen.getByRole("dialog")).getByText(
        "Chargement de tes pronostics…",
      ),
    ).toBeTruthy();
    global.fetch = real;
  });
});
