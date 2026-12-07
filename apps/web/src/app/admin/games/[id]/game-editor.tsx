"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ConfirmAction } from "@/components/confirm-action";
import { ErrorMessage } from "@/components/messages";
import { buttonClass } from "@/components/styles";
import { useToast } from "@/components/toast/toast-provider";
import { api } from "@/lib/api/client";
import { isApiError } from "@/lib/api/errors";
import type { Game, GameStat } from "@/lib/api/models";
import { explainMessage } from "@/lib/forms/explain";
import { kindLabel, scopeLabel, typeLabel } from "@/lib/games";
import { routes } from "@/lib/routes";
import { GameForm, gameBody } from "../game-form";
import { StatForm } from "./stat-form";

/**
 * One game: what it is, the statistics its results record, and its
 * deletion. A statistic results use cannot be deleted, only hidden, so
 * past results keep their meaning.
 */
export function GameEditor({ id }: { id: string }) {
  const router = useRouter();
  const toast = useToast();
  const [game, setGame] = useState<Game | null>(null);
  const [loadError, setLoadError] = useState("");
  const [pending, setPending] = useState(false);
  // The statistic being edited, in place of its line
  const [editing, setEditing] = useState<string | null>(null);
  // Bumped after a statistic is added, to empty the form
  const [added, setAdded] = useState(0);
  // Where focus goes after an edit closes or a statistic disappears
  const statsHeading = useRef<HTMLHeadingElement>(null);
  const editButtons = useRef(new Map<string, HTMLButtonElement>());
  const focusAfter = useRef<string | null>(null);

  useEffect(() => {
    api
      .get<Game>(`/games/${id}`)
      .then(setGame)
      .catch((caught: unknown) =>
        setLoadError(
          isApiError(caught)
            ? caught.status === 404
              ? "Ce jeu n'existe pas ou a été supprimé."
              : explainMessage(caught.message)
            : "Impossible de charger le jeu. Réessaie dans un instant.",
        ),
      );
  }, [id]);

  useEffect(() => {
    const target = focusAfter.current;
    if (editing || target === null) return;
    focusAfter.current = null;
    (editButtons.current.get(target) ?? statsHeading.current)?.focus();
  }, [editing, game]);

  // Runs one change, and says in a toast what happened or what went wrong
  async function run(action: () => Promise<string>) {
    setPending(true);
    try {
      toast.success(await action());
    } catch (caught) {
      toast.apiError(caught);
    } finally {
      setPending(false);
    }
  }

  const closeEdit = (statId: string) => {
    focusAfter.current = statId;
    setEditing(null);
  };

  const setHidden = (stat: GameStat, hidden: boolean) =>
    run(async () => {
      setGame(
        await api.patch<Game>(`/games/${id}/stats/${stat.id}`, { hidden }),
      );
      return hidden
        ? `${stat.name} est masquée : elle n'est plus demandée avec les résultats.`
        : `${stat.name} est de nouveau demandée avec les résultats.`;
    });

  const removeStat = (stat: GameStat) =>
    run(async () => {
      setGame(await api.delete<Game>(`/games/${id}/stats/${stat.id}`));
      focusAfter.current = "";
      return `${stat.name} supprimée.`;
    });

  const remove = () =>
    run(async () => {
      await api.delete(`/games/${id}`);
      router.push(routes.admin.games);
      return `Jeu ${game?.name} supprimé.`;
    });

  if (loadError) {
    return (
      <div className="mx-auto flex max-w-3xl flex-col gap-4 px-4 py-12">
        <ErrorMessage>{loadError}</ErrorMessage>
        <Link
          href={routes.admin.games}
          className="underline underline-offset-4"
        >
          Retour aux jeux
        </Link>
      </div>
    );
  }
  if (!game) {
    return (
      <p role="status" className="px-4 py-12 text-center">
        Chargement du jeu…
      </p>
    );
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-10 px-4 py-12">
      <Link href={routes.admin.games} className="underline underline-offset-4">
        Retour aux jeux
      </Link>
      <div className="flex flex-wrap items-center gap-4">
        {game.logoUrl && (
          // An image hosted elsewhere, of any size: next/image would need
          // every host listed in the config
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={game.logoUrl}
            alt=""
            width={48}
            height={48}
            className="size-12 rounded object-contain"
          />
        )}
        <div>
          <h1 className="display">{game.name}</h1>
          <p className="text-ink-soft">
            {kindLabel(game.kind)} ·{" "}
            {game.tournaments === 0
              ? "aucun tournoi"
              : `${game.tournaments} tournoi${game.tournaments > 1 ? "s" : ""}`}
          </p>
        </div>
      </div>

      <section
        aria-labelledby="identity-heading"
        className="flex flex-col gap-4"
      >
        <h2 id="identity-heading" className="title">
          Description
        </h2>
        <GameForm
          // A new key resets the fields to the saved values
          key={`${game.name}|${game.kind}|${game.description}|${game.logoUrl}`}
          game={game}
          submitLabel="Enregistrer"
          onSubmit={async (values) => {
            setGame(await api.patch<Game>(`/games/${id}`, gameBody(values)));
            return "Jeu enregistré.";
          }}
        />
      </section>

      <section aria-labelledby="stats-heading" className="flex flex-col gap-4">
        <h2
          id="stats-heading"
          ref={statsHeading}
          tabIndex={-1}
          className="title"
        >
          Statistiques ({game.stats.length})
        </h2>
        <p>
          Demandées pour chaque manche quand un admin saisit un résultat, dans
          cet ordre. Toutes sont facultatives à la saisie.
        </p>
        {game.stats.length === 0 ? (
          <p>Aucune statistique : les résultats n&apos;ont que le score.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {game.stats.map((stat) => (
              <li key={stat.id} className="oc-card">
                {editing === stat.id ? (
                  <>
                    <h3 className="heading">Modifier {stat.name}</h3>
                    <StatForm
                      stat={stat}
                      submitLabel="Enregistrer la statistique"
                      onCancel={() => closeEdit(stat.id)}
                      onSubmit={async (body) => {
                        setGame(
                          await api.patch<Game>(
                            `/games/${id}/stats/${stat.id}`,
                            body,
                          ),
                        );
                        closeEdit(stat.id);
                        return `${body.name.trim()} enregistrée.`;
                      }}
                    />
                  </>
                ) : (
                  <StatLine
                    stat={stat}
                    pending={pending}
                    editRef={(button) => {
                      if (button) editButtons.current.set(stat.id, button);
                      else editButtons.current.delete(stat.id);
                    }}
                    onEdit={() => setEditing(stat.id)}
                    onHide={(hidden) => setHidden(stat, hidden)}
                    onDelete={() => removeStat(stat)}
                  />
                )}
              </li>
            ))}
          </ul>
        )}

        <div className="oc-card">
          <h3 className="heading">Ajouter une statistique</h3>
          <StatForm
            key={added}
            submitLabel="Ajouter la statistique"
            onSubmit={async (body) => {
              setGame(await api.post<Game>(`/games/${id}/stats`, body));
              setAdded((n) => n + 1);
              return `${body.name.trim()} ajoutée.`;
            }}
          />
        </div>
      </section>

      <section aria-labelledby="delete-heading" className="flex flex-col gap-4">
        <h2 id="delete-heading" className="title">
          Supprimer le jeu
        </h2>
        <ConfirmAction
          label="Supprimer le jeu"
          question={`Supprimer ${game.name} ?`}
          confirmLabel="Supprimer définitivement"
          disabled={pending}
          onConfirm={remove}
        >
          <p>
            Ses statistiques sont supprimées avec lui. Un jeu qui a des tournois
            ne peut pas être supprimé.
          </p>
        </ConfirmAction>
      </section>
    </div>
  );
}

