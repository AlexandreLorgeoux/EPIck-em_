/**
 * @jest-environment jsdom
 */
import "@/test/mock-navigation";
import { describe, expect, it } from "@jest/globals";
import { act, render, screen } from "@testing-library/react";
import type { User } from "@/lib/api/models";
import { AuthProvider } from "@/lib/auth/auth-provider";
import { fakeApi, signedOut, user as admin } from "@/test/fake-api";
import { AdminShortcut } from "./admin-shortcut";

async function renderAs(me: User | null) {
  fakeApi({
    "GET /auth/me": me ? [200, me] : [401, signedOut],
    "POST /auth/refresh": [401, signedOut],
  });
  render(
    <AuthProvider>
      <AdminShortcut href="/admin/tournaments/t1">
        Gérer ce tournoi
      </AdminShortcut>
    </AuthProvider>,
  );
  await act(async () => {});
}

describe("AdminShortcut", () => {
  it("takes an admin to the admin page", async () => {
    await renderAs(admin);
    expect(
      screen
        .getByRole("link", { name: "Gérer ce tournoi" })
        .getAttribute("href"),
    ).toBe("/admin/tournaments/t1");
  });

  it.each([
    ["a spectator", { ...admin, role: "user" as const }],
    ["a visitor", null],
  ])("shows nothing to %s", async (_, me) => {
    await renderAs(me);
    expect(screen.queryByRole("link")).toBeNull();
  });
});
