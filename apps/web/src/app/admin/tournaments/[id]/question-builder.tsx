"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { ConfirmAction } from "@/components/confirm-action";
import { FormField, controlClass } from "@/components/form-field";
import { ErrorMessage } from "@/components/messages";
import { pointsText } from "@/components/predictions/prediction-text";
import { QuestionBadge } from "@/components/questions/question-badge";
import { lockText } from "@/components/questions/question-text";
import { buttonClass, dangerButtonClass } from "@/components/styles";
import { apiErrorMessage } from "@/components/toast/api-error-message";
import { useToast } from "@/components/toast/toast-provider";
import { api } from "@/lib/api/client";
import type {
  Question,
  QuestionOffers,
  QuestionTemplate,
  Tournament,
} from "@/lib/api/models";
import { useApiForm, type FormValues } from "@/lib/forms/use-api-form";
import { fromZonedInput, toZonedInput, zoneName } from "@/lib/time/zoned";
import { adminSections } from "./tournament-admin-nav";

const labels = {
  template: "Question",
  participantId: "Participant",
  statId: "Statistique",
  points: "Points",
  locksAt: "Verrouillage",
};

const DEFAULT_POINTS = 5;

interface Loaded {
  timeZone: string;
  offers: QuestionOffers;
  questions: Question[];
}

// What the points and lock fields send: an empty lock follows the first
// match, an incomplete one is sent as typed, so the API explains it
const settingsOf = ({ points, locksAt }: FormValues, timeZone: string) => ({
  points: points === "" ? null : Number(points),
  locksAt: locksAt ? (fromZonedInput(locksAt, timeZone) ?? locksAt) : null,
});

/**
 * The Pick'em questions of a tournament: the admin picks among those it
 * can resolve, with their points and lock. Once someone answered, a
 * question can only be cancelled, with a reason.
 */