function StatLine({
  stat,
  pending,
  editRef,
  onEdit,
  onHide,
  onDelete,
}: {
  stat: GameStat;
  pending: boolean;
  editRef: (button: HTMLButtonElement | null) => void;
  onEdit: () => void;
  onHide: (hidden: boolean) => void;
  onDelete: () => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      <div>
        <h3 className="heading">
          {stat.name}
          {stat.hidden && <span className="font-normal"> (masquée)</span>}
        </h3>
        <p>
          {typeLabel(stat.type)} · {scopeLabel(stat.scope)}
          {stat.inUse && " · utilisée par des résultats"}
        </p>
        {stat.type === "choice" && (
          <p className="text-ink-soft">Valeurs : {stat.options.join(", ")}</p>
        )}
      </div>
      <div className="flex flex-wrap gap-3">
        <button
          ref={editRef}
          type="button"
          className={buttonClass}
          disabled={pending}
          aria-label={`Modifier ${stat.name}`}
          onClick={onEdit}
        >
          Modifier
        </button>
        <button
          type="button"
          className={buttonClass}
          disabled={pending}
          aria-label={`${stat.hidden ? "Afficher" : "Masquer"} ${stat.name}`}
          onClick={() => onHide(!stat.hidden)}
        >
          {stat.hidden ? "Afficher" : "Masquer"}
        </button>
        {stat.inUse ? (
          <p className="text-ink-soft self-center">
            Utilisée par des résultats : elle peut être masquée, pas supprimée.
          </p>
        ) : (
          <button
            type="button"
            className={buttonClass}
            disabled={pending}
            aria-label={`Supprimer ${stat.name}`}
            onClick={onDelete}
          >
            Supprimer
          </button>
        )}
      </div>
    </div>
  );
}
