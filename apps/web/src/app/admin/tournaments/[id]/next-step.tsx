import Link from "next/link";
import type { Tournament } from "@/lib/api/models";
import { StatusBadge } from "@/components/tournament-status";
import { primaryButtonClass } from "@/components/styles";
import { routes } from "@/lib/routes";
import { adminSections } from "./tournament-admin-nav";

const primaryLink = "oc-btn oc-btn--primary self-start";

// Where the tournament stands and what the admin does next, in one place:
// publish a draft, generate the bracket once teams are in, enter results
// while it runs. Finishing is not an action: the last result does it.
export function NextStep({
  tournament,
  teams,
  pending,
  onPublish,
}: {
  tournament: Tournament;
  teams: number;
  pending: boolean;
  onPublish: () => void;
}) {
  const setup = routes.admin.tournament(tournament.id);
  return (
    <section
      aria-labelledby="next-step-heading"
      className="oc-card flex flex-col gap-3"
    >
      <h2 id="next-step-heading" className="heading">
        Prochaine étape
      </h2>
      <p className="flex flex-wrap items-center gap-3">
        <span>Statut :</span> <StatusBadge status={tournament.status} />
      </p>
      {tournament.status === "draft" && (
        <>
          <p>
            Le tournoi est privé. En le publiant, tu ouvres sa page publique et
            ses inscriptions.
          </p>
          <button
            type="button"
            className={`${primaryButtonClass} self-start`}
            disabled={pending}
            onClick={onPublish}
          >
            Publier le tournoi
          </button>
        </>
      )}
      {tournament.status === "published" &&
        (teams < 2 ? (
          <>
            <p>
              Les inscriptions sont ouvertes. Il faut au moins 2 équipes pour
              générer l&apos;arbre ; il y en a {teams}.
            </p>
            <Link
              href={`${setup}#${adminSections.participants}`}
              className={primaryLink}
            >
              Voir les participants
            </Link>
          </>
        ) : (
          <>
            <p>
              {teams} équipes sont inscrites. Générer l&apos;arbre ferme les
              inscriptions et démarre le tournoi.
            </p>
            <Link
              href={`${setup}#${adminSections.bracket}`}
              className={primaryLink}
            >
              Aller à l&apos;arbre
            </Link>
          </>
        ))}
      {tournament.status === "running" && (
        <>
          <p>
            Saisis les résultats au fil des matchs. Le tournoi se termine de
            lui-même quand le dernier match a son résultat.
          </p>
          <Link
            href={routes.admin.results(tournament.id)}
            className={primaryLink}
          >
            Saisir les résultats
          </Link>
        </>
      )}
      {tournament.status === "finished" && (
        <>
          <p>
            Tous les matchs ont un résultat. Une correction reste possible :
            elle recalcule l&apos;arbre, les classements et les pronostics qui
            suivent.
          </p>
          <Link
            href={routes.admin.results(tournament.id)}
            className="oc-btn oc-btn--secondary self-start"
          >
            Corriger un résultat
          </Link>
        </>
      )}
    </section>
  );
}
