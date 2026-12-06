"use client";

import { useId, useState } from "react";
import { api } from "@/lib/api/client";
import { isApiError } from "@/lib/api/errors";
import type { Bracket } from "@/lib/api/models";
import { explainMessage } from "@/lib/forms/explain";
import { nextSwissRound } from "@/components/bracket/bracket-text";
import { ErrorMessage } from "@/components/messages";
import { primaryButtonClass } from "@/components/styles";

// "Ronde 2 générée : 4 matchs. Exempt : Charlie."
export function pairedText(bracket: Bracket) {
  const last = bracket.rounds.at(-1)!;
  const count = last.matches.length;
  const bye = bracket.groups[0]?.rests.find((r) => r.round === last.round);
  return (
    `Ronde ${last.round} générée : ${count} match${count > 1 ? "s" : ""}.` +
    (bye ? ` Exempt : ${bye.team?.name}.` : "")
  );
}

/**
 * Swiss: pairs the next round from the standings, once every match of the
 * current one is played. Nothing to show once every round is paired.
 */
export function SwissNextRound({
  id,
  bracket,
  onPaired,
}: {
  id: string;
  bracket: Bracket;
  onPaired: (next: Bracket) => void;
}) {
  const headingId = useId();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const next = nextSwissRound(bracket);
  if (!next) return null;

  async function pair() {
    setPending(true);
    setError("");
    try {
      onPaired(await api.post<Bracket>(`/tournaments/${id}/bracket/rounds`));
    } catch (caught) {
      setError(
        isApiError(caught)
          ? explainMessage(caught.message)
          : "La ronde n'a pas pu être générée. Réessaie dans un instant.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <section
      aria-labelledby={headingId}
      className="oc-card flex flex-col gap-3"
    >
      <h2 id={headingId} className="heading">
        Ronde {next.round} sur {bracket.stage.swissRounds}
      </h2>
      {next.left ? (
        <p>
          À générer quand la ronde {next.round - 1} sera terminée : encore{" "}
          {next.left} match{next.left > 1 ? "s" : ""} à jouer.
        </p>
      ) : (
        <>
          <p>
            La ronde {next.round - 1} est terminée. Les équipes seront appariées
            selon le classement : même nombre de victoires, sans revanche.
          </p>
          {error && <ErrorMessage>{error}</ErrorMessage>}
          <button
            type="button"
            className={`${primaryButtonClass} self-start`}
            disabled={pending}
            onClick={pair}
          >
            Générer la ronde {next.round}
          </button>
        </>
      )}
    </section>
  );
}
