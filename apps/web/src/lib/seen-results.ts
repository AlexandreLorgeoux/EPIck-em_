import type { Prediction } from "@/lib/api/models";

// The results of their predictions a user has already seen on this device,
// and their overall rank then: what is new makes the recap of the home page

export interface SeenResults {
  // Ids of the predictions
  results: string[];
  rank: number | null;
}

const storageKey = (userId: string) => `oc-seen-results:${userId}`;

export const isResolved = ({ status }: Prediction) =>
  status === "correct" || status === "wrong";

// Null on a first visit, or when the browser refuses storage
export function readSeenResults(userId: string): SeenResults | null {
  try {
    const seen = JSON.parse(
      localStorage.getItem(storageKey(userId)) ?? "null",
    ) as SeenResults | null;
    return Array.isArray(seen?.results) ? seen : null;
  } catch {
    return null;
  }
}

export function writeSeenResults(userId: string, seen: SeenResults) {
  try {
    localStorage.setItem(storageKey(userId), JSON.stringify(seen));
  } catch {
    // Nothing is remembered: there is never a recap
  }
}

/**
 * Results shown on another page are not news any more. Without a first
 * visit to the home page there is nothing to add to: the older results of
 * the other tournaments would look new.
 */
export function addSeenResults(userId: string, predictions: Prediction[]) {
  const seen = readSeenResults(userId);
  if (!seen) return;
  const ids = predictions.filter(isResolved).map((p) => p.id);
  writeSeenResults(userId, {
    ...seen,
    results: [...new Set([...seen.results, ...ids])],
  });
}

// The user's place when they last saw the ranking of a tournament
export interface SeenPlace {
  rank: number;
  points: number;
}

const placeKey = (userId: string, tournamentId: string) =>
  `oc-seen-place:${userId}:${tournamentId}`;

export function readSeenPlace(
  userId: string,
  tournamentId: string,
): SeenPlace | null {
  try {
    const place = JSON.parse(
      localStorage.getItem(placeKey(userId, tournamentId)) ?? "null",
    ) as SeenPlace | null;
    return typeof place?.rank === "number" && typeof place.points === "number"
      ? place
      : null;
  } catch {
    return null;
  }
}

export function writeSeenPlace(
  userId: string,
  tournamentId: string,
  { rank, points }: SeenPlace,
) {
  try {
    localStorage.setItem(
      placeKey(userId, tournamentId),
      JSON.stringify({ rank, points }),
    );
  } catch {
    // Nothing is remembered: only live changes move
  }
}
