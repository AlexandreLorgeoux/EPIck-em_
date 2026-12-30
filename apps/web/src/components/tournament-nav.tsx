"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/lib/auth/auth-provider";
import { routes } from "@/lib/routes";

// "Mes pronostics" only for a signed-in user
const tabsOf = (slug: string, signedIn: boolean) => [
  { label: "Aperçu", href: routes.tournament(slug) },
  { label: "Arbre", href: routes.tournamentBracket(slug) },
  { label: "Pick'em", href: routes.tournamentQuestions(slug) },
  { label: "Classement", href: routes.leaderboard(slug) },
  { label: "Inscription", href: routes.tournamentRegistration(slug) },
  ...(signedIn
    ? [{ label: "Mes pronostics", href: routes.tournamentPredictions(slug) }]
    : []),
];

// The tabs of a public tournament, one page each, so a link opens the
// right one. The current tab is marked in words for screen readers
// (aria-current) and by a thick line (Oracup tab bar).
export function TournamentNav({
  slug,
  current,
}: {
  slug: string;
  // null while the path is not known (static shell)
  current: string | null;
}) {
  const { user } = useAuth();
  return (
    <nav aria-label="Tournoi" className="border-b border-line">
      <ul className="flex flex-wrap gap-x-6">
        {tabsOf(slug, user !== null).map(({ label, href }) => (
          <li key={href}>
            <Link
              href={href}
              aria-current={href === current ? "page" : undefined}
              className={`label inline-flex min-h-11 items-center border-b-4 text-ink no-underline ${
                href === current ? "border-brand" : "border-transparent"
              }`}
            >
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function CurrentTournamentNav({ slug }: { slug: string }) {
  return <TournamentNav slug={slug} current={usePathname()} />;
}
