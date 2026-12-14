/**
 * @jest-environment jsdom
 */
import "@/test/mock-navigation";
import { afterEach, describe, expect, it } from "@jest/globals";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { User } from "@/lib/api/models";
import { AuthProvider } from "@/lib/auth/auth-provider";
import { expectNoAxeViolations } from "@/test/axe";
import { fakeApi, user } from "@/test/fake-api";
import { toastMessages, withToasts } from "@/test/toasts";
import { ProfileView } from "./profile-view";

// A new account: the spectator profile only
const spectator: User = {
  ...user,
  id: "u2",
  role: "user",
  playerProfile: false,
  adminProfile: false,
};

// An account that linked a player, still on the spectator profile
const player: User = {
  ...spectator,
  playerProfile: true,
};

function setup(me: User = user) {
  const fake = fakeApi({
    "GET /auth/me": [200, me],
    "POST /auth/refresh": [200, me],
  });
  const view = render(
    withToasts(
      <AuthProvider>
        <ProfileView />
      </AuthProvider>,
    ),
  );
  return { fake, ui: userEvent.setup(), ...view };
}

afterEach(cleanup);

describe("ProfileView", () => {
  it("shows my name and email", async () => {
    const { container } = setup();
    expect(await screen.findByText(user.email)).toBeTruthy();
    expect((screen.getByLabelText("Pseudo") as HTMLInputElement).value).toBe(
      user.displayName,
    );
    await act(() => expectNoAxeViolations(container));
  });

  it("changes my display name and updates the session", async () => {
    const { fake, ui } = setup();
    const renamed = { ...user, displayName: "Ninon" };
    fake.set("PATCH /auth/me", [200, renamed]);
    fake.set("POST /auth/refresh", [200, renamed]);
    const field = await screen.findByLabelText("Pseudo");
    await ui.clear(field);
    await ui.type(field, "Ninon");
    await ui.click(
      screen.getByRole("button", { name: "Enregistrer le pseudo" }),
    );
    await waitFor(() =>
      expect(toastMessages("polite")).toContain("Ton pseudo est modifié."),
    );
    expect(fake.calls.find((c) => c.route === "PATCH /auth/me")?.body).toEqual({
      displayName: "Ninon",
    });
    expect(fake.count("POST /auth/refresh")).toBe(1);
    expect(screen.getAllByText("Ninon").length).toBeGreaterThan(0);
  });

  it("explains a too short name next to the field", async () => {
    const { fake, ui } = setup();
    fake.set("PATCH /auth/me", [
      400,
      {
        message: ["displayName must be between 2 and 32 characters"],
        errors: {
          displayName: ["displayName must be between 2 and 32 characters"],
        },
      },
    ]);
    const field = await screen.findByLabelText("Pseudo");
    await ui.clear(field);
    await ui.type(field, "N");
    await ui.click(
      screen.getByRole("button", { name: "Enregistrer le pseudo" }),
    );
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByLabelText("Pseudo")),
    );
    expect(field.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByText(/«Pseudo» doit faire entre 2 et 32/)).toBeTruthy();
  });

  it("refuses a new password with a wrong current one, in French", async () => {
    const { fake, ui } = setup();
    fake.set("PUT /auth/me/password", [
      400,
      {
        message: ["currentPassword is wrong"],
        errors: { currentPassword: ["currentPassword is wrong"] },
      },
    ]);
    await ui.type(
      await screen.findByLabelText("Mot de passe actuel"),
      "pas le bon",
    );
    await ui.type(
      screen.getByLabelText("Nouveau mot de passe", { exact: false }),
      "une longue phrase",
    );
    await ui.click(
      screen.getByRole("button", { name: "Changer le mot de passe" }),
    );
    expect(
      await screen.findByText(
        "«Mot de passe actuel» ne correspond pas à ton mot de passe actuel : vérifie-le, majuscules comprises.",
      ),
    ).toBeTruthy();
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByLabelText("Mot de passe actuel"),
      ),
    );
  });

  it("lists the three profiles and enables the admin one with the password", async () => {
    const { fake, ui } = setup(spectator);
    expect(
      await screen.findByRole("heading", { name: "Mes profils" }),
    ).toBeTruthy();
    // The player profile waits for a linked player
    expect(screen.getByText(/s'active quand tu rejoins/)).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Passer en Joueur" }),
    ).toBeNull();

    const asAdmin = {
      ...spectator,
      role: "admin" as const,
      adminProfile: true,
    };
    fake.set("PATCH /auth/me/profile", [200, asAdmin]);
    fake.set("POST /auth/refresh", [200, asAdmin]);

    await ui.type(screen.getByLabelText("Mot de passe"), "une longue phrase");
    await ui.click(
      screen.getByRole("button", { name: "Activer le profil administrateur" }),
    );
    await waitFor(() =>
      expect(toastMessages("polite")).toContain(
        "Ton profil administrateur est activé.",
      ),
    );
    expect(
      fake.calls.find((call) => call.route === "PATCH /auth/me/profile")?.body,
    ).toEqual({ profile: "admin", password: "une longue phrase" });
    expect(fake.count("POST /auth/refresh")).toBe(1);
  });

  it("moves to another profile and reloads the session", async () => {
    const { fake, ui } = setup({ ...player, role: "player" });
    fake.set("PATCH /auth/me/profile", [200, player]);

    await ui.click(
      await screen.findByRole("button", { name: "Passer en Spectateur" }),
    );
    await waitFor(() =>
      expect(toastMessages("polite")).toContain(
        "Tu es maintenant dans l'espace Spectateur.",
      ),
    );
    expect(
      fake.calls.find((call) => call.route === "PATCH /auth/me/profile")?.body,
    ).toEqual({ profile: "spectator" });
    expect(fake.count("POST /auth/refresh")).toBe(1);
  });

  it("passes the axe checks for a new account", async () => {
    const { container } = setup(spectator);
    await screen.findByRole("heading", { name: "Mes profils" });
    await act(() => expectNoAxeViolations(container));
  });

  it("changes my password and empties the form", async () => {
    const { fake, ui } = setup();
    fake.set("PUT /auth/me/password", [204]);
    const current = await screen.findByLabelText("Mot de passe actuel");
    await ui.type(current, "ancienne phrase");
    await ui.type(
      screen.getByLabelText("Nouveau mot de passe", { exact: false }),
      "nouvelle phrase",
    );
    await ui.click(
      screen.getByRole("button", { name: "Changer le mot de passe" }),
    );
    await waitFor(() =>
      expect(toastMessages("polite")).toContain(
        "Ton mot de passe est modifié. Tes autres appareils sont déconnectés.",
      ),
    );
    expect(
      fake.calls.find((c) => c.route === "PUT /auth/me/password")?.body,
    ).toEqual({
      currentPassword: "ancienne phrase",
      newPassword: "nouvelle phrase",
    });
    expect((current as HTMLInputElement).value).toBe("");
  });
});
