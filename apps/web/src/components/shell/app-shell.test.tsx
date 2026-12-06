/**
 * @jest-environment jsdom
 */
import { mockPathname } from "@/test/mock-navigation";
import { describe, expect, it } from "@jest/globals";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { User } from "@/lib/api/models";
import { AuthProvider } from "@/lib/auth/auth-provider";
import { fakeApi, signedOut, user as admin } from "@/test/fake-api";
import { withToasts } from "@/test/toasts";
import { AppShell } from "./app-shell";
import { CurrentSidebar } from "./sidebar";

async function renderShell(path: string, me: User | null) {
  mockPathname.current = path;
  fakeApi({ "GET /auth/me": me ? [200, me] : [401, signedOut] });
  const view = render(
    withToasts(
      <AuthProvider>
        <AppShell sidebar={<CurrentSidebar serverUser={me} />}>
          <h1>Contenu</h1>
        </AppShell>
      </AuthProvider>,
    ),
  );
  // Let the browser's own answer to /auth/me arrive
  await act(async () => {});
  return view;
}

const sidebarNav = () =>
  within(document.querySelector(".oc-sidebar") as HTMLElement).getByRole(
    "navigation",
    { name: "Principale" },
  );

describe("AppShell", () => {
  it("starts with a skip link to the content", async () => {
    await renderShell("/", null);
    await userEvent.setup().tab();
    const skip = screen.getByRole("link", { name: "Aller au contenu" });
    expect(document.activeElement).toBe(skip);
    expect(skip.getAttribute("href")).toBe("#contenu");
    const main = screen.getByRole("main");
    expect(main.id).toBe("contenu");
    // Focusable by script, so the skip link can move focus there
    expect(main.getAttribute("tabindex")).toBe("-1");
  });

  // The same frame wraps every page: what each role can reach from it
  it("takes an admin from the public pages to the administration", async () => {
    await renderShell("/tournaments", admin);
    const nav = within(sidebarNav());
    expect(
      nav
        .getByRole("link", { name: "Tournois", current: "page" })
        .getAttribute("href"),
    ).toBe("/tournaments");
    expect(
      nav.getByRole("link", { name: "Équipes" }).getAttribute("href"),
    ).toBe("/admin/teams");
  });

  it("gives a spectator no way into the administration", async () => {
    await renderShell("/tournaments", { ...admin, role: "user" });
    const nav = within(sidebarNav());
    expect(
      nav
        .getAllByRole("link")
        .filter((link) => link.getAttribute("href")?.startsWith("/admin")),
    ).toEqual([]);
  });
});
