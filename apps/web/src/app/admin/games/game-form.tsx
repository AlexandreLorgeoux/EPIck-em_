"use client";

import { FormField, controlClass } from "@/components/form-field";
import { ErrorMessage } from "@/components/messages";
import { primaryButtonClass } from "@/components/styles";
import type { Game } from "@/lib/api/models";
import { gameKinds } from "@/lib/games";
import { useApiForm, type FormValues } from "@/lib/forms/use-api-form";

const labels = {
  name: "Nom",
  kind: "Type de jeu",
  description: "Description",
  logoUrl: "Adresse du logo",
};

// The fields as the API takes them: an empty optional field is removed
export const gameBody = (values: FormValues) => ({
  name: values.name,
  kind: values.kind,
  description: values.description?.trim() || null,
  logoUrl: values.logoUrl?.trim() || null,
});

// Name, type, description and logo of a game, to create or edit it
export function GameForm({
  game,
  submitLabel,
  onSubmit,
}: {
  game?: Game;
  submitLabel: string;
  // Resolves to the message of the success toast
  onSubmit: (values: FormValues) => Promise<string | void>;
}) {
  const form = useApiForm(labels);
  const errors = form.fieldErrors;
  return (
    <form
      id={form.id}
      onSubmit={form.onSubmit(onSubmit)}
      noValidate
      className="flex flex-col gap-4"
    >
      <FormField
        label={labels.name}
        hint="Entre 2 et 60 caractères, par exemple Valorant"
        error={errors.name}
      >
        {(props) => (
          <input
            {...props}
            name="name"
            required
            defaultValue={game?.name}
            className={controlClass}
          />
        )}
      </FormField>
      <FormField label={labels.kind} error={errors.kind}>
        {(props) => (
          <select
            {...props}
            name="kind"
            defaultValue={game?.kind ?? "esport"}
            className={controlClass}
          >
            {gameKinds.map((kind) => (
              <option key={kind.value} value={kind.value}>
                {kind.label}
              </option>
            ))}
          </select>
        )}
      </FormField>
      <FormField
        label={labels.description}
        hint="500 caractères au plus"
        optional
        error={errors.description}
      >
        {(props) => (
          <textarea
            {...props}
            name="description"
            rows={3}
            defaultValue={game?.description ?? ""}
            className={`${controlClass} py-2`}
          />
        )}
      </FormField>
      <FormField
        label={labels.logoUrl}
        hint="Lien vers une image en ligne, par exemple https://exemple.fr/logo.png"
        optional
        error={errors.logoUrl}
      >
        {(props) => (
          <input
            {...props}
            name="logoUrl"
            type="url"
            inputMode="url"
            defaultValue={game?.logoUrl ?? ""}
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
        className={`${primaryButtonClass} self-start`}
      >
        {form.pending ? "Enregistrement…" : submitLabel}
      </button>
    </form>
  );
}
