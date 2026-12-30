"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { ErrorMessage, FieldError } from "@/components/messages";
import {
  buttonClass,
  controlClass,
  primaryButtonClass,
} from "@/components/styles";
import { apiErrorMessage } from "@/components/toast/api-error-message";
import { useToast } from "@/components/toast/toast-provider";
import { formatDate } from "@/components/tournament-status";
import { api } from "@/lib/api/client";
import { isApiError } from "@/lib/api/errors";
import {
  explainProblem,
  phaseText,
  summaryText,
  type SourceEventSummary,
  type SourceImportResult,
  type SourceInfo,
  type SourceProblem,
  type SourceTournamentSummary,
} from "@/lib/import-source";
import { routes } from "@/lib/routes";

const SOURCE = "startgg";

// Imports a tournament from start.gg (ticket #143): the admin pastes a link
// or searches by name, sees what each event holds, and picks the one to
// import. It becomes a read-only tournament that people follow and predict
// on like any other.
export function SourceImport() {
  const toast = useToast();
  const router = useRouter();
  const queryId = useId();
  const [source, setSource] = useState<SourceInfo | null>(null);
  const [loadError, setLoadError] = useState("");
  const [query, setQuery] = useState("");
  const [queryError, setQueryError] = useState("");
  const [results, setResults] = useState<SourceTournamentSummary[] | null>(
    null,
  );
  const [searching, setSearching] = useState(false);
  // The event being imported, and what the API found wrong with it
  const [importing, setImporting] = useState<string | null>(null);
  const [refused, setRefused] = useState<Record<string, SourceProblem[]>>({});

  useEffect(() => {
    api
      .get<SourceInfo[]>("/import/sources")
      .then((sources) => {
        setSource(sources.find((s) => s.name === SOURCE) ?? null);
      })
      .catch((caught: unknown) => setLoadError(apiErrorMessage(caught)));
  }, []);

  async function search(event: React.FormEvent) {
    event.preventDefault();
    const text = query.trim();
    if (text.length < 3) {
      setQueryError(
        "Saisis au moins 3 caractères : un lien start.gg, ou une partie du nom du tournoi.",
      );
      return;
    }
    setQueryError("");
    setSearching(true);
    setResults(null);
    try {
      const found = await api.post<{ results: SourceTournamentSummary[] }>(
        `/import/sources/${SOURCE}/search`,
        { query: text },
      );
      setResults(found.results);
    } catch (caught) {
      if (isApiError(caught) && caught.status === 404) {
        setResults([]);
      } else toast.apiError(caught);
    } finally {
      setSearching(false);
    }
  }

  async function importEvent(event: SourceEventSummary) {
    setImporting(event.ref);
    setRefused((all) => ({ ...all, [event.ref]: [] }));
    try {
      const done = await api.post<SourceImportResult>(
        `/import/sources/${SOURCE}/events`,
        { ref: event.ref },
      );
      toast.success(`Import terminé : ${summaryText(done.summary)}.`);
      router.push(routes.admin.tournament(done.tournament.id));
    } catch (caught) {
      if (isApiError(caught) && caught.code === "import_refused") {
        setRefused((all) => ({
          ...all,
          [event.ref]: caught.issues as SourceProblem[],
        }));
      } else toast.apiError(caught);
      setImporting(null);
    }
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-16">
      <Link
        href={routes.admin.tournaments}
        className="underline underline-offset-4"
      >
        Retour aux tournois
      </Link>
      <h1 className="display">Importer un tournoi de start.gg</h1>
      <p>
        Retrouve un tournoi public de start.gg par son lien ou son nom, choisis
        l&apos;événement à importer, et suis-le ici : l&apos;arbre, les
        résultats et les pronostics fonctionnent comme pour un tournoi créé sur
        Oracup. Un tournoi importé ne se modifie pas : seul le barème des
        pronostics se règle.
      </p>

      {loadError && <ErrorMessage>{loadError}</ErrorMessage>}
      {!loadError && !source && <p role="status">Chargement…</p>}
      {source && !source.configured && (
        <ErrorMessage>
          L&apos;import depuis start.gg n&apos;est pas configuré sur ce serveur
          : la clé d&apos;accès manque. Préviens la personne qui gère le
          serveur, puis reviens ici.
        </ErrorMessage>
      )}

      {source?.configured && (
        <form className="flex flex-col gap-3" onSubmit={search} noValidate>
          <div className="oc-field">
            <label htmlFor={queryId} className="oc-field__label">
              Lien start.gg ou nom du tournoi
            </label>
            <input
              id={queryId}
              type="text"
              value={query}
              maxLength={200}
              aria-invalid={queryError ? true : undefined}
              aria-describedby={queryError ? `${queryId}-error` : undefined}
              className={controlClass}
              onChange={(e) => setQuery(e.target.value)}
            />
            {queryError && (
              <FieldError id={`${queryId}-error`}>{queryError}</FieldError>
            )}
          </div>
          <button
            type="submit"
            className={`${primaryButtonClass} self-start`}
            disabled={searching}
          >
            {searching ? "Recherche…" : "Rechercher"}
          </button>
        </form>
      )}

      <div role="status" className="flex flex-col gap-6">
        {results?.length === 0 && (
          <p>
            Aucun tournoi trouvé. Vérifie le lien, ou essaie une autre partie du
            nom.
          </p>
        )}
        {results?.map((tournament) => (
          <section
            key={tournament.ref}
            aria-labelledby={`t-${tournament.ref}`}
            className="flex flex-col gap-3"
          >
            <h2 id={`t-${tournament.ref}`} className="title break-words">
              {tournament.name}
            </h2>
            <p className="text-ink-soft break-words">
              {tournament.startsAt
                ? `Début ${formatDate(tournament.startsAt)}`
                : "Date à annoncer"}
              {tournament.venue && ` · ${tournament.venue}`}
              {" · "}
              <a
                href={tournament.url}
                target="_blank"
                rel="noreferrer noopener"
                className="underline underline-offset-4"
              >
                Voir sur start.gg (nouvel onglet)
              </a>
            </p>
            {tournament.events.length === 0 && (
              <p>Ce tournoi n&apos;a pas encore d&apos;événement.</p>
            )}
            <ul className="flex flex-col gap-3">
              {tournament.events.map((event) => (
                <EventCard
                  key={event.ref}
                  event={event}
                  problems={refused[event.ref]}
                  busy={importing !== null}
                  running={importing === event.ref}
                  onImport={() => importEvent(event)}
                />
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

function EventCard({
  event,
  problems,
  busy,
  running,
  onImport,
}: {
  event: SourceEventSummary;
  problems?: SourceProblem[];
  busy: boolean;
  running: boolean;
  onImport: () => void;
}) {
  const shown = problems?.length ? problems : event.problems;
  return (
    <li className="oc-card gap-2">
      <h3 className="heading break-words">{event.name}</h3>
      <p className="text-ink-soft">
        {event.game ?? "Jeu non indiqué"} · {event.entrants} inscrit
        {event.entrants > 1 ? "s" : ""}
        {event.startsAt && ` · ${formatDate(event.startsAt)}`}
      </p>
      {event.phases.length ? (
        <ul className="list-disc pl-5">
          {event.phases.map((phase) => (
            <li key={phase.name}>{phaseText(phase)}</li>
          ))}
        </ul>
      ) : (
        <p>
          Pas encore d&apos;arbre chez la source : l&apos;événement sera importé
          comme tournoi à venir, avec ses inscrits.
        </p>
      )}
      {shown.length > 0 && (
        <ul className="flex flex-col gap-1">
          {shown.map((problem, i) => (
            <li key={i}>
              <ErrorMessage announce={false}>
                {explainProblem(problem)}
              </ErrorMessage>
            </li>
          ))}
        </ul>
      )}
      {event.imported ? (
        <p>
          Déjà importé :{" "}
          <Link
            href={routes.admin.tournament(event.imported.id)}
            className="underline underline-offset-4"
          >
            ouvrir le tournoi ({event.name})
          </Link>
        </p>
      ) : (
        <button
          type="button"
          className={`${buttonClass} self-start`}
          disabled={!event.importable || busy}
          onClick={onImport}
        >
          {running ? "Import en cours…" : `Importer ${event.name}`}
        </button>
      )}
    </li>
  );
}
