"use client";

import { useState } from "react";
import { FormField, controlClass } from "@/components/form-field";
import { ErrorMessage } from "@/components/messages";
import { buttonClass, primaryButtonClass } from "@/components/styles";
import { useToast } from "@/components/toast/toast-provider";
import { api } from "@/lib/api/client";
import type { TeamSearchResult } from "@/lib/api/models";
import { useApiForm } from "@/lib/forms/use-api-form";

const labels = { search: "Nom ou tag de l'équipe" };

// Looks a team up and asks its captain to let the player in
export function TeamSearch({ onRequested }: { onRequested: () => void }) {
  const form = useApiForm(labels);
  const toast = useToast();
  const [results, setResults] = useState<TeamSearchResult[] | null>(null);
  const [asked, setAsked] = useState("");

  async function ask(team: TeamSearchResult) {
    try {
      await api.post("/me/join-requests", { teamId: team.id });
      setResults(
        (list) =>
          list?.map((t) =>
            t.id === team.id ? { ...t, requested: true } : t,
          ) ?? null,
      );
      toast.success(`Demande envoyée à ${team.name}.`);
      onRequested();
    } catch (caught) {
      toast.apiError(caught);
    }
  }

  return (
    <section aria-labelledby="search-heading" className="flex flex-col gap-3">
      <h2 id="search-heading" className="title">
        Rejoindre une équipe
      </h2>
      <p>
        Cherche une équipe et demande à la rejoindre : son capitaine te répond
        ici. Si tu as un lien d&apos;invitation, ouvre-le simplement.
      </p>
      <form
        id={form.id}
        noValidate
        role="search"
        className="oc-card gap-4"
        onSubmit={form.onSubmit(async (values) => {
          const search = values.search.trim();
          setAsked(search);
          setResults(
            search.length < 2
              ? []
              : await api.get<TeamSearchResult[]>("/me/team-search", {
                  query: { search },
                }),
          );
        })}
      >
        <FormField
          label={labels.search}
          hint="Au moins 2 caractères."
          error={form.fieldErrors.search}
        >
          {(props) => (
            <input
              {...props}
              type="search"
              name="search"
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
          {form.pending ? "Recherche…" : "Chercher"}
        </button>
      </form>
      {/* Always in the page, so the result count is announced */}
      <div role="status">
        {results && (
          <p>
            {results.length
              ? `${results.length} équipe${results.length > 1 ? "s" : ""} trouvée${results.length > 1 ? "s" : ""}.`
              : asked.length < 2
                ? "Saisis au moins 2 caractères pour chercher."
                : `Aucune équipe ne correspond à « ${asked} ».`}
          </p>
        )}
      </div>
      {!!results?.length && (
        <ul className="grid gap-4 sm:grid-cols-2">
          {results.map((team) => (
            <li key={team.id} className="oc-card gap-2">
              <h3 className="title break-words [overflow-wrap:anywhere]">
                {team.name}
                {team.tag && (
                  <span className="text-ink-soft"> [{team.tag}]</span>
                )}
              </h3>
              <p className="text-ink-soft">
                {team.captain
                  ? `Capitaine : ${team.captain} · `
                  : "Sans capitaine · "}
                {team.members} membre{team.members > 1 ? "s" : ""}
              </p>
              {team.requested ? (
                <p className="font-bold">Demande envoyée</p>
              ) : (
                <button
                  type="button"
                  className={`${buttonClass} self-start`}
                  onClick={() => ask(team)}
                >
                  Demander à rejoindre
                  <span className="sr-only"> {team.name}</span>
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
