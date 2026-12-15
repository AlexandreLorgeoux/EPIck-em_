"use client";

import { useRouter } from "next/navigation";
import { FormField, controlClass } from "@/components/form-field";
import { ErrorMessage } from "@/components/messages";
import { primaryButtonClass } from "@/components/styles";
import { api } from "@/lib/api/client";
import type { TeamRoster } from "@/lib/api/models";
import { useApiForm } from "@/lib/forms/use-api-form";
import { routes } from "@/lib/routes";

const labels = { name: "Nom de l'équipe", tag: "Tag" };

// A player creates a team and becomes its captain
export function CreateTeamForm() {
  const router = useRouter();
  const form = useApiForm(labels);

  return (
    <section
      aria-labelledby="create-team-heading"
      className="flex flex-col gap-3"
    >
      <h2 id="create-team-heading" className="title">
        Créer une équipe
      </h2>
      <p>Tu en deviens le capitaine : tu invites les autres joueurs.</p>
      <form
        id={form.id}
        noValidate
        className="oc-card gap-4"
        onSubmit={form.onSubmit(async (values) => {
          const team = await api.post<TeamRoster>("/me/teams", {
            name: values.name,
            ...(values.tag.trim() ? { tag: values.tag } : {}),
          });
          router.push(routes.me.team(team.id));
          return "Ton équipe est créée.";
        })}
      >
        <FormField label={labels.name} error={form.fieldErrors.name}>
          {(props) => (
            <input {...props} name="name" required className={controlClass} />
          )}
        </FormField>
        <FormField
          label={labels.tag}
          hint="Quelques lettres affichées à côté du nom, 8 au plus."
          optional
          error={form.fieldErrors.tag}
        >
          {(props) => <input {...props} name="tag" className={controlClass} />}
        </FormField>
        {form.formError && (
          <ErrorMessage announce={false}>{form.formError}</ErrorMessage>
        )}
        <button
          type="submit"
          disabled={form.pending}
          className={`${primaryButtonClass} self-start`}
        >
          {form.pending ? "Création…" : "Créer l'équipe"}
        </button>
      </form>
    </section>
  );
}
