/**
 * @jest-environment jsdom
 */
import { mockRouter } from "@/test/mock-navigation";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from "@jest/globals";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Leaderboard, Tournament } from "@/lib/api/models";
import { ANNOUNCE_EVERY_MS } from "@/lib/live/use-announcer";
import { SETTLE_MS } from "@/lib/live/use-tournament-stream";
import { expectNoAxeViolations } from "@/test/axe";
import { roundRobin } from "@/test/bracket";
import { fakeApi } from "@/test/fake-api";
import { FakeEventSource } from "@/test/fake-event-source";
import { matchesOf } from "@/lib/matches";
import { bracketOf, match } from "@/test/matches";
import { LIST_REFRESH_MS, LiveDashboard } from "./live-dashboard";

const tournament: Tournament = {
  id: "t1",
  slug: "coupe",
  name: "Coupe d'Hiver",
  game: { id: "g1", name: "Rocket League" },
  description: null,
  rulesText: null,
  venueMode: "online",
  venue: null,
  participantKind: "team",
  teamMinStarters: 1,
  teamMaxStarters: 1,
  teamMaxSubstitutes: 0,
  startsAt: null,
  endsAt: null,
  timezone: "Europe/Paris",
  status: "running",
  owner: { id: "u0", displayName: "admin" },
  origin: "internal",
  readOnly: false,
  source: null,
};

const ranking: Leaderboard = {
  version: "1",
  page: 1,
  pageSize: 5,
  total: 2,
  me: null,
  entries: [
    {
      rank: 1,
      user: { id: "u1", displayName: "Nova" },
      points: 12,
      correctPicks: 4,
      predictions: 5,
    },
    {
      rank: 2,
      user: { id: "u2", displayName: "Pixel" },
      points: 7,
      correctPicks: 2,
      predictions: 5,
    },
  ],
};

const live = bracketOf(match(1, "played"), match(2, "started"));

const setFullScreenSupport = (enabled: boolean) =>
  Object.defineProperty(document, "fullscreenEnabled", {
    configurable: true,
    value: enabled,
  });

beforeEach(() => {
  FakeEventSource.install();
  mockRouter.refresh.mockClear();
  setFullScreenSupport(false);
});
afterEach(() => {
  cleanup();
  jest.useRealTimers();
});

const card = () =>
  within(screen.getByRole("region", { name: "Coupe d'Hiver" }));

describe("LiveDashboard", () => {
  it("shows the live matches, the last results and the rankings of each tournament", async () => {
    const api = fakeApi({
      "GET /tournaments/t1/leaderboard": [200, ranking],
    });
    render(
      <LiveDashboard
        entries={[
          { tournament, bracket: { ...live, groups: roundRobin().groups } },
        ]}
        upcoming={[]}
      />,
    );

    const live2 = card()
      .getByRole("heading", { name: "En direct", level: 3 })
      .closest("div")!;
    expect(within(live2 as HTMLElement).getByText(/Match 2/)).toBeTruthy();
    const results = card()
      .getByRole("heading", { name: "Derniers résultats" })
      .closest("div")!;
    expect(within(results as HTMLElement).getByText(/Match 1/)).toBeTruthy();
    expect(card().getByRole("table", { name: "Classement" })).toBeTruthy();
    expect(await card().findByText("Nova")).toBeTruthy();
    expect(card().getByText("12 points")).toBeTruthy();
    // The top of the ranking only
    expect(api.calls[0].search).toBe("page=1&pageSize=5");
    // Nothing for admins on a projected page
    expect(screen.queryByText(/Gérer/)).toBeNull();
  });

  it("says when a tournament has no match in play", async () => {
    fakeApi({ "GET /tournaments/t1/leaderboard": [200, ranking] });
    render(
      <LiveDashboard
        entries={[{ tournament, bracket: bracketOf(match(1, null)) }]}
        upcoming={[]}
      />,
    );
    expect(
      card().getByText(/Aucun match en cours dans ce tournoi/),
    ).toBeTruthy();
    expect(card().getByText("Aucun résultat pour l'instant.")).toBeTruthy();
    await card().findByText("Nova");
  });

  it("shows a clear empty state and the next matches when nothing runs", async () => {
    fakeApi({});
    const { container } = render(
      <LiveDashboard
        entries={[]}
        upcoming={matchesOf(
          bracketOf(match(3, null, "2026-12-20T18:00:00Z")),
        ).map((item) => ({
          ...item,
          tournament: { ...tournament, status: "published" },
        }))}
      />,
    );
    expect(
      screen.getByRole("heading", { name: "Aucun tournoi en cours" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("heading", { name: "Alpha contre Bravo" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Voir tous les tournois" }),
    ).toBeTruthy();
    await expectNoAxeViolations(container);
  });

  it("updates in place on a live event and names the tournament", async () => {
    jest.useFakeTimers();
    const after = bracketOf(match(1, "played"), match(2, "played"));
    const api = fakeApi({
      "GET /tournaments/t1/bracket": [200, live],
      "GET /tournaments/t1/leaderboard": [200, ranking],
    });
    render(
      <LiveDashboard entries={[{ tournament, bracket: live }]} upcoming={[]} />,
    );

    await act(async () => {
      FakeEventSource.last.sync("1");
      await jest.advanceTimersByTimeAsync(SETTLE_MS * 2);
    });
    api.set("GET /tournaments/t1/bracket", [200, after]);
    await act(async () => {
      FakeEventSource.last.change("2");
      await jest.advanceTimersByTimeAsync(SETTLE_MS * 2 + ANNOUNCE_EVERY_MS);
    });

    expect(
      card().getByText(/Aucun match en cours dans ce tournoi/),
    ).toBeTruthy();
    expect(
      screen.getByRole("status", { name: "Mises à jour" }).textContent,
    ).toMatch(/^Coupe d'Hiver : /);
  });

  it("reads the list of tournaments again every minute", async () => {
    jest.useFakeTimers();
    fakeApi({});
    render(<LiveDashboard entries={[]} upcoming={[]} />);
    await act(async () => {
      await jest.advanceTimersByTimeAsync(LIST_REFRESH_MS);
    });
    expect(mockRouter.refresh).toHaveBeenCalledTimes(1);
  });

  it("goes full screen where the browser allows it", async () => {
    setFullScreenSupport(true);
    fakeApi({ "GET /tournaments/t1/leaderboard": [200, ranking] });
    const request = jest.fn(async () => {});
    HTMLElement.prototype.requestFullscreen = request;
    const ui = userEvent.setup();
    const { container } = render(
      <LiveDashboard entries={[{ tournament, bracket: live }]} upcoming={[]} />,
    );

    const button = screen.getByRole("button", { name: "Plein écran" });
    expect(button.getAttribute("aria-pressed")).toBe("false");
    await ui.click(button);
    expect(request).toHaveBeenCalledTimes(1);
    await card().findByText("Nova");
    await expectNoAxeViolations(container);
  });

  it("offers no full screen button where the browser cannot", () => {
    fakeApi({});
    render(<LiveDashboard entries={[]} upcoming={[]} />);
    expect(screen.queryByRole("button", { name: "Plein écran" })).toBeNull();
  });
});
