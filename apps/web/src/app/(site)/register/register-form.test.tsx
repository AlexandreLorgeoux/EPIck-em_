/**
 * @jest-environment jsdom
 */
import { mockRouter } from "@/test/mock-navigation";
import { beforeEach, describe, expect, it } from "@jest/globals";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AuthProvider } from "@/lib/auth/auth-provider";
import { expectNoAxeViolations } from "@/test/axe";
import { fakeApi, signedOut, user } from "@/test/fake-api";
import { toastMessages, withToasts } from "@/test/toasts";
import { RegisterForm } from "./register-form";

const newUser = { ...user, role: "user" as const, displayName: "Ninon" };

function signedOutApi(register: [number, unknown]) {
  return fakeApi({
    "GET /auth/me": [401, signedOut],
    "POST /auth/refresh": [401, signedOut],
    "POST /auth/register": register,
  });
}

async function renderRegister() {
  const view = render(
    withToasts(
      <AuthProvider>
        <RegisterForm />
      </AuthProvider>,
    ),
  );
  await act(async () => {});
  return { ui: userEvent.setup(), ...view };
}

async function fillAndSubmit(
  ui: ReturnType<typeof userEvent.setup>,
  {
    name = "Ninon",
    email = "ninon@example.test",
    password = "une phrase longue",
  } = {},
) {
  if (name) await ui.type(screen.getByLabelText("Pseudo"), name);
  if (email) await ui.type(screen.getByLabelText("Adresse e-mail"), email);
  if (password) await ui.type(screen.getByLabelText("Mot de passe"), password);
  await ui.click(screen.getByRole("button", { name: "Créer mon compte" }));
}

describe("RegisterForm", () => {
  beforeEach(() => {
    mockRouter.replace.mockClear();
    window.history.replaceState({}, "", "/register");
  });

  it("labels each field, with hints and autocomplete for password managers", async () => {
    signedOutApi([201, newUser]);
    await renderRegister();
    const name = screen.getByLabelText("Pseudo");
    expect(name.getAttribute("autocomplete")).toBe("nickname");
    expect(name.getAttribute("aria-describedby")).toBeTruthy();
    expect(
      screen.getByLabelText("Adresse e-mail").getAttribute("autocomplete"),
    ).toBe("email");
    expect(
      screen.getByLabelText("Mot de passe").getAttribute("autocomplete"),
    ).toBe("new-password");
    expect(screen.getByText(/Au moins 8 caractères/)).toBeTruthy();
  });

  it("creates the account, signs in and returns to the page in ?next=", async () => {
    window.history.replaceState(
      {},
      "",
      "/register?next=/tournaments/spring-cup",
    );
    const api = signedOutApi([201, newUser]);
    const { ui } = await renderRegister();

    await fillAndSubmit(ui);

    await waitFor(() =>
      expect(mockRouter.replace).toHaveBeenCalledWith(
        "/tournaments/spring-cup",
      ),
    );
    expect(
      api.calls.find((c) => c.route === "POST /auth/register")?.body,
    ).toEqual({
      displayName: "Ninon",
      email: "ninon@example.test",
      password: "une phrase longue",
    });
    expect(toastMessages("polite")).toEqual([
      "Bienvenue ! Ton compte est créé.",
    ]);
  });

  it("never returns to another site", async () => {
    window.history.replaceState({}, "", "/register?next=//evil.test");
    signedOutApi([201, newUser]);
    const { ui } = await renderRegister();
    await fillAndSubmit(ui);
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith("/"));
  });

  it("explains invalid fields in French, next to them, and focuses the first", async () => {
    signedOutApi([
      400,
      {
        message: "Validation failed",
        errors: {
          email: ["email must be a valid email address"],
          password: ["password must be between 8 and 128 characters"],
        },
      },
    ]);
    const { ui } = await renderRegister();

    await fillAndSubmit(ui, { email: "ninon", password: "court" });

    const email = screen.getByLabelText("Adresse e-mail");
    await waitFor(() => expect(document.activeElement).toBe(email));
    expect(email.getAttribute("aria-invalid")).toBe("true");
    expect(
      screen.getByText(
        "«Adresse e-mail» n'est pas une adresse valide : vérifie qu'elle a la forme nom@exemple.fr.",
      ),
    ).toBeTruthy();
    expect(
      screen.getByText(/«Mot de passe» doit faire entre 8 et 128 caractères/),
    ).toBeTruthy();
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  it("offers to sign in when the email already has an account", async () => {
    window.history.replaceState({}, "", "/register?next=/tournaments");
    signedOutApi([
      409,
      { message: "An account already uses this email: sign in instead" },
    ]);
    const { ui } = await renderRegister();

    await fillAndSubmit(ui);

    const email = screen.getByLabelText("Adresse e-mail");
    await waitFor(() => expect(document.activeElement).toBe(email));
    expect(email.getAttribute("aria-invalid")).toBe("true");
    expect(
      screen
        .getByRole("link", { name: "Connecte-toi avec cette adresse" })
        .getAttribute("href"),
    ).toBe("/login?next=%2Ftournaments");

    // Typing another address clears the error
    await ui.type(email, "x");
    expect(
      screen.queryByRole("link", { name: "Connecte-toi avec cette adresse" }),
    ).toBeNull();
  });

  it("passes the axe checks, also with errors shown", async () => {
    signedOutApi([
      409,
      { message: "An account already uses this email: sign in instead" },
    ]);
    const { ui, container } = await renderRegister();
    await expectNoAxeViolations(container);
    await fillAndSubmit(ui);
    await screen.findByRole("link", {
      name: "Connecte-toi avec cette adresse",
    });
    await expectNoAxeViolations(container);
  });
});
