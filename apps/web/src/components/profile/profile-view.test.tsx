/**
 * @jest-environment jsdom
 */
import "@/test/mock-navigation";
import { afterEach, describe, expect, it } from "@jest/globals";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AuthProvider } from "@/lib/auth/auth-provider";
import { expectNoAxeViolations } from "@/test/axe";
import { fakeApi, user } from "@/test/fake-api";
import { toastMessages, withToasts } from "@/test/toasts";
import { ProfileView } from "./profile-view";

function setup() {
  const fake = fakeApi({
    "GET /auth/me": [200, user],
    "POST /auth/refresh": [200, user],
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
