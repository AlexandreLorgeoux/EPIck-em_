/**
 * @jest-environment jsdom
 */
import { describe, expect, it, jest } from "@jest/globals";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type {
  Bracket,
  BracketMatch,
  BracketSlot,
  Tournament,
} from "@/lib/api/models";
import { expectNoAxeViolations } from "@/test/axe";
import { onlyStage } from "@/test/bracket";
import { fakeApi } from "@/test/fake-api";
import { toastMessages, withToasts } from "@/test/toasts";
import { ScheduleBoard } from "./schedule-board";

const tournament = {
  id: "t1",
  slug: "winter-cup",
  name: "Winter Cup",
  timezone: "Europe/Paris",
  status: "running",
} as Tournament;

const slot = (position: number, name: string | null, bye = false) =>
  ({
    position,
    state: bye ? "bye" : name ? "assigned" : "open",
    seed: null,
    team: name ? { id: name, name, tag: null } : null,
    score: null,
    winner: false,
    from: null,
  }) as BracketSlot;

const match = (n: number, extra: Partial<BracketMatch> = {}): BracketMatch => ({
  id: `m${n}`,
  label: `Match ${n}`,
  position: n,
  state: "pending",
  hasResult: false,
  scheduledAt: null,
  predictionLock: null,
  bestOf: 1,
  group: null,
  winnerTo: null,
  loserTo: null,
  slots: [slot(1, "Alpha"), slot(2, "Bravo")],
  ...extra,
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

const start = bracketOf(
  match(1),
  match(2, { scheduledAt: "2099-12-05T13:00:00.000Z" }),
  match(3, { slots: [slot(1, "Charlie"), slot(2, null, true)] }),
  match(4, { hasResult: true, state: "decided", predictionLock: "played" }),
  match(5, {
    scheduledAt: "2026-01-01T10:00:00.000Z",
    predictionLock: "started",
  }),
);

function setup(bracket = start) {
  const fake = fakeApi({
    "GET /tournaments/t1": [200, tournament],
    "GET /tournaments/t1/bracket": [200, bracket],
  });
  const refresh = jest.fn<(slug: string) => Promise<void>>(async () => {});
  const view = render(
    withToasts(<ScheduleBoard tournamentId="t1" onChanged={refresh} />),
  );
  return { fake, refresh, ui: userEvent.setup(), ...view };
}

const card = (label: string) =>
  within(screen.getByText(label, { selector: "strong" }).closest("li")!);

describe("ScheduleBoard", () => {
  it("shows each start time, or why it cannot be set", async () => {
    const { container } = setup();
    await screen.findByText(/Heures du tournoi/);
    expect(screen.getByText("Paris")).toBeTruthy();
    expect(card("Match 1").getByText("Horaire à définir")).toBeTruthy();
    expect(card("Match 2").getByText("sam. 5 déc., 14:00")).toBeTruthy();
    expect(
      (card("Match 2").getByLabelText("Début de Match 2") as HTMLInputElement)
        .value,
    ).toBe("2099-12-05T14:00");
    expect(card("Match 3").getByText(/sans adversaire/)).toBeTruthy();
    expect(card("Match 4").getByText(/Match joué/)).toBeTruthy();
    expect(card("Match 5").getByText(/Match commencé/)).toBeTruthy();
    for (const label of ["Match 3", "Match 4", "Match 5"])
      expect(card(label).queryByRole("textbox")).toBeNull();
    await expectNoAxeViolations(container);
  });

  it("saves a time typed in the tournament's zone, and refreshes the public page", async () => {
    const { fake, refresh, ui } = setup();
    const input = await screen.findByLabelText("Début de Match 1");
    await ui.type(input, "2099-12-06T20:30");
    fake.set("PUT /matches/m1/schedule", [
      200,
      bracketOf(match(1, { scheduledAt: "2099-12-06T19:30:00.000Z" })),
    ]);
    await ui.click(
      card("Match 1").getByRole("button", { name: "Enregistrer" }),
    );

    await waitFor(() =>
      expect(toastMessages("polite")).toEqual([
        "Match 1 commence le dim. 6 déc., 20:30.",
      ]),
    );
    expect(fake.calls.at(-1)?.body).toEqual({
      scheduledAt: "2099-12-06T19:30:00.000Z",
    });
    expect(card("Match 1").getByText("dim. 6 déc., 20:30")).toBeTruthy();
    expect(refresh).toHaveBeenCalledWith("winter-cup");
  });

  it("clears a time", async () => {
    const { fake, ui } = setup();
    fake.set("PUT /matches/m2/schedule", [200, bracketOf(match(2))]);
    await ui.click(
      await screen.findByRole("button", {
        name: "Retirer l'horaire de Match 2",
      }),
    );
    await waitFor(() =>
      expect(toastMessages("polite")).toEqual(["Horaire de Match 2 retiré."]),
    );
    expect(fake.calls.at(-1)?.body).toEqual({ scheduledAt: null });
    expect(card("Match 2").getByText("Horaire à définir")).toBeTruthy();
  });

  it("explains a time in the past next to the field", async () => {
    const { fake, ui } = setup();
    const input = await screen.findByLabelText("Début de Match 1");
    await ui.type(input, "2020-01-01T10:00");
    const message =
      "scheduledAt must be in the future: predictions lock at that time";
    fake.set("PUT /matches/m1/schedule", [
      400,
      { message: [message], errors: { scheduledAt: [message] } },
    ]);
    await ui.click(
      card("Match 1").getByRole("button", { name: "Enregistrer" }),
    );
    await waitFor(() =>
      expect(input.getAttribute("aria-invalid")).toBe("true"),
    );
    const ids = input.getAttribute("aria-describedby")!.split(" ");
    expect(document.getElementById(ids.at(-1)!)?.textContent).toContain(
      "«Début» doit être à venir",
    );
    expect(document.activeElement).toBe(input);
  });

  it("says when the match started meanwhile", async () => {
    const { fake, ui } = setup();
    fake.set("PUT /matches/m2/schedule", [
      409,
      { message: "Match 2 has started: its start time can no longer change" },
    ]);
    await ui.click(
      await screen.findByRole("button", {
        name: "Retirer l'horaire de Match 2",
      }),
    );
    await waitFor(() =>
      expect(toastMessages("error")).toEqual([
        "Match 2 a commencé : son horaire ne peut plus changer, les pronostics sont fermés.",
      ]),
    );
  });

  it("shows nothing for a draft, which has no bracket yet", async () => {
    fakeApi({
      "GET /tournaments/t1": [200, { ...tournament, status: "draft" }],
      "GET /tournaments/t1/bracket": [
        404,
        { message: "This tournament has no bracket yet" },
      ],
    });
    render(withToasts(<ScheduleBoard tournamentId="t1" />));
    await waitFor(() =>
      expect(screen.queryByText("Chargement des horaires…")).toBeNull(),
    );
    expect(
      screen.queryByRole("heading", { name: "Horaires des matchs" }),
    ).toBeNull();
  });
});
