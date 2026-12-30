import Link from "next/link";
import { routes } from "@/lib/routes";

// The sections of a tournament's setup page, by the id of their element
export const adminSections = {
  participants: "participants",
  schedule: "horaires",
  scoring: "bareme",
  questions: "pickem",
  bracket: "arbre",
} as const;

// The admin pages of one tournament, and the sections of its setup page,
// in the same bar on each page so the admin never loses the tournament.
// The schedule, the questions and the results only exist once the bracket is generated;
// before that, the bracket section is where it starts.
export function TournamentAdminNav({
  id,
  current,
  started,
}: {
  id: string;
  current: "setup" | "results";
  started: boolean;
}) {
  const setup = routes.admin.tournament(id);
  const section = (name: string) => `${setup}#${name}`;
  const links = [
    { label: "Configuration", href: setup, page: "setup" },
    { label: "Participants", href: section(adminSections.participants) },
    ...(started
      ? [
          { label: "Horaires", href: section(adminSections.schedule) },
          { label: "Barème", href: section(adminSections.scoring) },
          { label: "Pick'em", href: section(adminSections.questions) },
          {
            label: "Résultats",
            href: routes.admin.results(id),
            page: "results",
          },
        ]
      : [
          { label: "Barème", href: section(adminSections.scoring) },
          { label: "Arbre", href: section(adminSections.bracket) },
        ]),
  ];
  return (
    <nav
      aria-label="Administration du tournoi"
      className="border-b border-line"
    >
      <ul className="flex flex-wrap gap-x-6">
        {links.map(({ label, href, page }) => (
          <li key={label}>
            <Link
              href={href}
              aria-current={page === current ? "page" : undefined}
              className={`label inline-flex min-h-11 items-center border-b-4 text-ink no-underline ${
                page === current ? "border-brand" : "border-transparent"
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
