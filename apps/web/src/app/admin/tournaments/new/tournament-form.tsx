"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { FormField, controlClass } from "@/components/form-field";
import { primaryButtonClass } from "@/components/styles";
import { api } from "@/lib/api/client";
import type { Tournament } from "@/lib/api/models";
import { useApiForm } from "@/lib/forms/use-api-form";
import { routes } from "@/lib/routes";
import { TOURNAMENT_ZONES, fromZonedInput, zoneName } from "@/lib/time/zoned";
import {
  PARTICIPANT_KINDS,
  VENUE_MODES,
  type ParticipantKind,
  type VenueMode,
} from "@/lib/tournament-details";
import { ErrorMessage, FieldError } from "@/components/messages";

const labels = {
  name: "Nom",
  game: "Jeu",
  participantKind: "Participants",
  teamMinStarters: "Titulaires au minimum",
  teamMaxStarters: "Titulaires au maximum",
  teamMaxSubstitutes: "Remplaçants au maximum",
  venueMode: "Lieu",
  venue: "Adresse",
  description: "Description",
  rulesText: "Règlement",
  timezone: "Fuseau horaire",
  startsAt: "Début",
  endsAt: "Fin prévue",
};

const whole = (value: string) => (value.trim() ? Number(value) : undefined);

// Radio buttons under one legend, marked invalid as a whole
function Choices<T extends string>({
  name,
  options,
  value,
  onChange,
  error,
}: {
  name: keyof typeof labels;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  error?: string;
}) {
  const id = useId();
  return (
    <fieldset
      aria-invalid={error ? true : undefined}
      aria-describedby={error ? `${id}-error` : undefined}
      className="flex flex-col gap-1"
    >
      <legend className="oc-field__label">{labels[name]}</legend>
      {options.map((option) => (
        <label key={option.value} className="flex min-h-11 items-center gap-2">
          <input
            type="radio"
            name={name}
            value={option.value}
            checked={value === option.value}
            onChange={() => onChange(option.value)}
          />
          {option.label}
        </label>
      ))}
      {error && <FieldError id={`${id}-error`}>{error}</FieldError>}
    </fieldset>
  );
}

