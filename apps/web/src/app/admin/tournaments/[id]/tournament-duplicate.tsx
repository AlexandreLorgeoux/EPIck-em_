"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { FormField, controlClass } from "@/components/form-field";
import { ErrorMessage } from "@/components/messages";
import { buttonClass } from "@/components/styles";
import { api } from "@/lib/api/client";
import type { Tournament } from "@/lib/api/models";
import { useApiForm } from "@/lib/forms/use-api-form";
import { routes } from "@/lib/routes";

const NAME_MAX = 80;

// The name the API gives a copy when none is typed
export const copyName = (name: string) =>
  `Copie de ${name}`.slice(0, NAME_MAX).trimEnd();

const labels = { name: "Nom de la copie" };

// A new draft for the next edition: the settings, the points and the
// bracket format of this tournament, nothing of what happened in it.
// Only its owner may copy it; the API checks it too.
export function TournamentDuplicate({
  tournament,
  canDuplicate,
}: {
  tournament: Tournament;
  // null while the session is read
  canDuplicate: boolean | null;
}) {
  const router = useRouter();
  const form = useApiForm(labels);
  const [name, setName] = useState(() => copyName(tournament.name));

  const submit = form.onSubmit(async (values) => {
    const copy = await api.post<Tournament>(
      `/tournaments/${tournament.id}/duplicate`,
      { name: values.name },
    );
    router.push(routes.admin.tournament(copy.id));
    return `Copie créée en brouillon : ${copy.name}.`;
  });

  return (
    <section
      aria-labelledby="duplicate-heading"
      className="flex flex-col gap-3"
    >
      <h2 id="duplicate-heading" className="title">
        Dupliquer le tournoi
      </h2>
      <p>
        La copie est un brouillon qui reprend les réglages, le barème et le
        format de l&apos;arbre. Elle n&apos;a ni dates, ni participants, ni
        résultats, ni pronostics. Ce tournoi-ci ne change pas.
      </p>
      {canDuplicate === null ? null : canDuplicate ? (
        <form
          id={form.id}
          onSubmit={submit}
          noValidate
          className="flex flex-col gap-4"
        >
          <FormField label={labels.name} error={form.fieldErrors.name}>
            {(props) => (
              <input
                {...props}
                name="name"
                required
                minLength={3}
                maxLength={NAME_MAX}
                value={name}
                onChange={(event) => setName(event.target.value)}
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
            className={`${buttonClass} self-start`}
          >
            {form.pending ? "Création…" : "Créer la copie"}
          </button>
        </form>
      ) : (
        <p>Seul l&apos;organisateur qui a créé ce tournoi peut le dupliquer.</p>
      )}
    </section>
  );
}
