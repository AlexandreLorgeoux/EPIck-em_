import { describe, expect, it } from "@jest/globals";
import { currentHref, navigationFor, type NavSection } from "./navigation";

const labels = (sections: NavSection[]) =>
  sections.map((s) => [s.title, s.entries.map((e) => e.label)]);

describe("navigationFor", () => {
  it("shows a signed-out visitor the public pages only", () => {
    expect(labels(navigationFor(null))).toEqual([
      [
        "Explorer",
        ["Accueil", "Tournois", "Classements", "Dashboard en direct"],
      ],
    ]);
  });

  it("hides the administration from users and players", () => {
    for (const role of ["user", "player"] as const) {
      expect(navigationFor(role).map((s) => s.id)).not.toContain("admin");
    }
  });

  it("gives signed-in users their own space", () => {
    expect(labels(navigationFor("user"))).toEqual([
      [
        "Explorer",
        ["Accueil", "Tournois", "Classements", "Dashboard en direct"],
      ],
      [
        "Mon espace",
        ["Mes pronostics", "Mes tournois", "Mon espace joueur", "Mon profil"],
      ],
    ]);
  });

  it("adds the administration for admins", () => {
    expect(labels(navigationFor("admin"))).toEqual([
      [
        "Explorer",
        ["Accueil", "Tournois", "Classements", "Dashboard en direct"],
      ],
      [
        "Mon espace",
        ["Mes pronostics", "Mes tournois", "Mon espace joueur", "Mon profil"],
      ],
      [
        "Administration",
        ["Vue d'ensemble", "Jeux", "Tournois", "Équipes", "Joueurs"],
      ],
    ]);
  });

  it("keeps hidden entries out and drops a section left empty", () => {
    const sections: NavSection[] = [
      {
        id: "a",
        title: "A",
        audience: "signed-in",
        entries: [
          { label: "Bientôt", href: "/soon", icon: "flag", hidden: true },
        ],
      },
      {
        id: "b",
        title: "B",
        audience: "signed-in",
        entries: [
          { label: "Prêt", href: "/ready", icon: "flag" },
          { label: "Bientôt", href: "/later", icon: "flag", hidden: true },
        ],
      },
    ];
    expect(labels(navigationFor("user", sections))).toEqual([["B", ["Prêt"]]]);
  });
});

describe("currentHref", () => {
  const admin = navigationFor("admin");

  it.each([
    ["/", "/"],
    ["/tournaments", "/tournaments"],
    ["/tournaments/spring-cup/leaderboard", "/tournaments"],
    ["/admin", "/admin"],
    ["/admin/teams/42", "/admin/teams"],
    ["/admin/games/3", "/admin/games"],
    ["/admin/tournaments/7/results", "/admin/tournaments"],
  ])("puts %s under %s", (path, href) => {
    expect(currentHref(path, admin)).toBe(href);
  });

  it("matches the home pages exactly, and nothing for other pages", () => {
    expect(currentHref("/login", admin)).toBeNull();
    expect(currentHref("/administration", admin)).toBeNull();
  });
});