export function QuestionBuilder({ tournamentId }: { tournamentId: string }) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState("");
  const headingId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);

  const load = useCallback(() => {
    const path = `/tournaments/${tournamentId}`;
    return Promise.all([
      api.get<Tournament>(path),
      api.get<QuestionOffers>(`${path}/question-templates`),
      api.get<Question[]>(`${path}/questions`),
    ]).then(
      ([{ timezone }, offers, questions]) => {
        setLoaded({ timeZone: timezone, offers, questions });
        setLoadError("");
      },
      (caught: unknown) =>
        setLoadError(
          apiErrorMessage(
            caught,
            "Impossible de charger les questions. Réessaie dans un instant.",
          ),
        ),
    );
  }, [tournamentId]);

  useEffect(() => {
    void load();
  }, [load]);

  // The question or the button in use goes away: focus what stays
  const changed = () => {
    headingRef.current?.focus();
    return load();
  };

  return (
    <section
      id={adminSections.questions}
      aria-labelledby={headingId}
      className="flex scroll-mt-4 flex-col gap-4"
    >
      <h2 id={headingId} ref={headingRef} tabIndex={-1} className="title">
        Questions Pick&apos;em
      </h2>
      {loadError && (
        <>
          <ErrorMessage>{loadError}</ErrorMessage>
          <button
            type="button"
            className={`${buttonClass} self-start`}
            onClick={() => {
              headingRef.current?.focus();
              setLoadError("");
              void load();
            }}
          >
            Réessayer
          </button>
        </>
      )}
      {!loadError && !loaded && <p>Chargement des questions…</p>}
      {loaded && (
        <>
          <p>
            Les spectateurs y répondent avant le verrouillage, pour des points
            seulement. Dès la première réponse, une question ne peut plus
            changer : elle peut seulement être annulée.
          </p>
          {loaded.offers.templates.length ? (
            <NewQuestion
              tournamentId={tournamentId}
              offers={loaded.offers}
              timeZone={loaded.timeZone}
              onCreated={load}
            />
          ) : (
            <p className="oc-card">
              {loaded.offers.hasBracket
                ? "Aucune question à proposer : les matchs concernés ont commencé, ou le format du tournoi ne permet pas d'y répondre."
                : "Génère d'abord l'arbre : les questions dépendent des participants et des matchs."}
            </p>
          )}
          {loaded.questions.length > 0 && (
            <ul className="flex flex-col gap-3" aria-label="Questions posées">
              {loaded.questions.map((question) => (
                <li key={question.id} className="oc-card">
                  <AskedQuestion
                    question={question}
                    timeZone={loaded.timeZone}
                    onChanged={changed}
                  />
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

function SettingsFields({
  errors,
  timeZone,
  question,
}: {
  errors: Record<string, string>;
  timeZone: string;
  question?: Question;
}) {
  return (
    <>
      <FormField
        label={labels.points}
        hint="Pour une bonne réponse, de 1 à 100"
        error={errors.points}
      >
        {(props) => (
          <input
            {...props}
            name="points"
            type="number"
            inputMode="numeric"
            min={1}
            max={100}
            step={1}
            required
            defaultValue={question?.points ?? DEFAULT_POINTS}
            className={`${controlClass} w-28 tabular-nums`}
          />
        )}
      </FormField>
      <FormField
        label={labels.locksAt}
        optional
        hint={`Heure de ${zoneName(timeZone)}. Vide : au début du premier match concerné, jamais plus tard.`}
        error={errors.locksAt}
      >
        {(props) => (
          <input
            {...props}
            name="locksAt"
            type="datetime-local"
            defaultValue={
              question?.locksAt ? toZonedInput(question.locksAt, timeZone) : ""
            }
            className={`${controlClass} w-full max-w-xs`}
          />
        )}
      </FormField>
    </>
  );
}

function NewQuestion({
  tournamentId,
  offers,
  timeZone,
  onCreated,
}: {
  tournamentId: string;
  offers: QuestionOffers;
  timeZone: string;
  onCreated: () => Promise<void>;
}) {
  const form = useApiForm(labels);
  const [chosen, setChosen] = useState<QuestionTemplate>();
  // The one chosen may not be offered any more
  const offer =
    offers.templates.find((t) => t.template === chosen) ?? offers.templates[0];

  const submit = form.onSubmit(async (values) => {
    await api.post<Question>(`/tournaments/${tournamentId}/questions`, {
      template: offer.template,
      participantId: values.participantId || undefined,
      statId: values.statId || undefined,
      ...settingsOf(values, timeZone),
    });
    await onCreated();
    return "Question ajoutée.";
  });

  const subjects = [
    { field: "participantId", list: offer.participants },
    { field: "statId", list: offer.stats },
  ] as const;

  return (
    <form
      id={form.id}
      onSubmit={submit}
      noValidate
      aria-label="Nouvelle question"
      className="oc-card"
    >
      <h3 className="heading">Ajouter une question</h3>
      <FormField
        label={labels.template}
        hint="Seulement celles auxquelles ce tournoi pourra répondre"
        error={form.fieldErrors.template}
      >
        {(props) => (
          <select
            {...props}
            value={offer.template}
            onChange={(event) =>
              setChosen(event.target.value as QuestionTemplate)
            }
            className={`${controlClass} w-full`}
          >
            {offers.templates.map(({ template, name }) => (
              <option key={template} value={template}>
                {name}
              </option>
            ))}
          </select>
        )}
      </FormField>
      {subjects.map(
        ({ field, list }) =>
          list.length > 0 && (
            <FormField
              key={field}
              label={labels[field]}
              error={form.fieldErrors[field]}
            >
              {(props) => (
                <select
                  {...props}
                  name={field}
                  required
                  className={`${controlClass} w-full`}
                >
                  {list.map(({ id, name }) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </select>
              )}
            </FormField>
          ),
      )}
      <SettingsFields errors={form.fieldErrors} timeZone={timeZone} />
      {form.formError && (
        <ErrorMessage announce={false}>{form.formError}</ErrorMessage>
      )}
      <button
        type="submit"
        disabled={form.pending}
        className={`${buttonClass} justify-self-start`}
      >
        {form.pending ? "Ajout…" : "Ajouter la question"}
      </button>
    </form>
  );
}

function AskedQuestion({
  question,
  timeZone,
  onChanged,
}: {
  question: Question;
  timeZone: string;
  onChanged: () => Promise<void>;
}) {
  const [mode, setMode] = useState<"edit" | "cancel" | null>(null);
  const toast = useToast();
  const { id, prompt, points, options, answered, lock } = question;
  const buttons = useRef<HTMLDivElement>(null);

  const close = () => {
    setMode(null);
    // The form goes away: back to the buttons that opened it
    requestAnimationFrame(() =>
      buttons.current?.querySelector("button")?.focus(),
    );
  };

  async function remove() {
    try {
      await api.delete(`/questions/${id}`);
      toast.success("Question supprimée.");
    } catch (caught) {
      toast.apiError(caught);
    }
    // Refused because someone just answered: show it as it is now
    await onChanged();
  }

  return (
    <>
      <div className="oc-match__head flex-wrap">
        <span>{pointsText(points)}</span>
        <QuestionBadge question={question} />
      </div>
      <h3 className="heading break-words">{prompt}</h3>
      <p className="body-sm">
        Réponses possibles : {options.map((o) => o.label).join(", ")}.
      </p>
      <p className="body-sm text-ink-soft">{lockText(question, timeZone)}</p>
      {lock.reason !== "cancelled" && mode === null && (
        <div ref={buttons} className="flex flex-wrap gap-3">
          {!answered && (
            <>
              <button
                type="button"
                className={buttonClass}
                aria-label={`Modifier : ${prompt}`}
                onClick={() => setMode("edit")}
              >
                Modifier
              </button>
              <ConfirmAction
                label="Supprimer"
                question={`Supprimer « ${prompt} » ?`}
                confirmLabel="Supprimer la question"
                onConfirm={remove}
              />
            </>
          )}
          {answered && (
            <button
              type="button"
              className={buttonClass}
              aria-label={`Annuler la question : ${prompt}`}
              onClick={() => setMode("cancel")}
            >
              Annuler la question
            </button>
          )}
        </div>
      )}
      {mode === "edit" && (
        <EditQuestion
          question={question}
          timeZone={timeZone}
          onSaved={onChanged}
          onClose={close}
        />
      )}
      {mode === "cancel" && (
        <CancelQuestion
          question={question}
          onSaved={onChanged}
          onClose={close}
        />
      )}
    </>
  );
}

// Focuses the first field of a form that just opened
const useFirstField = (formId: string) =>
  useEffect(() => {
    document
      .getElementById(formId)
      ?.querySelector<HTMLElement>("input, textarea")
      ?.focus();
  }, [formId]);

function EditQuestion({
  question,
  timeZone,
  onSaved,
  onClose,
}: {
  question: Question;
  timeZone: string;
  onSaved: () => Promise<void>;
  onClose: () => void;
}) {
  const form = useApiForm(labels);
  useFirstField(form.id);
  const submit = form.onSubmit(async (values) => {
    await api.patch<Question>(
      `/questions/${question.id}`,
      settingsOf(values, timeZone),
    );
    onClose();
    await onSaved();
    return "Question modifiée.";
  });
  return (
    <form
      id={form.id}
      onSubmit={submit}
      noValidate
      aria-label={`Modifier : ${question.prompt}`}
      className="flex flex-col gap-4"
    >
      <SettingsFields
        errors={form.fieldErrors}
        timeZone={timeZone}
        question={question}
      />
      {form.formError && (
        <ErrorMessage announce={false}>{form.formError}</ErrorMessage>
      )}
      <div className="flex flex-wrap gap-3">
        <button type="submit" className={buttonClass} disabled={form.pending}>
          {form.pending ? "Enregistrement…" : "Enregistrer"}
        </button>
        <button type="button" className={buttonClass} onClick={onClose}>
          Fermer
        </button>
      </div>
    </form>
  );
}

function CancelQuestion({
  question,
  onSaved,
  onClose,
}: {
  question: Question;
  onSaved: () => Promise<void>;
  onClose: () => void;
}) {
  const form = useApiForm({ reason: "Raison" });
  useFirstField(form.id);
  const submit = form.onSubmit(async ({ reason }) => {
    await api.post<Question>(`/questions/${question.id}/cancel`, { reason });
    onClose();
    await onSaved();
    return "Question annulée.";
  });
  return (
    <form
      id={form.id}
      onSubmit={submit}
      noValidate
      aria-label={`Annuler la question : ${question.prompt}`}
      className="flex flex-col gap-4"
    >
      <p>
        Elle ne rapportera de points à personne, et ne pourra pas être rouverte.
      </p>
      <FormField
        label="Raison"
        hint="Affichée à tous ceux qui voient la question"
        error={form.fieldErrors.reason}
      >
        {(props) => (
          <input
            {...props}
            name="reason"
            maxLength={500}
            required
            className={`${controlClass} w-full`}
          />
        )}
      </FormField>
      {form.formError && (
        <ErrorMessage announce={false}>{form.formError}</ErrorMessage>
      )}
      <div className="flex flex-wrap gap-3">
        <button
          type="submit"
          className={dangerButtonClass}
          disabled={form.pending}
        >
          {form.pending ? "Annulation…" : "Confirmer l'annulation"}
        </button>
        <button type="button" className={buttonClass} onClick={onClose}>
          Garder la question
        </button>
      </div>
    </form>
  );
}
