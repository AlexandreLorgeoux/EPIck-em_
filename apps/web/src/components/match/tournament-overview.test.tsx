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
import { act, cleanup, render, screen, within } from "@testing-library/react";
import { ANNOUNCE_EVERY_MS } from "@/lib/live/use-announcer";
import { SETTLE_MS } from "@/lib/live/use-tournament-stream";
import { expectNoAxeViolations } from "@/test/axe";
import { fakeApi } from "@/test/fake-api";
import { FakeEventSource } from "@/test/fake-event-source";
import { bracketOf, match } from "@/test/matches";
import { TournamentOverview } from "./tournament-overview";

const tournament = { id: "t1", slug: "coupe", timezone: "Europe/Paris" };

beforeEach(() => FakeEventSource.install());
afterEach(() => {
  cleanup();
  jest.useRealTimers();
});

const section = (name: string) =>
  within(screen.getByRole("heading", { name, level: 2 }).closest("section")!);

describe("TournamentOverview", () => {
  it("shows live matches first, then the next ones and the last results", () => {
    fakeApi({});
    render(
      <TournamentOverview
        tournament={tournament}
        bracket={bracketOf(
          match(1, "played"),
          match(2, "started"),
          match(3, null),
        )}
      />,
    );
    expect(section("En direct").getByText(/Match 2/)).toBeTruthy();
    expect(section("À venir").getByText(/Match 3/)).toBeTruthy();
    expect(section("Derniers résultats").getByText(/Match 1/)).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: "Voir l'arbre complet" })
        .getAttribute("href"),
    ).toBe("/tournaments/coupe/bracket");
  });

  it("says so when nothing is live", () => {
    fakeApi({});
    render(
      <TournamentOverview
        tournament={tournament}
        bracket={bracketOf(match(1, null))}
      />,
    );
    expect(
      section("En direct").getByText("Aucun match en direct pour l'instant."),
    ).toBeTruthy();
  });

  it("updates the cards in place on a live event and says what changed", async () => {
    jest.useFakeTimers();
    const before = bracketOf(match(1, "started"));
    const after = bracketOf(match(1, "played"));
    const api = fakeApi({ "GET /tournaments/t1/bracket": [200, before] });
    render(<TournamentOverview tournament={tournament} bracket={before} />);

    // First connection: read again, nothing to say yet
    await act(async () => {
      FakeEventSource.last.sync("1");
      await jest.advanceTimersByTimeAsync(SETTLE_MS);
    });
    api.set("GET /tournaments/t1/bracket", [200, after]);
    await act(async () => {
      FakeEventSource.last.change("2");
      await jest.advanceTimersByTimeAsync(SETTLE_MS + ANNOUNCE_EVERY_MS);
    });

    expect(section("Derniers résultats").getByText("Terminé")).toBeTruthy();
    expect(
      section("En direct").getByText("Aucun match en direct pour l'instant."),
    ).toBeTruthy();
    expect(
      screen.getByRole("status", { name: "Mises à jour" }).textContent,
    ).toContain("Alpha");
  });

  it("passes the axe checks", async () => {
    fakeApi({});
    const { container } = render(
      <TournamentOverview
        tournament={tournament}
        bracket={bracketOf(
          match(1, "played"),
          match(2, "started"),
          match(3, null),
        )}
      />,
    );
    await expectNoAxeViolations(container);
  });
});
