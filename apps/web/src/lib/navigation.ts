import type { Role } from "@/lib/api/models";
import { routes } from "@/lib/routes";
import type { NavIconName } from "@/components/shell/nav-icon";

// The sidebar, as data: to add a page to the navigation, add an entry here
// (see docs/web-navigation.md). The sidebar reads nothing else.

// Who sees an entry. The API and src/proxy.ts still check permissions: this
// only spares users links they cannot use.
export type Audience = "everyone" | "signed-in" | "admin";

export interface NavEntry {
  label: string;
  href: string;
  icon: NavIconName;
  // An entry whose page does not exist yet stays out of the sidebar, rather
  // than showing a dead link. Remove the flag with the ticket that adds it.
  hidden?: true;
}

export interface NavSection {
  id: string;
  title: string;
  audience: Audience;
  entries: readonly NavEntry[];
}

export const navigation: readonly NavSection[] = [
  {
    id: "explore",
    title: "Explorer",
    audience: "everyone",
    entries: [
      { label: "Accueil", href: routes.home, icon: "home" },
      { label: "Tournois", href: routes.tournaments, icon: "trophy" },
      // #87
      {
        label: "Classements",
        href: "/leaderboards",
        icon: "podium",
        hidden: true,
      },
      {
        label: "Dashboard en direct",
        href: "/live",
        icon: "live",
        hidden: true,
      },
    ],
  },
  {
    id: "me",
    title: "Mon espace",
    audience: "signed-in",
    entries: [
      // #86
      {
        label: "Mes pronostics",
        href: "/me/predictions",
        icon: "target",
        hidden: true,
      },
      // #87
      {
        label: "Mes tournois",
        href: "/me/tournaments",
        icon: "flag",
        hidden: true,
      },
      { label: "Mon profil", href: "/me/profile", icon: "user", hidden: true },
    ],
  },
  {
    id: "admin",
    title: "Administration",
    audience: "admin",
    entries: [
      { label: "Vue d'ensemble", href: routes.admin.home, icon: "dashboard" },
      // #74
      { label: "Jeux", href: "/admin/games", icon: "gamepad", hidden: true },
      { label: "Tournois", href: routes.admin.tournaments, icon: "trophy" },
      { label: "Équipes", href: routes.admin.teams, icon: "team" },
      { label: "Joueurs", href: routes.admin.players, icon: "user" },
      {
        label: "Inscriptions",
        href: "/admin/registrations",
        icon: "clipboard",
        hidden: true,
      },
      {
        label: "Litiges",
        href: "/admin/disputes",
        icon: "scale",
        hidden: true,
      },
      {
        label: "Journal d'audit",
        href: "/admin/audit",
        icon: "list",
        hidden: true,
      },
    ],
  },
];

const allowed = (audience: Audience, role: Role | null) =>
  audience === "everyone" ||
  (audience === "signed-in" && role !== null) ||
  (audience === "admin" && role === "admin");

// The sections a role sees (null: signed out), without hidden entries nor
// sections left empty
export function navigationFor(
  role: Role | null,
  sections: readonly NavSection[] = navigation,
): NavSection[] {
  return sections
    .filter((section) => allowed(section.audience, role))
    .map((section) => ({
      ...section,
      entries: section.entries.filter((entry) => !entry.hidden),
    }))
    .filter((section) => section.entries.length > 0);
}

// The entry a path belongs to: the longest href it is or is below, so
// /admin/teams/42 is "Équipes" and not "Vue d'ensemble". The home pages
// ("/" and "/admin") only match themselves.
export function currentHref(
  pathname: string,
  sections: readonly NavSection[],
): string | null {
  const exactOnly = new Set<string>([routes.home, routes.admin.home]);
  const matching = sections
    .flatMap((section) => section.entries.map((entry) => entry.href))
    .filter(
      (href) =>
        pathname === href ||
        (!exactOnly.has(href) && pathname.startsWith(`${href}/`)),
    );
  return matching.sort((a, b) => b.length - a.length)[0] ?? null;
}
