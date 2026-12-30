import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { AdminShortcut } from "@/components/shell/admin-shortcut";
import { StatusBadge, formatDate } from "@/components/tournament-status";
import { getPublicTournament } from "@/lib/api/public";
import { mainAction, type MainAction } from "@/lib/matches";
import { routes } from "@/lib/routes";
import { participantsText, venueText } from "@/lib/tournament-details";

const actions: Record<
  MainAction,
  { label: string; href: (slug: string) => string }
> = {
  register: { label: "S'inscrire", href: routes.tournamentRegistration },
  predict: { label: "Pronostiquer", href: routes.tournamentBracket },
  live: {
    label: "Voir le direct",
    href: (slug) => `${routes.tournament(slug)}#direct`,
  },
  results: { label: "Voir les résultats", href: routes.tournamentBracket },
  bracket: { label: "Voir l'arbre", href: routes.tournamentBracket },
};

// Top of every tab of a tournament: its name and state, and the one action
// that matters most now (predict, follow the live match, see the results)
export async function TournamentHeader({ slug }: { slug: string }) {
  await connection();
  const data = await getPublicTournament(slug);
  if (!data) notFound();
  const { tournament, bracket } = data;
  const action = actions[mainAction(tournament.status, bracket)];

  return (
    <header className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <p className="flex flex-wrap items-center gap-3">
          <StatusBadge status={tournament.status} />
          <span className="text-ink-soft">
            {tournament.game.name}
            {" · "}
            {tournament.startsAt
              ? `début ${formatDate(tournament.startsAt)}`
              : "date à annoncer"}
            {tournament.endsAt &&
              ` · fin prévue ${formatDate(tournament.endsAt)}`}
          </span>
        </p>
        <h1 className="display-xl break-words">{tournament.name}</h1>
        <p className="text-ink-soft break-words">
          {venueText(tournament)} · {participantsText(tournament)}
        </p>
        {tournament.source && (
          <p className="text-ink-soft">
            Tournoi importé de{" "}
            <a
              href={tournament.source.url}
              target="_blank"
              rel="noreferrer noopener"
              className="underline underline-offset-4"
            >
              {tournament.source.label} (nouvel onglet)
            </a>
          </p>
        )}
        {tournament.description && (
          <p className="body-lg max-w-3xl">{tournament.description}</p>
        )}
        {tournament.rulesText && (
          <details className="max-w-3xl">
            <summary className="min-h-11 cursor-pointer py-2 font-semibold">
              Règlement du tournoi
            </summary>
            <p className="break-words whitespace-pre-line">
              {tournament.rulesText}
            </p>
          </details>
        )}
      </div>
      <div className="flex flex-wrap gap-3">
        <Link
          href={action.href(slug)}
          className="oc-btn oc-btn--primary oc-btn--lg"
        >
          {action.label}
        </Link>
        <AdminShortcut href={routes.admin.tournament(tournament.id)}>
          Gérer ce tournoi
        </AdminShortcut>
      </div>
    </header>
  );
}
