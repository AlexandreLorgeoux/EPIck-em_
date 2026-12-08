"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ErrorMessage } from "@/components/messages";
import { pointsText } from "@/components/predictions/prediction-text";
import { buttonClass } from "@/components/styles";
import { apiErrorMessage } from "@/components/toast/api-error-message";
import { api } from "@/lib/api/client";
import type { OverallLeaderboard } from "@/lib/api/models";
import { useAuth } from "@/lib/auth/auth-provider";
import { loginPath } from "@/lib/auth/return-path";
import { routes } from "@/lib/routes";
import { PageButton, Row } from "./leaderboard-board";
import { rankText } from "./leaderboard-text";

const PAGE_SIZE = 20;

// The ranking across every public tournament: the sum of everyone's points
export function OverallBoard() {
  const { user, loading } = useAuth();
  const userId = user?.id;
  const [page, setPage] = useState(1);
  const [board, setBoard] = useState<OverallLeaderboard | null>(null);
  const [error, setError] = useState("");
  const headingRef = useRef<HTMLHeadingElement>(null);
  // The last call wins: an older answer never replaces a newer one
  const running = useRef<AbortController>(undefined);

  const read = useCallback(async () => {
    running.current?.abort();
    const controller = new AbortController();
    running.current = controller;
    try {
      const next = await api.get<OverallLeaderboard>("/leaderboard", {
        query: { page, pageSize: PAGE_SIZE },
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setBoard(next);
      setError("");
    } catch (caught) {
      if (controller.signal.aborted) return;
      setError(
        apiErrorMessage(
          caught,
          "Impossible de charger le classement. Réessaie dans un instant.",
        ),
      );
    }
  }, [page]);

  useEffect(() => {
    if (loading) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- set after the call
    read();
    return () => running.current?.abort();
    // userId: signing in or out changes `me`
  }, [read, loading, userId]);

  const pages = board ? Math.max(1, Math.ceil(board.total / PAGE_SIZE)) : 1;
  const me = board?.me;
  const meOnPage = board?.entries.some((e) => e.user.id === me?.user.id);

  return (
    <section aria-labelledby="ranking" className="flex flex-col gap-4">
      <h2 id="ranking" ref={headingRef} tabIndex={-1} className="title">
        Classement général
      </h2>
      <p className="text-ink-soft">
        Les points de tous les tournois publics, additionnés.
      </p>

      {/* My place first, so nobody scrolls to find it */}
      {me && (
        <p className="oc-card font-bold">
          Tu es {rankText(me.rank)} sur {board.total} avec{" "}
          {pointsText(me.points)}.
        </p>
      )}
      {!loading && !user && (
        <p>
          <Link
            href={loginPath(routes.leaderboards)}
            className="underline underline-offset-4"
          >
            Connecte-toi
          </Link>{" "}
          pour voir ta place.
        </p>
      )}

      {error && (
        <>
          <ErrorMessage>{error}</ErrorMessage>
          <button
            type="button"
            className={`${buttonClass} self-start`}
            onClick={() => {
              // This button goes away: focus what stays
              headingRef.current?.focus();
              setError("");
              read();
            }}
          >
            Réessayer
          </button>
        </>
      )}
      {!error && !board && <p role="status">Chargement du classement…</p>}
      {board?.total === 0 && <p>Personne n&apos;a encore fait de pronostic.</p>}

      {board && board.total > 0 && (
        <>
          <table className="oc-table max-sm:[&_td]:px-1 max-sm:[&_th]:px-1">
            <caption>
              {board.total} participant{board.total > 1 ? "s" : ""}, du plus au
              moins de points
            </caption>
            <thead>
              <tr>
                <th scope="col">Rang</th>
                <th scope="col">Participant</th>
                <th scope="col">Points</th>
                <th scope="col">Bons pronostics</th>
              </tr>
            </thead>
            <tbody>
              {/* My row on top when it is not on this page */}
              {me && !meOnPage && <Row entry={me} mine />}
              {board.entries.map((entry) => (
                <Row
                  key={entry.user.id}
                  entry={entry}
                  mine={entry.user.id === me?.user.id}
                />
              ))}
            </tbody>
          </table>

          {pages > 1 && (
            <nav
              aria-label="Pages du classement"
              className="flex flex-wrap items-center gap-3"
            >
              <PageButton
                label="Page précédente"
                disabled={page <= 1}
                onClick={() => setPage(page - 1)}
              />
              <p role="status">
                Page {board.page} sur {pages}
              </p>
              <PageButton
                label="Page suivante"
                disabled={page >= pages}
                onClick={() => setPage(page + 1)}
              />
            </nav>
          )}
        </>
      )}
    </section>
  );
}