export function TournamentForm() {
  const router = useRouter();
  const form = useApiForm(labels);
  const { fieldErrors: errors } = form;
  const [kind, setKind] = useState<ParticipantKind>("team");
  const [venueMode, setVenueMode] = useState<VenueMode>("online");
  const [timezone, setTimezone] = useState("Europe/Paris");

  const submit = form.onSubmit(async (values) => {
    // Typed in the tournament's zone, sent as an instant
    const instant = (value: string) =>
      value ? (fromZonedInput(value, timezone) ?? value) : undefined;
    const created = await api.post<Tournament>("/tournaments", {
      name: values.name,
      game: values.game,
      participantKind: kind,
      ...(kind === "team"
        ? {
            teamMinStarters: whole(values.teamMinStarters),
            teamMaxStarters: whole(values.teamMaxStarters),
            teamMaxSubstitutes: whole(values.teamMaxSubstitutes),
          }
        : {}),
      venueMode,
      venue: venueMode === "online" ? undefined : values.venue,
      description: values.description || undefined,
      rulesText: values.rulesText || undefined,
      timezone,
      startsAt: instant(values.startsAt),
      endsAt: instant(values.endsAt),
    });
    router.push(routes.admin.tournament(created.id));
    return `Tournoi ${created.name} créé en brouillon.`;
  });

  const zoneHint = `Heure de ${zoneName(timezone)}`;

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-6 px-4 py-16">
      <Link
        href={routes.admin.tournaments}
        className="underline underline-offset-4"
      >
        Retour aux tournois
      </Link>
      <h1 className="display">Créer un tournoi</h1>
      <p>
        Le tournoi est créé en brouillon : il reste invisible au public
        jusqu&apos;à sa publication.
      </p>

      <form
        id={form.id}
        onSubmit={submit}
        noValidate
        className="flex flex-col gap-4"
      >
        <FormField
          label={labels.name}
          hint="Entre 3 et 80 caractères"
          error={errors.name}
        >
          {(props) => (
            <input {...props} name="name" required className={controlClass} />
          )}
        </FormField>
        <FormField
          label={labels.game}
          hint="Un jeu qui n'existe pas encore est créé"
          error={errors.game}
        >
          {(props) => (
            <input {...props} name="game" required className={controlClass} />
          )}
        </FormField>

        <Choices
          name="participantKind"
          options={PARTICIPANT_KINDS}
          value={kind}
          onChange={setKind}
          error={errors.participantKind}
        />
        {kind === "team" &&
          (
            [
              "teamMinStarters",
              "teamMaxStarters",
              "teamMaxSubstitutes",
            ] as const
          ).map((name) => (
            <FormField
              key={name}
              label={labels[name]}
              optional
              hint={
                name === "teamMaxSubstitutes"
                  ? "Vide : aucun remplaçant"
                  : name === "teamMaxStarters"
                    ? "Vide : autant que le minimum"
                    : "Vide : 1"
              }
              error={errors[name]}
            >
              {(props) => (
                <input
                  {...props}
                  name={name}
                  type="number"
                  inputMode="numeric"
                  min={name === "teamMaxSubstitutes" ? 0 : 1}
                  max={100}
                  className={controlClass}
                />
              )}
            </FormField>
          ))}

        <Choices
          name="venueMode"
          options={VENUE_MODES}
          value={venueMode}
          onChange={setVenueMode}
          error={errors.venueMode}
        />
        {venueMode !== "online" && (
          <FormField
            label={labels.venue}
            hint="Salle et ville, au plus 200 caractères"
            error={errors.venue}
          >
            {(props) => (
              <input
                {...props}
                name="venue"
                required
                autoComplete="off"
                className={controlClass}
              />
            )}
          </FormField>
        )}

        <FormField
          label={labels.description}
          optional
          error={errors.description}
        >
          {(props) => (
            <textarea
              {...props}
              name="description"
              rows={4}
              className={`${controlClass} py-2`}
            />
          )}
        </FormField>
        <FormField
          label={labels.rulesText}
          optional
          hint="Format des matchs, retards, litiges : ce que les joueurs doivent savoir"
          error={errors.rulesText}
        >
          {(props) => (
            <textarea
              {...props}
              name="rulesText"
              rows={6}
              className={`${controlClass} py-2`}
            />
          )}
        </FormField>

        <FormField
          label={labels.timezone}
          hint="Les horaires du tournoi s'affichent et se saisissent dans ce fuseau"
          error={errors.timezone}
        >
          {(props) => (
            <select
              {...props}
              name="timezone"
              value={timezone}
              onChange={(event) => setTimezone(event.target.value)}
              className={controlClass}
            >
              {TOURNAMENT_ZONES.map((zone) => (
                <option key={zone} value={zone}>
                  {zone === "UTC" ? "UTC" : `${zoneName(zone)} (${zone})`}
                </option>
              ))}
            </select>
          )}
        </FormField>
        <FormField
          label={labels.startsAt}
          optional
          hint={zoneHint}
          error={errors.startsAt}
        >
          {(props) => (
            <input
              {...props}
              name="startsAt"
              type="datetime-local"
              className={controlClass}
            />
          )}
        </FormField>
        <FormField
          label={labels.endsAt}
          optional
          hint={zoneHint}
          error={errors.endsAt}
        >
          {(props) => (
            <input
              {...props}
              name="endsAt"
              type="datetime-local"
              className={controlClass}
            />
          )}
        </FormField>

        {form.formError && (
          <ErrorMessage announce={false}>{form.formError}</ErrorMessage>
        )}

        <button
          type="submit"
          disabled={form.pending}
          className={primaryButtonClass}
        >
          {form.pending ? "Création…" : "Créer le tournoi"}
        </button>
      </form>
    </div>
  );
}
