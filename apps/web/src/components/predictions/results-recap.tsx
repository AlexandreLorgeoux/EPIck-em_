"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Dialog } from "@/components/dialog";
import {
  placesText,
  rankText,
} from "@/components/leaderboard/leaderboard-text";
import { primaryButtonClass } from "@/components/styles";
import { api } from "@/lib/api/client";
import type { OverallLeaderboard, Prediction } from "@/lib/api/models";
import { useAuth } from "@/lib/auth/auth-provider";
import { routes } from "@/lib/routes";
import {
  isResolved,
  readSeenResults,
  writeSeenResults,
} from "@/lib/seen-results";
import { pointsText, totalPoints } from "./prediction-text";

interface Recap {
  userId: string;
  predictions: number;
  correct: number;
  points: number;
  rank: number | null;
  // Places gained in the overall ranking, 0 when none
  gained: number;
}

// What is new since the last visit, which is then remembered; null when
// nothing is
async function load(
  userId: string,
  signal: AbortSignal,
): Promise<Recap | null> {
  const [predictions, rank] = await Promise.all([
    api.get<Prediction[]>("/me/predictions", { signal }),
    // The rank is a bonus: a failed read leaves it out, not the results
    api
      .get<OverallLeaderboard>("/leaderboard", {
        query: { page: 1, pageSize: 1 },
        signal,
      })
      .then(
        (board) => board.me?.rank ?? null,
        () => null,
      ),
  ]);
  // Another window is open: wait for the next visit
  if (signal.aborted || document.querySelector("dialog[open]")) return null;
  const resolved = predictions.filter(isResolved);
  const seen = readSeenResults(userId);
  writeSeenResults(userId, {
    results: resolved.map((p) => p.id),
    rank: rank ?? seen?.rank ?? null,
  });
  if (!seen) return null;
  const known = new Set(seen.results);
  const fresh = resolved.filter((p) => !known.has(p.id));
  if (!fresh.length) return null;
  return {
    userId,
    predictions: fresh.length,
    correct: fresh.filter((p) => p.status === "correct").length,
    points: totalPoints(fresh),
    rank,
    gained: rank && seen.rank ? Math.max(0, seen.rank - rank) : 0,
  };
}

/**
 * "Pendant ton absence": on the home page, what a signed-in user's
 * predictions earned since their last visit on this device, once. Nothing
 * on a first visit, or when no predicted match ended.
 */
export function ResultsRecap() {
  const { user } = useAuth();
  const userId = user?.id;
  const [recap, setRecap] = useState<Recap | null>(null);

  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    load(userId, controller.signal)
      .then((next) => next && setRecap(next))
      // Nobody asked for it: no error to show
      .catch(() => {});
    return () => controller.abort();
  }, [userId]);

  // Never the recap of the user signed in before
  if (!recap || recap.userId !== userId) return null;
  const { predictions, correct, points, rank, gained } = recap;
  return (
    <Dialog title="Pendant ton absence" onClose={() => setRecap(null)}>
      <ul className="oc-recap body-lg flex flex-col gap-3">
        <li>
          <strong>
            {correct} pronostic{correct > 1 ? "s" : ""} juste
            {correct > 1 ? "s" : ""}
          </strong>{" "}
          sur {predictions}
        </li>
        {points > 0 && (
          <li>
            <strong>{pointsText(points)}</strong> de plus
          </li>
        )}
        {rank && (
          <li>
            {gained > 0 && (
              <>
                <strong className="text-brand">
                  <span aria-hidden="true">▲ </span>
                  {placesText(gained)}
                </strong>
                {" : "}
              </>
            )}
            {gained > 0 ? "tu" : "Tu"} es {rankText(rank)} au classement général
          </li>
        )}
      </ul>
      <Link
        href={routes.leaderboards}
        className={`${primaryButtonClass} self-start`}
      >
        Voir le classement
      </Link>
    </Dialog>
  );
}
