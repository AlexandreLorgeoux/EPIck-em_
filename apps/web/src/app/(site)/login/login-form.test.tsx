/**
 * @jest-environment jsdom
 */
import { mockRouter } from "@/test/mock-navigation";
import { beforeEach, describe, expect, it } from "@jest/globals";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { api } from "@/lib/api/client";
import {
  AuthProvider,
  SESSION_EXPIRED_MESSAGE,
  useAuth,
} from "@/lib/auth/auth-provider";
import { expectNoAxeViolations } from "@/test/axe";
import { fakeApi, signedOut, user } from "@/test/fake-api";
import { LoginForm } from "./login-form";
import { toastMessages, withToasts } from "@/test/toasts";

const signedOutApi = (login: [number, unknown]) =>
  fakeApi({
    "GET /auth/me": [401, signedOut],
    "POST /auth/refresh": [401, signedOut],
    "POST /auth/login": login,
  });

// Shows who the provider thinks is signed in, so a test can wait for it
function SignedInAs() {
  const { loading, user: current } = useAuth();
  return (
    <p data-testid="signed-in-as">{loading ? "" : (current?.email ?? "")}</p>
  );
}

function renderLogin() {
  const view = render(
    withToasts(
      <AuthProvider>
        <LoginForm />
        <SignedInAs />
      </AuthProvider>,
    ),
  );
  return { ui: userEvent.setup(), ...view };
}

async function signIn(
  ui: ReturnType<typeof userEvent.setup>,
  email: string,
  password: string,
) {
  await ui.type(screen.getByLabelText("Adresse e-mail"), email);
  await ui.type(screen.getByLabelText("Mot de passe"), password);
  await ui.click(screen.getByRole("button", { name: "Se connecter" }));
}

describe("LoginForm", () => {
  beforeEach(() => {
    mockRouter.replace.mockClear();
    window.history.replaceState({}, "", "/login");
  });

  it("signs in with what was typed and returns to the page in ?next=", async () => {
    window.history.replaceState({}, "", "/login?next=/admin/teams");
    const fake = signedOutApi([200, user]);
    const { ui } = renderLogin();

    await signIn(ui, "zywoo@example.test", "correct horse battery");

    await waitFor(() =>
      expect(mockRouter.replace).toHaveBeenCalledWith("/admin/teams"),
    );
    expect(
      fake.calls.find((c) => c.route === "POST /auth/login")?.body,
    ).toEqual({
      email: "zywoo@example.test",
      password: "correct horse battery",
    });
  });

  it("offers to create an account, coming back to the same page", async () => {
    window.history.replaceState({}, "", "/login?next=/tournaments");
    signedOutApi([200, user]);
    renderLogin();
    const link = await screen.findByRole("link", { name: "Créer un compte" });
    await waitFor(() =>
      expect(link.getAttribute("href")).toBe("/register?next=%2Ftournaments"),
    );
  });

  it("says what is wrong when the credentials are refused", async () => {
    signedOutApi([401, { message: "Invalid email or password" }]);
    const { ui } = renderLogin();

    await signIn(ui, "zywoo@example.test", "wrong password");

    // Said by a toast, and kept under the form
    await waitFor(() =>
      expect(toastMessages("error")).toEqual([
        "E-mail ou mot de passe incorrect. Vérifie-les et réessaie.",
      ]),
    );
    expect(
      screen.getByText(
        "E-mail ou mot de passe incorrect. Vérifie-les et réessaie.",
        { selector: "form span" },
      ),
    ).toBeTruthy();
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  it("shows each validation error next to its field", async () => {
    signedOutApi([
      400,
      {
        message: ["email must be a valid email address"],
        errors: { email: ["email must be a valid email address"] },
      },
    ]);
    const { ui } = renderLogin();

    await signIn(ui, "not-an-email", "whatever");

    const email = screen.getByLabelText("Adresse e-mail");
    await waitFor(() =>
      expect(email.getAttribute("aria-invalid")).toBe("true"),
    );
    const describedBy = email.getAttribute("aria-describedby")!;
    expect(document.getElementById(describedBy)?.textContent).toBe(
      "email must be a valid email address",
    );
    expect(
      screen.getByLabelText("Mot de passe").hasAttribute("aria-invalid"),
    ).toBe(false);
  });

  it("moves focus to the first invalid field", async () => {
    signedOutApi([
      400,
      {
        message: "Validation failed",
        errors: {
          email: ["email must be a valid email address"],
          password: ["password must be longer"],
        },
      },
    ]);
    const { ui } = renderLogin();

    await signIn(ui, "not-an-email", "whatever");

    const email = screen.getByLabelText("Adresse e-mail");
    await waitFor(() => expect(document.activeElement).toBe(email));
  });

  it("can be filled and sent with the keyboard alone", async () => {
    const fake = signedOutApi([200, user]);
    const { ui } = renderLogin();

    await ui.tab();
    expect(document.activeElement).toBe(
      screen.getByLabelText("Adresse e-mail"),
    );
    await ui.keyboard("zywoo@example.test");
    await ui.tab();
    expect(document.activeElement).toBe(screen.getByLabelText("Mot de passe"));
    await ui.keyboard("correct horse battery");
    await ui.tab();
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: "Se connecter" }),
    );
    await ui.keyboard("{Enter}");

    await waitFor(() =>
      expect(fake.calls.some((c) => c.route === "POST /auth/login")).toBe(true),
    );
  });

  it("passes the axe checks, also with errors shown", async () => {
    signedOutApi([
      400,
      {
        message: "Validation failed",
        errors: { email: ["email must be a valid email address"] },
      },
    ]);
    const { ui, container } = renderLogin();

    await expectNoAxeViolations(container);
    await signIn(ui, "not-an-email", "whatever");
    await screen.findByText("email must be a valid email address");
    await expectNoAxeViolations(container);
  });

  it("moves focus to the heading and explains when the session expired", async () => {
    const fake = fakeApi({ "GET /auth/me": [200, user] });
    renderLogin();
    // Wait until the provider has the user, not just until /auth/me was
    // sent: on a slow machine the response can land after the 401 below
    await waitFor(() =>
      expect(screen.getByTestId("signed-in-as").textContent).toBe(user.email),
    );
    fake.set("GET /teams", [401, signedOut]);
    fake.set("POST /auth/refresh", [401, signedOut]);

    await act(async () => {
      await api.get("/teams").catch(() => {});
    });

    const heading = screen.getByRole("heading", { name: "Connexion" });
    await waitFor(() => expect(document.activeElement).toBe(heading));
    expect(screen.getAllByText(SESSION_EXPIRED_MESSAGE).length).toBeGreaterThan(
      0,
    );
  });
});
