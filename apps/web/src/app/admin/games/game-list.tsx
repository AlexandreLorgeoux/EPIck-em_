"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ErrorMessage } from "@/components/messages";
import { api } from "@/lib/api/client";
import { isApiError } from "@/lib/api/errors";
import type { GameSummary } from "@/lib/api/models";
import { explainMessage } from "@/lib/forms/explain";
import { kindLabel } from "@/lib/games";
import { routes } from "@/lib/routes";

// Every game, with what it records and where it is played
export function GameList() {
  const [games, setGames] = useState<GameSummary[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api
      .get<GameSummary[]>("/games")
      .then(setGames)
      .catch((caught: unknown) =>
        setError(
          isApiError(caught)
            ? explainMessage(caught.message)
            : "Impossible de charger les jeux. Réessaie dans un instant.",
        ),
      );
  }, []);

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-12">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="display">Jeux</h1>
        <Link href={routes.admin.newGame} className="oc-btn oc-btn--primary">
          Ajouter un jeu
        </Link>
      </div>
      <p className="text-ink-soft">
        Chaque jeu choisit les statistiques saisies avec les résultats de ses
        matchs : carte jouée, éliminations, MVP…
      </p>

      {error && <ErrorMessage>{error}</ErrorMessage>}
      {!error && !games && <p role="status">Chargement des jeux…</p>}
      {games?.length === 0 && (
        <p>
          Aucun jeu pour l&apos;instant. Ajoute le premier, ou crée un tournoi :
          son jeu est ajouté ici.
        </p>
      )}

      {!!games?.length && (
        <div
          role="region"
          aria-label="Tableau des jeux"
          tabIndex={0}
          className="overflow-x-auto"
        >
          <table className="oc-table">
            <thead>
              <tr>
                <th scope="col">Nom</th>
                <th scope="col">Type</th>
                <th scope="col">Statistiques</th>
                <th scope="col">Tournois</th>
              </tr>
            </thead>
            <tbody>
              {games.map((game) => (
                <tr key={game.id}>
                  <th scope="row" className="font-normal">
                    <Link
                      href={routes.admin.game(game.id)}
                      className="font-bold underline underline-offset-4"
                    >
                      {game.name}
                    </Link>
                  </th>
                  <td>{kindLabel(game.kind)}</td>
                  <td className="tabular">{game.stats}</td>
                  <td className="tabular">{game.tournaments}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
