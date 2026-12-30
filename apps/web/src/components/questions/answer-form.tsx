"use client";

import { useId, useState } from "react";
import { Icon } from "@/components/brand/icon";
import { FormField, controlClass } from "@/components/form-field";
import { ErrorMessage, FieldError } from "@/components/messages";
import { primaryButtonClass } from "@/components/styles";
import { api } from "@/lib/api/client";
import { isApiError } from "@/lib/api/errors";
import type { MyAnswer, Question } from "@/lib/api/models";
import { useApiForm } from "@/lib/forms/use-api-form";

const labels = { optionIds: "Ta réponse" };

// Past this, a single choice is a list to open rather than a long page
const MAX_RADIOS = 8;

/**
 * The user's answer to one question: radio buttons, a list when there are
 * many options, or checkboxes when it takes several. The API checks how
 * many are chosen and whether the question is still open.
 */
export function AnswerForm({
  question,
  optionIds,
  onSaved,
  onRefused,
}: {
  question: Question;
  // The answer already given, if any
  optionIds?: string[];
  onSaved: (answer: MyAnswer) => void;
  // The question locked, or went away, since the page loaded
  onRefused: () => void;
}) {
  const form = useApiForm(labels);
  const id = useId();
  const [picked, setPicked] = useState<string[]>(optionIds ?? []);
  const { picks, options, prompt } = question;
  const error = form.fieldErrors.optionIds;

  const submit = form.onSubmit(async () => {
    try {
      onSaved(
        await api.put<MyAnswer>(`/questions/${question.id}/answer`, {
          optionIds: picked,
        }),
      );
      return "Réponse enregistrée.";
    } catch (caught) {
      if (
        isApiError(caught) &&
        (caught.status === 409 || caught.status === 404)
      )
        onRefused();
      throw caught;
    }
  });

  const toggle = (option: string, checked: boolean) =>
    setPicked((before) =>
      picks === 1
        ? [option]
        : checked
          ? [...before, option]
          : before.filter((other) => other !== option),
    );

  return (
    <form
      id={form.id}
      onSubmit={submit}
      noValidate
      aria-label={prompt}
      className="flex flex-col gap-4"
    >
      {picks === 1 && options.length > MAX_RADIOS ? (
        <FormField label={labels.optionIds} error={error}>
          {(props) => (
            <select
              {...props}
              required
              value={picked[0] ?? ""}
              onChange={(event) =>
                setPicked(event.target.value ? [event.target.value] : [])
              }
              className={`${controlClass} w-full`}
            >
              <option value="">Choisis une réponse</option>
              {options.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          )}
        </FormField>
      ) : (
        <div
          role={picks === 1 ? "radiogroup" : "group"}
          aria-labelledby={`${id}-label`}
          aria-describedby={
            [picks > 1 && `${id}-count`, error && `${id}-error`]
              .filter(Boolean)
              .join(" ") || undefined
          }
          // Read by the form, to focus the first option after an error
          aria-invalid={error && picks === 1 ? true : undefined}
          className="flex flex-col gap-2"
        >
          <p id={`${id}-label`} className="oc-field__label">
            {labels.optionIds}
          </p>
          {picks > 1 && (
            <p id={`${id}-count`} role="status" className="oc-field__hint">
              {picked.length} sur {picks} choisis
            </p>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            {options.map((option, i) => (
              <label key={option.id} className="oc-pick">
                <input
                  type={picks === 1 ? "radio" : "checkbox"}
                  name={`${id}-option`}
                  value={option.id}
                  checked={picked.includes(option.id)}
                  aria-invalid={
                    error && picks > 1 && i === 0 ? true : undefined
                  }
                  className="oc-pick__input"
                  onChange={(event) => toggle(option.id, event.target.checked)}
                />
                <span className="oc-pick__name break-words">
                  {option.label}
                </span>
                <span className="oc-pick__chosen" aria-hidden="true">
                  <Icon name="check" />
                  Ton choix
                </span>
              </label>
            ))}
          </div>
          {error && <FieldError id={`${id}-error`}>{error}</FieldError>}
        </div>
      )}
      {form.formError && (
        <ErrorMessage announce={false}>{form.formError}</ErrorMessage>
      )}
      <button
        type="submit"
        className={`${primaryButtonClass} self-start`}
        disabled={form.pending}
      >
        {form.pending
          ? "Enregistrement…"
          : optionIds
            ? "Changer ma réponse"
            : "Enregistrer ma réponse"}
      </button>
    </form>
  );
}
