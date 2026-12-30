/**
 * @jest-environment jsdom
 */
import { mockPathname } from "@/test/mock-navigation";
import { describe, expect, it } from "@jest/globals";
import { act, render, screen } from "@testing-library/react";
import type { User } from "@/lib/api/models";
import { AuthProvider } from "@/lib/auth/auth-provider";
import { fakeApi, signedOut, user } from "@/test/fake-api";
import { CurrentTournamentNav } from "./tournament-nav";

async function renderAt(path: string, me: User | null = null) {
  mockPathname.current = path;
  fakeApi({
    "GET /auth/me": me ? [200, me] : [401, signedOut],
    "POST /auth/refresh": [401, signedOut],
  });
  render(
    <AuthProvider>
      <CurrentTournamentNav slug="coupe" />
    </AuthProvider>,
  );
  await act(async () => {});
  return screen.getByRole("navigation", { name: "Tournoi" });
}

describe("TournamentNav", () => {
  it.each([
    ["/tournaments/coupe", "Aperçu"],
    ["/tournaments/coupe/bracket", "Arbre"],
    ["/tournaments/coupe/questions", "Pick'em"],
    ["/tournaments/coupe/leaderboard", "Classement"],
  ])("on %s marks %s as the current tab", async (path, tab) => {
    const nav = await renderAt(path);
    const current = [...nav.querySelectorAll('[aria-current="page"]')];
    expect(current.map((link) => link.textContent)).toEqual([tab]);
  });

  it("adds the user's own predictions once signed in", async () => {
    const nav = await renderAt("/tournaments/coupe/predictions", user);
    const links = [...nav.querySelectorAll("a")];
    expect(links.map((link) => link.textContent)).toEqual([
      "Aperçu",
      "Arbre",
      "Pick'em",
      "Classement",
      "Inscription",
      "Mes pronostics",
    ]);
    expect(links[5].getAttribute("aria-current")).toBe("page");
    expect(links[5].getAttribute("href")).toBe(
      "/tournaments/coupe/predictions",
    );
  });

  it("keeps that tab from visitors", async () => {
    const nav = await renderAt("/tournaments/coupe");
    expect(nav.textContent).not.toContain("Mes pronostics");
  });
});
