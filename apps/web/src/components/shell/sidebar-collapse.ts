"use client";

import { useSyncExternalStore } from "react";

// Whether the desktop sidebar is collapsed to its icon rail. The state lives
// on <html data-sidebar="collapsed">, so CSS lays the page out from the first
// paint: SIDEBAR_SCRIPT, run in <head> before the body renders, restores it
// from the browser storage (no flash of the wide sidebar).

const STORAGE_KEY = "oc-sidebar";
const ATTRIBUTE = "sidebar";

export const SIDEBAR_SCRIPT = `try{if(localStorage.getItem("${STORAGE_KEY}")==="collapsed")document.documentElement.dataset.${ATTRIBUTE}="collapsed"}catch(e){}`;

const listeners = new Set<() => void>();

const isCollapsed = () =>
  document.documentElement.dataset[ATTRIBUTE] === "collapsed";

export function setSidebarCollapsed(collapsed: boolean) {
  if (collapsed) document.documentElement.dataset[ATTRIBUTE] = "collapsed";
  else delete document.documentElement.dataset[ATTRIBUTE];
  try {
    if (collapsed) localStorage.setItem(STORAGE_KEY, "collapsed");
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Private browsing may refuse storage: the choice lasts for this page
  }
  listeners.forEach((listener) => listener());
}

export function useSidebarCollapsed(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    isCollapsed,
    // The server cannot know: expanded, as the HTML is before the script
    () => false,
  );
}
