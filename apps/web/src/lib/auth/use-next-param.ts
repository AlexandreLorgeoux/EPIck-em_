"use client";

import { useSyncExternalStore } from "react";

// The ?next= of the current URL, for links between the sign-in and sign-up
// forms. Read from window.location rather than useSearchParams, which
// would keep the whole form out of the server-rendered HTML until
// JavaScript has loaded. Null on the server.
export function useNextParam(): string | null {
  return useSyncExternalStore(
    // The forms do not change the URL while they are shown
    () => () => {},
    () => new URLSearchParams(window.location.search).get("next"),
    () => null,
  );
}
