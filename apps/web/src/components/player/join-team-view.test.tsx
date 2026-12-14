/**
 * @jest-environment jsdom
 */
import { mockRouter } from "@/test/mock-navigation";
import { afterEach, beforeEach, describe, expect, it } from "@jest/globals";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expectNoAxeViolations } from "@/test/axe";
import { fakeApi } from "@/test/fake-api";
import { toastMessages, withToasts } from "@/test/toasts";
import { JoinTeamView } from "./join-team-view";

const preview = {
  team: { id: "t1", name: "Comets", tag: "CMT" },
  captain: "Skipper",
  members: 3,
  expiresAt: "2026-12-17T10:00:00.000Z",
};

function setup(reply: [number, unknown] = [200, preview]) {
  const fake = fakeApi({ "GET /team-invites/tok-abc": reply });
  const view = render(withToasts(<JoinTeamView token="tok-abc" />));
  return { fake, ui: userEvent.setup(), ...view };
}

afterEach(cleanup);
beforeEach(() => {
  mockRouter.push.mockClear();
});

describe("JoinTeamView", () => {
  it("shows the team and waits for a confirmation: opening the link joins nobody", async () => {
    const { fake, container } = setup();
    expect(
      await screen.findByRole("heading", { name: "Comets [CMT]" }),
    ).toBeTruthy();
    expect(screen.getByText(/Capitaine : Skipper · 3 membres/)).toBeTruthy();
    expect(screen.getByText(/valable jusqu'au 17 décembre 2026/)).toBeTruthy();
    expect(fake.count("POST /team-invites/tok-abc/accept")).toBe(0);
    await act(() => expectNoAxeViolations(container));
  });

  it("joins after the confirmation and opens the team", async () => {
    const { fake, ui } = setup();
    fake.set("POST /team-invites/tok-abc/accept", [
      200,
      { team: preview.team },
    ]);
    await ui.click(
      await screen.findByRole("button", { name: "Rejoindre l'équipe" }),
    );
    await waitFor(() =>
      expect(mockRouter.push).toHaveBeenCalledWith("/me/teams/t1"),
    );
    expect(toastMessages("polite")).toContain("Tu as rejoint Comets.");
  });

  it("explains an expired or revoked link in French", async () => {
    setup([
      410,
      {
        message:
          "This invitation link has expired or was revoked: ask the captain for a new one",
      },
    ]);
    expect(await screen.findByText(/a expiré ou a été révoqué/)).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Rejoindre l'équipe" }),
    ).toBeNull();
    expect(
      screen.getByRole("link", { name: "Aller à mon espace joueur" }),
    ).toBeTruthy();
  });

  it("explains a refusal when the player is already in a team", async () => {
    const { fake, ui } = setup();
    fake.set("POST /team-invites/tok-abc/accept", [
      409,
      { message: "You already belong to Meteors: leave it first" },
    ]);
    await ui.click(
      await screen.findByRole("button", { name: "Rejoindre l'équipe" }),
    );
    await waitFor(() =>
      expect(toastMessages("error")[0]).toMatch(
        /Tu fais déjà partie de Meteors/,
      ),
    );
    expect(mockRouter.push).not.toHaveBeenCalled();
    // The button is back, so the player can try again later
    expect(
      (
        screen.getByRole("button", {
          name: "Rejoindre l'équipe",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false);
  });
});
