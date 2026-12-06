"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { rankText } from "@/components/leaderboard/leaderboard-text";
import { ErrorMessage } from "@/components/messages";
import { pointsText } from "@/components/predictions/prediction-text";
import { buttonClass } from "@/components/styles";
import { apiErrorMessage } from "@/components/toast/api-error-message";
import { api } from "@/lib/api/client";
import type { Leaderboard, Prediction } from "@/lib/api/models";
import { routes } from "@/lib/routes";

interface MyTournament {
  id: string;
  slug: string;
  name: string;
  predictions: number;
  points: number;
  // Null when the ranking could not be read
  rank: number | null;
  total: number | null;
}

// My predictions, one entry per tournament, in the order first predicted
function byTournament(predictions: Prediction[]) {
  const found = new Map<string, Omit<MyTournament, "rank" | "total">>();
  for (const { tournament, points } of predictions) {
    const known = found.get(tournament.id);
    if (known) {
      known.predictions += 1;
      known.points += points;
    } else found.set(tournament.id, { ...tournament, predictions: 1, points });
  }
  return [...found.values()];
}

// Every tournament the user predicted in, with their place in each
export function MyTournaments() {
  const [list, setList] = useState<MyTournament[] | null>(null);
  const [error, setError] = useState("");
  const boxRef = useRef<HTMLDivElement>(null);

  const read = useCallback(async (signal: AbortSignal) => {
    try {
      const predictions = await api.get<Prediction[]>("/me/predictions", {
        signal,
      });
      const tournaments = await Promise.all(
        byTournament(predictions).map(async (t) => {
          // One row is enough: the API adds mine, wherever it is
          const board = await api
            .get<Leaderboard>(`/tournaments/${t.id}/leaderboard`, {
              query: { page: 1, pageSize: 1 },
              signal,
            })
            .catch(() => null);
          return {
            ...t,
            rank: board?.me?.rank ?? null,
            total: board?.total ?? null,
          };
        }),
      );
      if (signal.aborted) return;
      setList(tournaments);
      setError("");
    } catch (caught) {
      if (signal.aborted) return;
      setError(
        apiErrorMessage(
          caught,
          "Impossible de charger tes tournois. Réessaie dans un instant.",
        ),
      );
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- set after the calls
    read(controller.signal);
    return () => controller.abort();
  }, [read]);

  // Always there: focus lands here when the retry button goes away
  return (
    <div ref={boxRef} tabIndex={-1} className="flex flex-col gap-3">
      {content()}
    </div>
  );

  function content() {
    if (error) {
      return (
        <>
          <ErrorMessage>{error}</ErrorMessage>
          <button
            type="button"
            className={`${buttonClass} self-start`}
            onClick={() => {
              boxRef.current?.focus();
              setError("");
              read(new AbortController().signal);
            }}
          >
            Réessayer
          </button>
        </>
      );
    }
    if (!list) {
      return <p role="status">Chargement de tes tournois…</p>;
    }
    if (!list.length) {
      return (
        <p>
          Tu n&apos;as encore pronostiqué dans aucun tournoi.{" "}
          <Link
            href={routes.tournaments}
            className="underline underline-offset-4"
          >
            Choisis un tournoi
          </Link>{" "}
          pour faire ton premier pronostic.
        </p>
      );
    }
    return (
      <ul className="grid gap-4 sm:grid-cols-2">
        {list.map((t) => (
          <li key={t.id} className="oc-card gap-2">
            <h2 className="title break-words [overflow-wrap:anywhere]">
              <Link
                href={routes.tournament(t.slug)}
                className="underline-offset-4 hover:underline"
              >
                {t.name}
              </Link>
            </h2>
            <p className="font-bold">
              {t.rank !== null && t.total !== null
                ? `${rankText(t.rank)} sur ${t.total}`
                : "Place indisponible pour l'instant"}
            </p>
            <p className="text-ink-soft">
              {pointsText(t.points)} · {t.predictions} pronostic
              {t.predictions > 1 ? "s" : ""}
            </p>
            <Link
              href={routes.leaderboard(t.slug)}
              className="underline underline-offset-4"
            >
              Voir le classement
              <span className="sr-only"> de {t.name}</span>
            </Link>
          </li>
        ))}
      </ul>
    );
  }
}
