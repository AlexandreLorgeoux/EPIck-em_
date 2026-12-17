"use client";

import { useEffect } from "react";
import type { Bracket } from "@/lib/api/models";

/**
 * No live event comes when a match starts: its start time is when it
 * turns live. Reads the bracket again just after the next start, so the
 * match shows live without a reload.
 */
export function useMatchStartRefresh(
  bracket: Bracket,
  read: () => Promise<void>,
) {
  useEffect(() => {
    const now = Date.now();
    const starts = bracket.rounds
      .flatMap((r) => r.matches)
      .filter((m) => m.predictionLock === null && m.scheduledAt)
      .map((m) => Date.parse(m.scheduledAt!) - now);
    if (!starts.length) return;
    const next = Math.min(...starts);
    const timer = setTimeout(
      () => read().catch(() => {}),
      next > 0 ? next + 1000 : 5000,
    );
    return () => clearTimeout(timer);
  }, [bracket, read]);
}
