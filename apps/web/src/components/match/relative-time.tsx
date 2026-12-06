"use client";

import { useSyncExternalStore } from "react";
import { relativeTime } from "@/lib/matches";
import { formatInZone, zoneName } from "@/lib/time/zoned";

// One clock for every relative time of the page, ticking each 30 s
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | undefined;
let now = Date.now();

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!timer) {
    now = Date.now();
    timer = setInterval(() => {
      now = Date.now();
      listeners.forEach((l) => l());
    }, 30_000);
  }
  return () => {
    listeners.delete(listener);
    if (!listeners.size) {
      clearInterval(timer);
      timer = undefined;
    }
  };
}

/**
 * "dans 2 heures", kept up to date, with the exact time in the tournament's
 * zone for screen readers and on hover. The server, which cannot know the
 * visitor's clock, renders the exact time instead.
 */
export function RelativeTime({
  iso,
  timeZone,
}: {
  iso: string;
  timeZone: string;
}) {
  const current = useSyncExternalStore(
    subscribe,
    () => now,
    () => null,
  );
  const exact = `${formatInZone(iso, timeZone)} (heure de ${zoneName(timeZone)})`;
  if (current === null) return <time dateTime={iso}>{exact}</time>;
  return (
    <time dateTime={iso} title={exact}>
      <span aria-hidden="true">{relativeTime(iso, current)}</span>
      <span className="sr-only">
        {relativeTime(iso, current)}, {exact}
      </span>
    </time>
  );
}
