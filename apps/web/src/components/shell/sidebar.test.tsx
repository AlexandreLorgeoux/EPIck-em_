/**
 * @jest-environment jsdom
 */
import { mockPathname, mockRouter } from "@/test/mock-navigation";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from "@jest/globals";
import {
  act,
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { User } from "@/lib/api/models";
import { AuthProvider } from "@/lib/auth/auth-provider";
import { expectNoAxeViolations } from "@/test/axe";
import { fakeApi, signedOut, user as admin } from "@/test/fake-api";
import { toastMessages, withToasts } from "@/test/toasts";
import { CurrentSidebar, Sidebar, type KnownUser } from "./sidebar";
import { setSidebarCollapsed } from "./sidebar-collapse";

const spectator: User = {
  ...admin,
  id: "u2",
  displayName: "Ninon",
  role: "user",
  playerProfile: false,
  adminProfile: false,
};

// A signed-in account that already has both other profiles
const player: User = {
  ...spectator,
  role: "player",
  playerProfile: true,
  adminProfile: true,
};

// jsdom does not implement showModal and close
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
});

beforeEach(() => {
  localStorage.clear();
  setSidebarCollapsed(false);
});

afterEach(cleanup);

// The sidebar as a page renders it: the session read on the server, then
// the browser's own answer to /auth/me
function mount(path: string, me: KnownUser) {
  mockPathname.current = path;
  const api = fakeApi({
    "GET /auth/me": me ? [200, me] : [401, signedOut],
    "POST /auth/refresh": [401, signedOut],
    "POST /auth/logout": [204],
  });
  const view = render(
    withToasts(
      <AuthProvider>
        <CurrentSidebar serverUser={me} />
      </AuthProvider>,
    ),
  );
  return { api, ...view };
}

// Mounted, once the browser has its own answer
async function renderAt(path: string, me: KnownUser) {
  const view = mount(path, me);
  await act(async () => {});
  return view;
}

// The desktop sidebar (the drawer holds a second copy once opened)
const sidebar = () =>
  within(document.querySelector(".oc-sidebar") as HTMLElement);

const linkNames = (scope: ReturnType<typeof sidebar>) =>
  scope.getAllByRole("link").map((link) => link.textContent);

