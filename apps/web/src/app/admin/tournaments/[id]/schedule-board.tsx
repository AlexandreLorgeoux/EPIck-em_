"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { roundTitle } from "@/components/bracket/bracket-text";
import { MatchStart } from "@/components/bracket/match-start";
import { StageNav } from "@/components/bracket/stage-nav";
import { FormField, controlClass } from "@/components/form-field";
import { ErrorMessage } from "@/components/messages";
import { buttonClass } from "@/components/styles";
import { apiErrorMessage } from "@/components/toast/api-error-message";
import { useToast } from "@/components/toast/toast-provider";
import { api } from "@/lib/api/client";
import { isApiError } from "@/lib/api/errors";
import type { Bracket, BracketMatch, Tournament } from "@/lib/api/models";
import { useApiForm } from "@/lib/forms/use-api-form";
import {
  formatInZone,
  fromZonedInput,
  toZonedInput,
  zoneName,
} from "@/lib/time/zoned";
import { adminSections } from "./tournament-admin-nav";

const labels = { scheduledAt: "Début" };

// Why a match has no time to set, or null when it can get one
function frozen(match: BracketMatch): string | null {
  if (match.slots.some((slot) => slot.state === "bye"))
    return "Match sans adversaire : il n'est pas joué, il n'a pas d'horaire.";
  if (match.hasResult) return "Match joué : son horaire ne change plus.";
  if (match.predictionLock === "started")
    return "Match commencé : son horaire ne change plus, les pronostics sont fermés.";
  return null;
}

const teamsOf = (match: BracketMatch) =>
  match.slots.map((slot) => slot.team?.name ?? "À déterminer").join(" contre ");

/**
 * The start time of each match of a running tournament, which is when its
 * predictions close. Times are typed in the tournament's zone.
 */
