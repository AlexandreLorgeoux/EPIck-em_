"use client";

import { useId, useState } from "react";
import { api } from "@/lib/api/client";
import { isApiError } from "@/lib/api/errors";
import type { Bracket } from "@/lib/api/models";
import { explainMessage } from "@/lib/forms/explain";
import {
  isFfa,
  nextRound,
  totalRounds,
} from "@/components/bracket/bracket-text";
import { ErrorMessage } from "@/components/messages";
import { primaryButtonClass } from "@/components/styles";

// Swiss: "Ronde 2 générée : 4 matchs. Exempt : Charlie."
// FFA: "Manche 2 générée : 2 lobbies. Éliminées : Delta, Echo."
export function pairedText(bracket: Bracket) {
  const last = bracket.rounds.at(-1)!;
  const count = last.matches.length;
  const out = (bracket.groups[0]?.rests ?? [])
    .filter((r) => r.round === last.round)
    .map((r) => r.team?.name);
  if (isFfa(bracket)) {
    // Who did not play the round before was cut earlier
    const before = new Set(
      bracket.groups[0]?.rests
        .filter((r) => r.round === last.round - 1)
        .map((r) => r.team?.name),
    );
    const cut = out.filter((name) => !before.has(name));
    return (
      `Manche ${last.round} générée : ${count} ${count > 1 ? "lobbies" : "lobby"}.` +
      (cut.length ? ` Éliminées : ${cut.join(", ")}.` : "")
    );
  }
  return (
    `Ronde ${last.round} générée : ${count} match${count > 1 ? "s" : ""}.` +
    (out.length ? ` Exempt : ${out[0]}.` : "")
  );
}

/**
 * Swiss or FFA: makes the next round from the standings, once every match
 * of the current one is played. Nothing to show once every round is made.
 */
export function NextRound({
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
  const next = nextRound(bracket);
  if (!next) return null;
  const ffa = isFfa(bracket);
  const name = ffa ? "manche" : "ronde";
  const cut = bracket.stage.ffa?.cuts.find(
    (c) => c.afterRound === next.round - 1,
  );

  async function pair() {
    setPending(true);
    setError("");
    try {
      onPaired(await api.post<Bracket>(`/tournaments/${id}/bracket/rounds`));
    } catch (caught) {
      setError(
        isApiError(caught)
          ? explainMessage(caught.message)
          : `La ${name} n'a pas pu être générée. Réessaie dans un instant.`,
      );
    } finally {
      setPending(false);
    }
  }

  const left = ffa
    ? `${next.left} ${next.left > 1 ? "lobbies" : "lobby"}`
    : `${next.left} match${next.left > 1 ? "s" : ""}`;
  return (
    <section
      aria-labelledby={headingId}
      className="oc-card flex flex-col gap-3"
    >
      <h2 id={headingId} className="heading">
        {ffa ? "Manche" : "Ronde"} {next.round} sur {totalRounds(bracket)}
      </h2>
      {next.left ? (
        <p>
          À générer quand la {name} {next.round - 1} sera terminée : encore{" "}
          {left} à jouer.
        </p>
      ) : (
        <>
          <p>
            La {name} {next.round - 1} est terminée.{" "}
            {ffa
              ? `Les lobbies seront composés selon le classement${cut ? `, avec les ${cut.keep} premières équipes seulement` : ""}.`
              : "Les équipes seront appariées selon le classement : même nombre de victoires, sans revanche."}
          </p>
          {error && <ErrorMessage>{error}</ErrorMessage>}
          <button
            type="button"
            className={`${primaryButtonClass} self-start`}
            disabled={pending}
            onClick={pair}
          >
            Générer la {name} {next.round}
          </button>
        </>
      )}
    </section>
  );
}