describe("Sidebar", () => {
  it("shows a visitor the public pages and how to come in", async () => {
    await renderAt("/tournaments", null);
    const nav = sidebar().getByRole("navigation", { name: "Principale" });
    expect(linkNames(within(nav))).toEqual([
      "Accueil",
      "Tournois",
      "Classements",
      "Dashboard en direct",
    ]);
    expect(
      sidebar()
        .getByRole("link", { name: "Se connecter" })
        .getAttribute("href"),
    ).toBe("/login?next=%2Ftournaments");
    expect(
      sidebar()
        .getByRole("link", { name: "Créer un compte" })
        .getAttribute("href"),
    ).toBe("/register?next=%2Ftournaments");
    expect(
      sidebar().queryByRole("button", { name: "Se déconnecter" }),
    ).toBeNull();
  });

  it("shows a spectator their account, without the administration", async () => {
    await renderAt("/", spectator);
    expect(sidebar().getByText("Ninon")).toBeTruthy();
    expect(sidebar().getByText("Spectateur")).toBeTruthy();
    expect(
      sidebar().queryByRole("heading", { name: "Administration" }),
    ).toBeNull();
    expect(sidebar().queryByRole("link", { name: "Se connecter" })).toBeNull();
  });

  it("gives admins the administration, grouped under its heading", async () => {
    await renderAt("/admin", admin);
    const list = sidebar().getByRole("list", { name: "Administration" });
    expect(linkNames(within(list))).toEqual([
      "Vue d'ensemble",
      "Jeux",
      "Tournois",
      "Équipes",
      "Joueurs",
    ]);
  });

  it("marks the current page with aria-current, one entry at a time", async () => {
    await renderAt("/admin/teams/42", admin);
    const current = sidebar()
      .getAllByRole("link")
      .filter((link) => link.getAttribute("aria-current") === "page");
    expect(current.map((link) => link.textContent)).toEqual(["Équipes"]);
  });

  it("shows the server's session at once, without waiting for the browser", async () => {
    mount("/", admin);
    // Before the browser's answer: no flicker from the public menu
    expect(
      sidebar().getByRole("heading", { name: "Administration" }),
    ).toBeTruthy();
    expect(sidebar().getByText("Zywoo")).toBeTruthy();
    await act(async () => {});
  });

  it("keeps the room of the account while the session is unknown", async () => {
    mockPathname.current = "/";
    fakeApi({ "GET /auth/me": [401, signedOut] });
    render(
      withToasts(
        <AuthProvider>
          <Sidebar serverUser={undefined} pathname={null} />
        </AuthProvider>,
      ),
    );
    expect(document.querySelector(".oc-account--pending")).toBeTruthy();
    expect(sidebar().queryByRole("link", { name: "Se connecter" })).toBeNull();
    await act(async () => {});
  });

  it("signs out from any page and says so", async () => {
    window.history.replaceState({}, "", "/admin/players");
    await renderAt("/admin/players", admin);
    await userEvent
      .setup()
      .click(sidebar().getByRole("button", { name: "Se déconnecter" }));
    // An admin page needs an account: back to the home page
    expect(mockRouter.replace).toHaveBeenCalledWith("/");
    expect(toastMessages("polite")).toEqual(["Tu es déconnecté."]);
  });

  describe("collapsed to a rail", () => {
    it("collapses, keeps each link's name, and remembers the choice", async () => {
      await renderAt("/", admin);
      const toggle = sidebar().getByRole("button", { name: "Réduire le menu" });
      expect(toggle.getAttribute("aria-expanded")).toBe("true");

      await userEvent.setup().click(toggle);

      expect(document.documentElement.dataset.sidebar).toBe("collapsed");
      expect(localStorage.getItem("oc-sidebar")).toBe("collapsed");
      const expand = sidebar().getByRole("button", {
        name: "Agrandir le menu",
      });
      expect(expand.getAttribute("aria-expanded")).toBe("false");
      // The words turn into tooltips but stay the links' accessible names
      expect(sidebar().getByRole("link", { name: "Équipes" })).toBeTruthy();
    });

    it("expands again and forgets the choice", async () => {
      setSidebarCollapsed(true);
      await renderAt("/", admin);
      await userEvent
        .setup()
        .click(sidebar().getByRole("button", { name: "Agrandir le menu" }));
      expect(document.documentElement.dataset.sidebar).toBeUndefined();
      expect(localStorage.getItem("oc-sidebar")).toBeNull();
    });
  });

  describe("drawer on small screens", () => {
    const openDrawer = async () => {
      const ui = userEvent.setup();
      const button = screen.getByRole("button", { name: "Menu" });
      await ui.click(button);
      return {
        ui,
        button,
        drawer: screen.getByRole("dialog", { name: "Menu" }),
      };
    };

    it("opens from the menu button, with focus inside", async () => {
      await renderAt("/", spectator);
      const { button, drawer } = await openDrawer();
      expect(button.getAttribute("aria-expanded")).toBe("true");
      expect(button.getAttribute("aria-controls")).toBe(drawer.id);
      expect(drawer.contains(document.activeElement)).toBe(true);
      // The page behind does not scroll
      expect(document.documentElement.style.overflow).toBe("hidden");
    });

    it("closes with Escape and gives focus back to the menu button", async () => {
      await renderAt("/", spectator);
      const { ui, button } = await openDrawer();
      await ui.keyboard("{Escape}");
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(document.activeElement).toBe(button);
      expect(button.getAttribute("aria-expanded")).toBe("false");
      expect(document.documentElement.style.overflow).toBe("");
    });

    it("keeps Tab inside the drawer", async () => {
      await renderAt("/", spectator);
      const { ui, drawer } = await openDrawer();
      const items = within(drawer).getAllByRole("link");
      const last = within(drawer).getByRole("button", {
        name: "Se déconnecter",
      });
      last.focus();
      await ui.tab();
      expect(document.activeElement).toBe(items[0]);
      await ui.tab({ shift: true });
      expect(document.activeElement).toBe(last);
    });

    it("closes once a page is chosen", async () => {
      await renderAt("/", spectator);
      const { ui, drawer } = await openDrawer();
      await ui.click(within(drawer).getByRole("link", { name: "Tournois" }));
      expect(screen.queryByRole("dialog")).toBeNull();
    });
  });

  describe("profiles", () => {
    it("offers the profiles this account can reach, other than the one in use", async () => {
      await renderAt("/", player);
      const group = sidebar().getByRole("list", { name: "Changer d'espace" });
      expect(
        within(group)
          .getAllByRole("button")
          .map((button) => button.textContent),
      ).toEqual(["Passer en Spectateur", "Passer en Administrateur"]);
    });

    it("points a spectator without the admin profile to enable it", async () => {
      await renderAt("/", spectator);
      expect(
        sidebar().queryByRole("list", { name: "Changer d'espace" }),
      ).toBeNull();
      expect(
        sidebar()
          .getByRole("link", { name: "Activer l'espace administrateur" })
          .getAttribute("href"),
      ).toBe("/me/profile#profils");
    });

    it("moves to the spectator space and leaves the administration", async () => {
      window.history.replaceState({}, "", "/admin");
      const { api } = await renderAt("/admin", admin);
      api.set("PATCH /auth/me/profile", [200, spectator]);
      api.set("POST /auth/refresh", [200, spectator]);

      await userEvent
        .setup()
        .click(sidebar().getByRole("button", { name: "Passer en Spectateur" }));

      await waitFor(() =>
        expect(toastMessages("polite")).toContain(
          "Tu es maintenant dans l'espace Spectateur.",
        ),
      );
      expect(
        api.calls.find((call) => call.route === "PATCH /auth/me/profile")?.body,
      ).toEqual({ profile: "spectator" });
      // An admin page needs the admin profile: back to the home page
      expect(mockRouter.replace).toHaveBeenCalledWith("/");
    });

    it("passes the axe checks with the switcher", async () => {
      const { container } = await renderAt("/", player);
      await expectNoAxeViolations(container);
    });
  });

  it("passes the axe checks, signed out and as an admin", async () => {
    const { container } = await renderAt("/tournaments", null);
    await expectNoAxeViolations(container);
    cleanup();
    const view = await renderAt("/admin/teams", admin);
    await expectNoAxeViolations(view.container);
  });

  it("passes the axe checks with the drawer open", async () => {
    const { container } = await renderAt("/", admin);
    await userEvent.setup().click(screen.getByRole("button", { name: "Menu" }));
    await expectNoAxeViolations(container);
  });
});