export function ScheduleBoard({
  tournamentId,
  onChanged,
}: {
  tournamentId: string;
  // Refreshes the public pages (a server action)
  onChanged?: (slug: string) => Promise<void>;
}) {
  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [bracket, setBracket] = useState<Bracket | null>(null);
  const [noBracket, setNoBracket] = useState(false);
  const [loadError, setLoadError] = useState("");
  const headingRef = useRef<HTMLHeadingElement>(null);
  const headingId = useId();

  // The stage chosen; the one being played until then
  const stage = useRef<number>(undefined);

  const load = useCallback(async () => {
    try {
      const [t, b] = await Promise.all([
        api.get<Tournament>(`/tournaments/${tournamentId}`),
        api.get<Bracket>(`/tournaments/${tournamentId}/bracket`, {
          query: { stage: stage.current },
        }),
      ]);
      setTournament(t);
      setBracket(b);
      setLoadError("");
    } catch (caught) {
      if (isApiError(caught) && caught.status === 404) setNoBracket(true);
      else
        setLoadError(
          apiErrorMessage(
            caught,
            "Impossible de charger les horaires. Réessaie dans un instant.",
          ),
        );
    }
  }, [tournamentId]);

  useEffect(() => {
    void load();
  }, [load]);

  // A draft has no matches yet: its schedule comes with the bracket
  if (noBracket) return null;

  const saved = (next: Bracket) => {
    setBracket(next);
    if (tournament) onChanged?.(tournament.slug).catch(() => {});
  };
  const timeZone = tournament?.timezone ?? "UTC";

  return (
    <section
      id={adminSections.schedule}
      aria-labelledby={headingId}
      className="flex scroll-mt-4 flex-col gap-4"
    >
      <h2 id={headingId} ref={headingRef} tabIndex={-1} className="title">
        Horaires des matchs
      </h2>
      {loadError && (
        <>
          <ErrorMessage>{loadError}</ErrorMessage>
          <button
            type="button"
            className={`${buttonClass} self-start`}
            onClick={() => {
              // This button goes away: focus what stays
              headingRef.current?.focus();
              setLoadError("");
              void load();
            }}
          >
            Réessayer
          </button>
        </>
      )}
      {!loadError && !bracket && <p>Chargement des horaires…</p>}
      {bracket && (
        <>
          <p>
            Les pronostics d&apos;un match se ferment à son début. Heures du
            tournoi, à l&apos;heure de <strong>{zoneName(timeZone)}</strong> (
            {timeZone}).
          </p>
          <StageNav
            bracket={bracket}
            onStage={(position) => {
              stage.current = position;
              void load();
            }}
          />
          {bracket.rounds.map((entry) => (
            <section
              key={`${entry.bracket}-${entry.round}`}
              aria-label={roundTitle(bracket, entry)}
              className="flex flex-col gap-3"
            >
              <h3 className="heading">{roundTitle(bracket, entry)}</h3>
              <ul className="flex flex-col gap-3">
                {entry.matches.map((match) => (
                  <li key={match.id} className="oc-card">
                    <MatchSchedule
                      // A new time from the server starts a fresh form
                      key={`${match.id}:${match.scheduledAt}`}
                      match={match}
                      timeZone={timeZone}
                      onSaved={saved}
                    />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </>
      )}
    </section>
  );
}

function MatchSchedule({
  match,
  timeZone,
  onSaved,
}: {
  match: BracketMatch;
  timeZone: string;
  onSaved: (bracket: Bracket) => void;
}) {
  const form = useApiForm(labels);
  const toast = useToast();
  const [clearing, setClearing] = useState(false);
  const reason = frozen(match);

  const put = (scheduledAt: string | null) =>
    api.put<Bracket>(`/matches/${match.id}/schedule`, { scheduledAt });

  const submit = form.onSubmit(async ({ scheduledAt }) => {
    // An incomplete value is sent as typed, so the API explains it
    const instant = fromZonedInput(scheduledAt, timeZone) ?? scheduledAt;
    const next = await put(instant);
    onSaved(next);
    return `${match.label} commence le ${formatInZone(instant, timeZone)}.`;
  });

  async function clear() {
    setClearing(true);
    try {
      onSaved(await put(null));
      toast.success(`Horaire de ${match.label} retiré.`);
    } catch (caught) {
      toast.apiError(caught);
    } finally {
      setClearing(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="flex flex-wrap items-baseline gap-x-3">
        <strong>{match.label}</strong>
        <span>{teamsOf(match)}</span>
      </p>
      <p>
        Début : <MatchStart match={match} timeZone={timeZone} />
      </p>
      {reason ? (
        <p className="body-sm text-ink-soft">{reason}</p>
      ) : (
        <form
          id={form.id}
          onSubmit={submit}
          noValidate
          aria-label={`Horaire de ${match.label}`}
          className="flex flex-wrap items-end gap-3"
        >
          <FormField
            label={`Début de ${match.label}`}
            hint={`Heure de ${zoneName(timeZone)}`}
            error={form.fieldErrors.scheduledAt}
          >
            {(props) => (
              <input
                {...props}
                name="scheduledAt"
                type="datetime-local"
                required
                defaultValue={
                  match.scheduledAt
                    ? toZonedInput(match.scheduledAt, timeZone)
                    : ""
                }
                className={controlClass}
              />
            )}
          </FormField>
          <button
            type="submit"
            className={buttonClass}
            disabled={form.pending || clearing}
          >
            {form.pending ? "Enregistrement…" : "Enregistrer"}
          </button>
          {match.scheduledAt && (
            <button
              type="button"
              className={buttonClass}
              disabled={form.pending || clearing}
              aria-label={`Retirer l'horaire de ${match.label}`}
              onClick={clear}
            >
              Retirer l&apos;horaire
            </button>
          )}
          {form.formError && (
            <div className="w-full">
              <ErrorMessage announce={false}>{form.formError}</ErrorMessage>
            </div>
          )}
        </form>
      )}
    </div>
  );
}
