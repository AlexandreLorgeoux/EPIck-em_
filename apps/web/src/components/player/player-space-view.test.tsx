/**
 * @jest-environment jsdom
 */
import "@/test/mock-navigation";
import { afterEach, describe, expect, it } from "@jest/globals";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { PlayerSpace } from "@/lib/api/models";
import { AuthProvider } from "@/lib/auth/auth-provider";
import { expectNoAxeViolations } from "@/test/axe";
import { fakeApi, user } from "@/test/fake-api";
import { toastMessages, withToasts } from "@/test/toasts";
import { PlayerSpaceView } from "./player-space-view";

const spectator: PlayerSpace = {
  player: null,
  teams: [],
  requests: [],
  invitations: [],
  registrations: [],
};
const nova: PlayerSpace = {
  player: { id: "p1", handle: "Nova" },
  teams: [
    {
      id: "t1",
      name: "Comets",
      tag: "CMT",
      isCaptain: true,
      isSubstitute: false,
      role: null,
    },
  ],
  requests: [],
  invitations: [],
  registrations: [
    {
      id: "r1",
      status: "waitlisted",
      tournament: { id: "c1", name: "Winter Cup", slug: "winter-cup" },
      team: { id: "t1", name: "Comets" },
    },
    {
      id: "r2",
      status: "registered",
      tournament: { id: "c2", name: "Spring Cup", slug: "spring-cup" },
      team: null,
    },
  ],
};

function setup(space: PlayerSpace | [number, unknown]) {
  const fake = fakeApi({
    "GET /auth/me": [200, user],
    "POST /auth/refresh": [200, { ...user, role: "player" }],
    "GET /me/player": Array.isArray(space) ? space : [200, space],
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

describe("PlayerSpaceView", () => {
  it("explains to a spectator how to become a player, without an error", async () => {
    const { container } = setup(spectator);
    expect(
      await screen.findByRole("heading", { name: "Deviens joueur" }),
    ).toBeTruthy();
    expect(screen.queryByText(/Le serveur a rencontré/)).toBeNull();
    expect(screen.getByRole("button", { name: "Devenir joueur" })).toBeTruthy();
    await act(() => expectNoAxeViolations(container));
  });

  it("creates the profile by keyboard, renews the session and shows the space", async () => {
    const { fake, ui } = setup(spectator);
    fake.set("POST /me/player", [201, nova]);
    await ui.tab();
    // The first stop is the field, which has its label
    const field = await screen.findByLabelText("Pseudo de joueur");
    await waitFor(() =>
      expect(screen.getByLabelText("Pseudo de joueur")).toBe(field),
    );
    await ui.click(field);
    await ui.keyboard("Nova{Enter}");

    await waitFor(() =>
      expect(toastMessages("polite")).toContain(
        "Ton profil de joueur est créé.",
      ),
    );
    expect(fake.calls.find((c) => c.route === "POST /me/player")?.body).toEqual(
      { handle: "Nova" },
    );
    expect(fake.count("POST /auth/refresh")).toBe(1);
    expect(screen.getByText("Nova")).toBeTruthy();
    expect(
      screen.queryByRole("heading", { name: "Deviens joueur" }),
    ).toBeNull();
  });

  it("says a taken handle next to the field, in French", async () => {
    const { fake, ui } = setup(spectator);
    fake.set("POST /me/player", [
      400,
      {
        message: ["handle is already taken"],
        errors: { handle: ["handle is already taken"] },
      },
    ]);
    const field = await screen.findByLabelText("Pseudo de joueur");
    await ui.type(field, "Nova");
    await ui.click(screen.getByRole("button", { name: "Devenir joueur" }));
    await waitFor(() =>
      expect(field.getAttribute("aria-invalid")).toBe("true"),
    );
    expect(document.activeElement).toBe(field);
    expect(screen.getByText(/«Pseudo de joueur» est déjà pris/)).toBeTruthy();
    expect(fake.count("POST /auth/refresh")).toBe(0);
  });

  it("explains a handle that is too short, with how to fix it", async () => {
    const { fake, ui } = setup(spectator);
    fake.set("POST /me/player", [
      400,
      {
        message: ["handle must be between 2 and 32 characters"],
        errors: { handle: ["handle must be between 2 and 32 characters"] },
      },
    ]);
    await ui.type(await screen.findByLabelText("Pseudo de joueur"), "N");
    await ui.click(screen.getByRole("button", { name: "Devenir joueur" }));
    expect(
      await screen.findByText(/«Pseudo de joueur» doit faire entre 2 et 32/),
    ).toBeTruthy();
  });

  it("lists the teams and the registrations with their status in words", async () => {
    const { container } = setup(nova);
    expect(
      await screen.findByRole("heading", { name: "Comets [CMT]" }),
    ).toBeTruthy();
    expect(screen.getByText("Capitaine")).toBeTruthy();
    expect(screen.getByText("Sur liste d'attente")).toBeTruthy();
    expect(screen.getByText("Avec Comets")).toBeTruthy();
    expect(screen.getByText("Inscrit")).toBeTruthy();
    expect(screen.getByText("En solo")).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Winter Cup" }).getAttribute("href"),
    ).toBe("/tournaments/winter-cup");
    await act(() => expectNoAxeViolations(container));
  });

  it("says when a player has no team and no registration yet", async () => {
    setup({ ...nova, teams: [], requests: [], registrations: [] });
    expect(await screen.findByText(/aucune équipe/)).toBeTruthy();
    expect(screen.getByText(/inscrit à aucun tournoi/)).toBeTruthy();
  });

  it("can try again after the space failed to load", async () => {
    const { fake, ui } = setup([500, { message: "Internal server error" }]);
    expect(
      await screen.findByText(/Le serveur a rencontré un problème/),
    ).toBeTruthy();
    fake.set("GET /me/player", [200, nova]);
    await ui.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(
      await screen.findByRole("heading", { name: "Comets [CMT]" }),
    ).toBeTruthy();
  });
});
