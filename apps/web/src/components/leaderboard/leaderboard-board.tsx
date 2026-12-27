"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { ErrorMessage } from "@/components/messages";
import { LiveStatus } from "@/components/live/live-status";
import { buttonClass } from "@/components/styles";
import { apiErrorMessage } from "@/components/toast/api-error-message";
import { api } from "@/lib/api/client";
import type { Leaderboard, LeaderboardEntry } from "@/lib/api/models";
import { useAuth } from "@/lib/auth/auth-provider";
import { loginPath } from "@/lib/auth/return-path";
import { useAnnouncer } from "@/lib/live/use-announcer";
import { useTournamentStream } from "@/lib/live/use-tournament-stream";
import { canMove, useMotion, whenSeen } from "@/lib/motion";
import { routes } from "@/lib/routes";
import {
  readSeenPlace,
  writeSeenPlace,
  type SeenPlace,
} from "@/lib/seen-results";
import {
  announceLeaderboard,
  myPlaceText,
  placesText,
} from "./leaderboard-text";

const PAGE_SIZE = 20;

// Where each participant's row is in the table, by user id
const rowTops = (table: HTMLTableElement | null) =>
  new Map(
    [...(table?.rows ?? [])].map((row) => [row.dataset.user, row.offsetTop]),
  );

/**
 * The ranking of a tournament, kept up to date by its live events. On a
 * live change the rows slide from their old place to the new one. When it
 * opens, the user climbs from the place they last saw on this device.
 */
