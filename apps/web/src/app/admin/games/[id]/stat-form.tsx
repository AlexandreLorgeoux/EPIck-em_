"use client";

import { useId, useState } from "react";
import { FormField, controlClass } from "@/components/form-field";
import { FieldError, ErrorMessage } from "@/components/messages";
import { buttonClass, primaryButtonClass } from "@/components/styles";
import type { GameStat, StatType } from "@/lib/api/models";
import { optionLines, statScopes, statTypes } from "@/lib/games";
import { useApiForm, type FormValues } from "@/lib/forms/use-api-form";

const labels = {
  name: "Nom de la statistique",
  type: "Ce qu'elle enregistre",
  scope: "Saisie",
  options: "Valeurs proposées",
};

export interface StatBody {
  name: string;
  type?: StatType;
  scope?: string;
  options?: string[];
}

// The fields as the API takes them. A statistic in use keeps its type and
// scope (their radios are disabled, so the form does not send them), but
// a choice still sends its values.
const statBody = (values: FormValues, type: StatType): StatBody => ({
  name: values.name,
  type: values.type as StatType | undefined,
  scope: values.scope,
  ...(type === "choice" && { options: optionLines(values.options ?? "") }),
});

/**
 * A statistic of a game, to add it or edit it. The list of values shows
 * only for a choice. Type and scope are fixed once results use it.
 */
export function StatForm({
  stat,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  stat?: GameStat;
  submitLabel: string;
  onSubmit: (body: StatBody) => Promise<string | void>;
  onCancel?: () => void;
}) {
  const form = useApiForm(labels);
  const errors = form.fieldErrors;
  const [type, setType] = useState<StatType>(stat?.type ?? "number");
  const ids = { type: useId(), scope: useId() };
  const locked = stat?.inUse ?? false;
  const lockedHint = locked
    ? "Des résultats l'utilisent : ce choix ne peut plus changer."
    : undefined;

  return (
    <form
      id={form.id}
      onSubmit={form.onSubmit((values) => onSubmit(statBody(values, type)))}
      noValidate
      className="flex flex-col gap-4"
    >
      <FormField
        label={labels.name}
        hint="Par exemple Carte, Éliminations ou MVP"
        error={errors.name}
      >
        {(props) => (
          <input
            {...props}
            name="name"
            required
            maxLength={40}
            defaultValue={stat?.name}
            className={controlClass}
          />
        )}
      </FormField>

      <fieldset
        aria-invalid={errors.type ? true : undefined}
        aria-describedby={
          [lockedHint && `${ids.type}-hint`, errors.type && `${ids.type}-error`]
            .filter(Boolean)
            .join(" ") || undefined
        }
        className="flex flex-col gap-1"
      >
        <legend className="oc-field__label">{labels.type}</legend>
        {lockedHint && (
          <p id={`${ids.type}-hint`} className="oc-field__hint">
            {lockedHint}
          </p>
        )}
        {statTypes.map((option) => (
          <label
            key={option.value}
            className="flex min-h-11 items-center gap-2"
          >
            <input
              type="radio"
              name="type"
              value={option.value}
              checked={type === option.value}
              disabled={locked}
              onChange={() => setType(option.value)}
            />
            <span>
              {option.label}{" "}
              <span className="text-ink-soft">({option.hint})</span>
            </span>
          </label>
        ))}
        {errors.type && (
          <FieldError id={`${ids.type}-error`}>{errors.type}</FieldError>
        )}
      </fieldset>

      <fieldset
        aria-invalid={errors.scope ? true : undefined}
        aria-describedby={
          [
            lockedHint && `${ids.scope}-hint`,
            errors.scope && `${ids.scope}-error`,
          ]
            .filter(Boolean)
            .join(" ") || undefined
        }
        className="flex flex-col gap-1"
      >
        <legend className="oc-field__label">{labels.scope}</legend>
        <p id={`${ids.scope}-hint`} className="oc-field__hint">
          Dans chaque manche : une valeur pour la manche, une par équipe ou une
          par joueur.
          {lockedHint && ` ${lockedHint}`}
        </p>
        {statScopes.map((option) => (
          <label
            key={option.value}
            className="flex min-h-11 items-center gap-2"
          >
            <input
              type="radio"
              name="scope"
              value={option.value}
              defaultChecked={(stat?.scope ?? "round") === option.value}
              disabled={locked}
            />
            {option.label}
          </label>
        ))}
        {errors.scope && (
          <FieldError id={`${ids.scope}-error`}>{errors.scope}</FieldError>
        )}
      </fieldset>

      {type === "choice" && (
        <FormField
          label={labels.options}
          hint="Une valeur par ligne, par exemple une carte ou un personnage"
          error={errors.options}
        >
          {(props) => (
            <textarea
              {...props}
              name="options"
              rows={5}
              required
              defaultValue={stat?.options.join("\n")}
              className={`${controlClass} py-2`}
            />
          )}
        </FormField>
      )}

      {form.formError && (
        <ErrorMessage announce={false}>{form.formError}</ErrorMessage>
      )}
      <div className="flex flex-wrap gap-3">
        <button
          type="submit"
          disabled={form.pending}
          className={primaryButtonClass}
        >
          {form.pending ? "Enregistrement…" : submitLabel}
        </button>
        {onCancel && (
          <button type="button" className={buttonClass} onClick={onCancel}>
            Annuler
          </button>
        )}
      </div>
    </form>
  );
}
