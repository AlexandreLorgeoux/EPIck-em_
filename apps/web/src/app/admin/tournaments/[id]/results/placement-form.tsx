"use client";

import { useEffect, useId, useRef } from "react";
import { placeName } from "@/components/bracket/bracket-text";
import { controlClass } from "@/components/form-field";
import { ErrorMessage, FieldError } from "@/components/messages";
import { buttonClass, primaryButtonClass } from "@/components/styles";
import { api } from "@/lib/api/client";
import type { Bracket, BracketMatch } from "@/lib/api/models";
import { useApiForm } from "@/lib/forms/use-api-form";

// "Place de Lynx Polaires", "Place d'Hermines"
const placeLabel = (team: string) =>
  `Place ${/^[aeiouyhàâäéèêëîïôöûü]/i.test(team) ? "d'" : "de "}${team}`;

/**
 * The result of an FFA lobby: the place of each team, 1 for the winner,
 * each place once. The API checks them and says next to each team what is
 * wrong. A lobby that already has a result is corrected the same way,
 * with a reason, from its current placements.
 */
export function PlacementForm({
  match,
  onSaved,
  onCancel,
}: {
  match: BracketMatch;
  onSaved: (bracket: Bracket) => void;
  onCancel: () => void;
}) {
  const teams = match.slots.map((slot) => slot.team?.name ?? "");
  // Field names of the API: "placements.2" is the third team
  const labels: Record<string, string> = {
    placements: "Places",
    reason: "Raison de la correction",
  };
  teams.forEach((team, i) => {
    labels[`placements.${i}`] = placeLabel(team);
  });
  const form = useApiForm(labels);
  const errors = form.fieldErrors;
  const ids = { heading: useId(), place: useId(), reason: useId() };
  const headingRef = useRef<HTMLHeadingElement>(null);
  const correcting = match.hasResult;

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  const submit = form.onSubmit(async (values) => {
    const bracket = await api.post<Bracket>(`/matches/${match.id}/placements`, {
      // An empty choice is sent as null, so the API says it is missing
      placements: teams.map((_, i) =>
        values[`place${i}`] ? Number(values[`place${i}`]) : null,
      ),
      reason: values.reason?.trim() || undefined,
    });
    onSaved(bracket);
  });

  return (
    <section aria-labelledby={ids.heading} className="oc-card">
      <h2 id={ids.heading} ref={headingRef} tabIndex={-1} className="title">
        {correcting ? "Corriger" : "Résultat de"} {match.label}
      </h2>

      <form
        id={form.id}
        onSubmit={submit}
        noValidate
        className="flex flex-col gap-4"
      >
        <fieldset
          aria-describedby={
            errors.placements ? `${ids.place}-error` : `${ids.place}-hint`
          }
          className="flex flex-col gap-3"
        >
          <legend className="oc-field__label">Classement du lobby</legend>
          <p id={`${ids.place}-hint`} className="oc-field__hint">
            La place de chaque équipe, de 1 à {teams.length} : 1 pour le
            vainqueur, chaque place une seule fois.
          </p>
          {match.slots.map((slot, i) => {
            const error = errors[`placements.${i}`];
            return (
              <div key={slot.position} className="flex flex-col gap-1">
                <label htmlFor={`${ids.place}-${i}`}>
                  {placeLabel(teams[i])}
                </label>
                <select
                  id={`${ids.place}-${i}`}
                  name={`place${i}`}
                  required
                  defaultValue={correcting ? (slot.placement ?? "") : ""}
                  aria-invalid={error ? true : undefined}
                  aria-describedby={
                    error ? `${ids.place}-${i}-error` : undefined
                  }
                  className={`${controlClass} self-start`}
                >
                  <option value="">Choisir une place</option>
                  {teams.map((_, place) => (
                    <option key={place} value={place + 1}>
                      {placeName(place + 1)}
                    </option>
                  ))}
                </select>
                {error && (
                  <FieldError id={`${ids.place}-${i}-error`}>
                    {error}
                  </FieldError>
                )}
              </div>
            );
          })}
          {errors.placements && (
            <FieldError id={`${ids.place}-error`}>
              {errors.placements}
            </FieldError>
          )}
        </fieldset>

        {correcting && (
          <div className="flex flex-col gap-1">
            <label htmlFor={ids.reason} className="oc-field__label">
              {labels.reason}
            </label>
            <p id={`${ids.reason}-hint`} className="oc-field__hint">
              Gardée dans l&apos;historique du lobby, par exemple « places
              inversées ».
            </p>
            <textarea
              id={ids.reason}
              name="reason"
              rows={2}
              required
              aria-invalid={errors.reason ? true : undefined}
              aria-describedby={[
                `${ids.reason}-hint`,
                errors.reason ? `${ids.reason}-error` : undefined,
              ]
                .filter(Boolean)
                .join(" ")}
              className={`${controlClass} py-2`}
            />
            {errors.reason && (
              <FieldError id={`${ids.reason}-error`}>
                {errors.reason}
              </FieldError>
            )}
          </div>
        )}

        {form.formError && (
          <ErrorMessage announce={false}>{form.formError}</ErrorMessage>
        )}

        <div className="flex flex-wrap gap-3">
          <button
            type="submit"
            className={primaryButtonClass}
            disabled={form.pending}
          >
            {form.pending
              ? "Enregistrement…"
              : correcting
                ? "Enregistrer la correction"
                : "Enregistrer le classement"}
          </button>
          <button type="button" className={buttonClass} onClick={onCancel}>
            Annuler
          </button>
        </div>
      </form>
    </section>
  );
}
