"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { TournamentCard } from "@/components/match/tournament-card";
import { buttonClass, primaryButtonClass } from "@/components/styles";
import type { Tournament } from "@/lib/api/models";

const STATUS_FILTERS = [
  { value: "", label: "Tous" },
  { value: "published", label: "À venir" },
  { value: "running", label: "En cours" },
  { value: "finished", label: "Terminés" },
] as const;

type StatusFilter = (typeof STATUS_FILTERS)[number]["value"];

function isStatusFilter(value: string | undefined): value is StatusFilter {
  return STATUS_FILTERS.some((f) => f.value === value);
}

function statusHeading(status: Tournament["status"]): string {
  switch (status) {
    case "published":
      return "Inscriptions ouvertes";
    case "running":
      return "En cours";
    case "finished":
      return "Terminés";
    default:
      return "Tournois";
  }
}

function TournamentCards({ list }: { list: Tournament[] }) {
  return (
    <ul className="grid gap-4 sm:grid-cols-2">
      {list.map((t) => (
        <li key={t.id}>
          <TournamentCard tournament={t} />
        </li>
      ))}
    </ul>
  );
}

export function TournamentsView({
  tournaments,
  status,
  game,
}: {
  tournaments: Tournament[];
  status?: string;
  game?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();

  const activeStatus: StatusFilter = isStatusFilter(status) ? status : "";
  const activeGame = game ?? "";

  const games = Array.from(
    new Map(tournaments.map((t) => [t.game.id, t.game])).values(),
  ).sort((a, b) => a.name.localeCompare(b.name, "fr"));

  function hrefFor(next: { status?: string; game?: string }) {
    const params = new URLSearchParams();
    const nextStatus = next.status ?? "";
    const nextGame = next.game ?? "";
    if (nextStatus) params.set("status", nextStatus);
    if (nextGame) params.set("game", nextGame);
    const query = params.toString();
    return query ? `${pathname}?${query}` : pathname;
  }

  const filtered = tournaments.filter((t) => {
    if (activeStatus && t.status !== activeStatus) return false;
    if (activeGame && t.game.id !== activeGame) return false;
    return true;
  });

  const open = filtered.filter((t) => t.status === "published");
  const running = filtered.filter((t) => t.status === "running");
  const finished = filtered.filter((t) => t.status === "finished");
  const sections = [
    { key: "published", heading: statusHeading("published"), list: open },
    { key: "running", heading: statusHeading("running"), list: running },
    { key: "finished", heading: statusHeading("finished"), list: finished },
  ].filter((s) => s.list.length > 0);

  return (
    <div className="flex flex-col gap-8">
      <form
        aria-label="Filtres des tournois"
        className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"
        onSubmit={(e) => e.preventDefault()}
      >
        <fieldset className="flex flex-col gap-2">
          <legend className="label">État</legend>
          <div className="flex flex-wrap gap-2">
            {STATUS_FILTERS.map((filter) => {
              const active = activeStatus === filter.value;
              return (
                <Link
                  key={filter.value || "all"}
                  href={hrefFor({ status: filter.value, game: activeGame })}
                  aria-current={active ? "true" : undefined}
                  className={active ? primaryButtonClass : buttonClass}
                >
                  {filter.label}
                </Link>
              );
            })}
          </div>
        </fieldset>

        <div className="flex flex-col gap-2">
          <label htmlFor="tournament-game" className="label">
            Jeu
          </label>
          <select
            id="tournament-game"
            className="oc-field__input min-h-11 max-w-xs"
            value={activeGame}
            onChange={(e) => {
              router.replace(
                hrefFor({ status: activeStatus, game: e.target.value }),
              );
            }}
          >
            <option value="">Tous les jeux</option>
            {games.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </div>
      </form>

      {filtered.length === 0 ? (
        <p role="status">
          {tournaments.length === 0
            ? "Aucun tournoi pour l’instant. Reviens bientôt."
            : "Aucun tournoi ne correspond à ces filtres."}
        </p>
      ) : activeStatus ? (
        <section
          aria-labelledby="filtered-heading"
          className="flex flex-col gap-4"
        >
          <h2 id="filtered-heading" className="title">
            {statusHeading(activeStatus)}
          </h2>
          <p className="text-ink-soft">
            {filtered.length} tournoi{filtered.length > 1 ? "s" : ""}
          </p>
          <TournamentCards list={filtered} />
        </section>
      ) : (
        sections.map((section) => (
          <section
            key={section.key}
            aria-labelledby={`${section.key}-heading`}
            className="flex flex-col gap-4"
          >
            <h2 id={`${section.key}-heading`} className="title">
              {section.heading}
            </h2>
            <TournamentCards list={section.list} />
          </section>
        ))
      )}
    </div>
  );
}
