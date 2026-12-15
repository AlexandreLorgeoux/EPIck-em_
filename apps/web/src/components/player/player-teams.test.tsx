/**
 * @jest-environment jsdom
 */
import { mockRouter } from "@/test/mock-navigation";
import { afterEach, beforeEach, describe, expect, it } from "@jest/globals";
import {
  act,
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { PlayerSpace } from "@/lib/api/models";
import { AuthProvider } from "@/lib/auth/auth-provider";
import { expectNoAxeViolations } from "@/test/axe";
import { fakeApi, user } from "@/test/fake-api";
import { toastMessages, withToasts } from "@/test/toasts";
import { PlayerSpaceView } from "./player-space-view";

const loner: PlayerSpace = {
  player: { id: "p1", handle: "Nova" },
  teams: [],
  invitations: [],
  requests: [
    {
      id: "q1",
      status: "pending",
      team: { id: "t9", name: "Meteors" },
      createdAt: "2026-12-10T10:00:00.000Z",
      decidedAt: null,
    },
    {
      id: "q2",
      status: "refused",
      team: { id: "t8", name: "Asteroids" },
      createdAt: "2026-12-01T10:00:00.000Z",
      decidedAt: "2026-12-02T10:00:00.000Z",
    },
    {
      id: "q3",
      status: "accepted",
      team: { id: "t7", name: "Planets" },
      createdAt: "2026-11-01T10:00:00.000Z",
      decidedAt: "2026-11-02T10:00:00.000Z",
    },
  ],
  registrations: [],
};

function setup(space: PlayerSpace = loner) {
  const fake = fakeApi({
    "GET /auth/me": [200, user],
    "GET /me/player": [200, space],
  });
  const view = render(
    withToasts(
      <AuthProvider>
        <PlayerSpaceView />
      </AuthProvider>,
    ),
  );
  return { fake, ui: userEvent.setup(), ...view };
}

afterEach(cleanup);
beforeEach(() => {
  mockRouter.push.mockClear();
});

describe("PlayerSpaceView, teams and requests", () => {
  it("shows each answer in words, with the captain's decision", async () => {
    const { container } = setup();
    expect(
      await screen.findByText("En attente de la réponse du capitaine"),
    ).toBeTruthy();
    expect(screen.getByText("Refusée par le capitaine")).toBeTruthy();
    expect(screen.getByText(/Acceptée : tu fais partie/)).toBeTruthy();
    await act(() => expectNoAxeViolations(container));
  });

  it("creates a team and opens its page", async () => {
    const { fake, ui } = setup();
    fake.set("POST /me/teams", [201, { id: "t1", name: "Comets" }]);
    await ui.type(await screen.findByLabelText("Nom de l'équipe"), "Comets");
    await ui.type(screen.getByLabelText(/Tag/), "CMT");
    await ui.click(screen.getByRole("button", { name: "Créer l'équipe" }));
    await waitFor(() =>
      expect(mockRouter.push).toHaveBeenCalledWith("/me/teams/t1"),
    );
    expect(fake.calls.find((c) => c.route === "POST /me/teams")?.body).toEqual({
      name: "Comets",
      tag: "CMT",
    });
  });

  it("sends no tag when it is left empty, and explains a short name", async () => {
    const { fake, ui } = setup();
    fake.set("POST /me/teams", [
      400,
      {
        message: ["name must be between 2 and 64 characters"],
        errors: { name: ["name must be between 2 and 64 characters"] },
      },
    ]);
    const field = await screen.findByLabelText("Nom de l'équipe");
    await ui.type(field, "C");
    await ui.click(screen.getByRole("button", { name: "Créer l'équipe" }));
    expect(
      await screen.findByText(/«Nom de l'équipe» doit faire entre 2 et 64/),
    ).toBeTruthy();
    expect(field.getAttribute("aria-invalid")).toBe("true");
    expect(fake.calls.find((c) => c.route === "POST /me/teams")?.body).toEqual({
      name: "C",
    });
  });

  it("finds a team and asks to join it", async () => {
    const { fake, ui } = setup();
    fake.set("GET /me/team-search", [
      200,
      [
        {
          id: "t1",
          name: "Comets",
          tag: "CMT",
          captain: "Skipper",
          members: 3,
          isMember: false,
          requested: false,
        },
      ],
    ]);
    fake.set("POST /me/join-requests", [204]);
    await ui.type(
      await screen.findByLabelText(/Nom ou tag de l'équipe/),
      "comet{Enter}",
    );
    expect(await screen.findByText("1 équipe trouvée.")).toBeTruthy();
    expect(
      fake.calls.find((c) => c.route === "GET /me/team-search")?.search,
    ).toBe("search=comet");
    expect(screen.getByText(/Capitaine : Skipper · 3 membres/)).toBeTruthy();

    await ui.click(
      screen.getByRole("button", { name: "Demander à rejoindre Comets" }),
    );
    await waitFor(() =>
      expect(screen.getByText("Demande envoyée")).toBeTruthy(),
    );
    expect(
      fake.calls.find((c) => c.route === "POST /me/join-requests")?.body,
    ).toEqual({ teamId: "t1" });
    expect(toastMessages("polite")).toContain("Demande envoyée à Comets.");
    // The space is read again to show the new request
    expect(fake.count("GET /me/player")).toBe(2);
  });

  it("says when nothing matches or the search is too short", async () => {
    const { fake, ui } = setup();
    fake.set("GET /me/team-search", [200, []]);
    const field = await screen.findByLabelText(/Nom ou tag de l'équipe/);
    await ui.type(field, "zzz{Enter}");
    expect(
      await screen.findByText("Aucune équipe ne correspond à « zzz »."),
    ).toBeTruthy();
    await ui.clear(field);
    await ui.type(field, "z{Enter}");
    expect(
      await screen.findByText("Saisis au moins 2 caractères pour chercher."),
    ).toBeTruthy();
  });

  it("takes a pending request back", async () => {
    const { fake, ui } = setup();
    fake.set("DELETE /me/join-requests/q1", [204]);
    await ui.click(
      await screen.findByRole("button", {
        name: "Annuler la demande à Meteors",
      }),
    );
    await waitFor(() =>
      expect(toastMessages("polite")).toContain("Demande à Meteors annulée."),
    );
    expect(fake.count("DELETE /me/join-requests/q1")).toBe(1);
    // Only a pending request can be taken back
    const answered = screen
      .getByText("Refusée par le capitaine")
      .closest("li") as HTMLElement;
    expect(within(answered).queryByRole("button")).toBeNull();
  });

  it("offers no new team to a player who already has one, and links to it", async () => {
    setup({
      ...loner,
      teams: [
        {
          id: "t1",
          name: "Comets",
          tag: null,
          isCaptain: true,
          isSubstitute: false,
          role: null,
        },
      ],
    });
    const link = await screen.findByRole("link", {
      name: "Gérer l'équipe Comets",
    });
    expect(link.getAttribute("href")).toBe("/me/teams/t1");
    expect(
      screen.queryByRole("heading", { name: "Créer une équipe" }),
    ).toBeNull();
    expect(
      screen.queryByRole("heading", { name: "Rejoindre une équipe" }),
    ).toBeNull();
  });
});

describe("PlayerSpaceView, tournament entries", () => {
  it("lists the invitations to a tournament, for the player or for their team", async () => {
    setup({
      ...loner,
      invitations: [
        {
          id: "i1",
          tournament: { id: "c1", name: "Winter Cup", slug: "winter-cup" },
          team: { id: "t1", name: "Comets" },
        },
        {
          id: "i2",
          tournament: { id: "c2", name: "Spring Cup", slug: "spring-cup" },
          team: null,
        },
      ],
    });
    expect(await screen.findByText("Invitation pour Comets")).toBeTruthy();
    expect(screen.getByText("Invitation pour toi")).toBeTruthy();
    const link = screen.getByRole("link", { name: "S'inscrire à Winter Cup" });
    expect(link.getAttribute("href")).toBe(
      "/tournaments/winter-cup/registration",
    );
  });

  it("says a refused entry in words and links to manage it", async () => {
    setup({
      ...loner,
      registrations: [
        {
          id: "r1",
          status: "refused",
          tournament: { id: "c1", name: "Winter Cup", slug: "winter-cup" },
          team: null,
        },
      ],
    });
    expect(await screen.findByText("Refusée par l'organisateur")).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: "Gérer l'inscription à Winter Cup" })
        .getAttribute("href"),
    ).toBe("/tournaments/winter-cup/registration");
  });
});