export function LeaderboardBoard({
  tournamentId,
  slug,
}: {
  tournamentId: string;
  slug: string;
}) {
  const { user, loading } = useAuth();
  const userId = user?.id;
  const [page, setPage] = useState(1);
  const [board, setBoard] = useState<Leaderboard | null>(null);
  const [error, setError] = useState("");
  const { message, announce } = useAnnouncer();
  const headingRef = useRef<HTMLHeadingElement>(null);
  // The last call wins: an older answer never replaces a newer one
  const running = useRef<AbortController>(undefined);
  // What was last read, and what listeners were last told about
  const latest = useRef<Leaderboard | null>(null);
  const said = useRef<Leaderboard | null>(null);
  // The place last seen, when the ranking was opened
  const [opened, setOpened] = useState<SeenPlace | null>(null);
  // Places gained since, or at the last live change of the user's rank
  const [gained, setGained] = useState(0);
  const motion = useMotion();
  const tableRef = useRef<HTMLTableElement>(null);
  // The rows before a live change, until they are moved
  const tops = useRef<ReturnType<typeof rowTops>>(undefined);

  // live: a change pushed by the server, announced; otherwise the user
  // opened a page of the ranking
  const read = useCallback(
    async (live: boolean) => {
      running.current?.abort();
      const controller = new AbortController();
      running.current = controller;
      try {
        const next = await api.get<Leaderboard>(
          `/tournaments/${tournamentId}/leaderboard`,
          {
            query: { page, pageSize: PAGE_SIZE },
            signal: controller.signal,
          },
        );
        if (controller.signal.aborted) return;
        const { me } = next;
        const place =
          !live && me ? readSeenPlace(me.user.id, tournamentId) : null;
        if (me) writeSeenPlace(me.user.id, tournamentId, me);
        const from = live ? latest.current?.me?.rank : place?.rank;
        if (!live) setOpened(place);
        if (from && me && from !== me.rank)
          setGained(Math.max(0, from - me.rank));
        else if (!live) setGained(0);
        tops.current = live ? rowTops(tableRef.current) : undefined;
        setBoard(next);
        setError("");
        latest.current = next;
        if (!live || !said.current) said.current = next;
        else
          announce(() => {
            const text = announceLeaderboard(said.current!, latest.current!);
            said.current = latest.current;
            return text;
          });
      } catch (caught) {
        if (controller.signal.aborted) return;
        // A failed live update keeps the ranking on screen until the next
        if (!live || !latest.current)
          setError(
            apiErrorMessage(
              caught,
              "Impossible de charger le classement. Réessaie dans un instant.",
            ),
          );
        throw caught;
      }
    },
    [tournamentId, page, announce],
  );

  useEffect(() => {
    if (loading) return;
    // Shown on screen, or tried again by the user or the stream
    // eslint-disable-next-line react-hooks/set-state-in-effect -- set after the calls
    read(false).catch(() => {});
    return () => running.current?.abort();
    // userId: signing in or out changes `me`
  }, [read, loading, userId]);

  useLayoutEffect(() => {
    const before = tops.current;
    tops.current = undefined;
    if (!before) return;
    const moves = [...(tableRef.current?.rows ?? [])].flatMap((row) => {
      const top = before.get(row.dataset.user);
      return row.dataset.user && top !== undefined && top !== row.offsetTop
        ? [{ row, offset: top - row.offsetTop }]
        : [];
    });
    // The same ranking again: what is moving goes on
    if (!moves.length) return;
    motion.stop();
    for (const { row, offset } of moves)
      motion.slide(row, offset, row.ariaCurrent === "true");
  }, [board, motion]);

  // Just opened: the user's row climbs over those it passed
  useLayoutEffect(() => {
    if (!opened) return;
    const rows = [...(tableRef.current?.tBodies[0].rows ?? [])];
    const index = rows.findIndex((row) => row.ariaCurrent === "true");
    const mine = rows[index];
    const rank = latest.current?.me?.rank;
    if (!mine || !rank || opened.rank <= rank) return;
    const passed = rows.slice(index + 1, index + 1 + opened.rank - rank);
    const last = passed.at(-1);
    if (!last) return;
    const offset =
      last.offsetTop + last.offsetHeight - mine.offsetHeight - mine.offsetTop;
    return whenSeen(mine, () => {
      motion.stop();
      motion.slide(mine, offset, true);
      for (const row of passed) motion.slide(row, -mine.offsetHeight, false);
    });
  }, [opened, motion]);

  const status = useTournamentStream(
    tournamentId,
    useCallback(() => read(true), [read]),
  );

  const pages = board ? Math.max(1, Math.ceil(board.total / PAGE_SIZE)) : 1;
  const me = board?.me;
  const meOnPage = board?.entries.some((e) => e.user.id === me?.user.id);

  return (
    <section aria-labelledby="ranking" className="flex flex-col gap-4">
      <h2 id="ranking" ref={headingRef} tabIndex={-1} className="title">
        Classement
      </h2>
      <LiveStatus status={status} announcement={message} />

      {!loading && !user && (
        <p>
          <Link
            href={loginPath(routes.leaderboard(slug))}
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
              read(false).catch(() => {});
            }}
          >
            Réessayer
          </button>
        </>
      )}
      {!error && !board && <p role="status">Chargement du classement…</p>}
      {board?.total === 0 && (
        <p>Personne n&apos;a encore fait de pronostic sur ce tournoi.</p>
      )}

      {board && board.total > 0 && (
        <>
          {/* My row is in the table footer: say my place in words first */}
          {me && !meOnPage && (
            <p className="font-bold">{myPlaceText(me, board.total)}</p>
          )}
          <table
            ref={tableRef}
            className="oc-table max-sm:[&_td]:px-1 max-sm:[&_th]:px-1"
          >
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
              {board.entries.map((entry) => (
                <Row
                  key={entry.user.id}
                  entry={entry}
                  mine={entry.user.id === me?.user.id}
                  gained={gained}
                  pointsBefore={opened?.points}
                />
              ))}
            </tbody>
            {me && !meOnPage && (
              <tfoot>
                <Row
                  entry={me}
                  mine
                  gained={gained}
                  pointsBefore={opened?.points}
                />
              </tfoot>
            )}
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

// My row: a word, a thick border and a background, never the color alone
export function Row({
  entry,
  mine,
  gained = 0,
  pointsBefore,
}: {
  entry: LeaderboardEntry;
  mine: boolean;
  // Places I just gained
  gained?: number;
  // My points when I last saw them
  pointsBefore?: number;
}) {
  return (
    <tr
      aria-current={mine ? "true" : undefined}
      data-user={entry.user.id}
      // Over the rows it passes when it moves
      className={mine ? "relative z-10 bg-surface-strong font-bold" : undefined}
    >
      <td className={`tabular ${mine ? "border-l-4 border-l-brand" : ""}`}>
        {entry.rank}
      </td>
      <th scope="row" className="break-words text-ink [overflow-wrap:anywhere]">
        {entry.user.displayName}
        {mine && " (toi)"}
        {mine && gained > 0 && (
          <span className="block text-brand">
            <span aria-hidden="true">▲ </span>
            {placesText(gained)}
          </span>
        )}
      </th>
      <td className="tabular">
        {mine ? (
          <CountedPoints value={entry.points} from={pointsBefore} />
        ) : (
          entry.points
        )}
      </td>
      <td className="tabular">
        {entry.correctPicks} sur {entry.predictions}
      </td>
    </tr>
  );
}

const COUNT_MS = 600;

// My points, counting up to a new total. A screen reader only ever finds
// the total.
function CountedPoints({ value, from }: { value: number; from?: number }) {
  const [counted, setCounted] = useState<number | null>(null);
  const before = useRef(from ?? value);

  useLayoutEffect(() => {
    const start = before.current;
    before.current = value;
    if (value <= start || !canMove()) return;
    const startedAt = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const progress = Math.max(0, (now - startedAt) / COUNT_MS);
      if (progress >= 1) return setCounted(null);
      setCounted(
        Math.round(start + (value - start) * (1 - (1 - progress) ** 3)),
      );
      frame = requestAnimationFrame(step);
    };
    step(startedAt);
    return () => {
      cancelAnimationFrame(frame);
      setCounted(null);
    };
  }, [value]);

  if (counted === null) return value;
  return (
    <>
      <span className="sr-only">{value}</span>
      <span aria-hidden="true">{counted}</span>
    </>
  );
}

// aria-disabled, not disabled: focus stays on the button at the last page
export function PageButton({
  label,
  disabled,
  onClick,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={buttonClass}
      aria-disabled={disabled}
      onClick={() => {
        if (!disabled) onClick();
      }}
    >
      {label}
    </button>
  );
}
