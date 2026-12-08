import type { ReactNode } from "react";
import { SkipLink } from "@/components/skip-link";

/**
 * Frame of every page: a skip link, the navigation and the content. Pages
 * render inside <main>, so they start with their own h1. The root layout
 * passes <SessionSidebar />.
 */
export function AppShell({
  children,
  sidebar,
}: {
  children: ReactNode;
  sidebar: ReactNode;
}) {
  return (
    <>
      <SkipLink />
      <div className="oc-shell">
        {sidebar}
        <main id="contenu" tabIndex={-1} className="min-w-0 outline-none">
          {children}
        </main>
      </div>
    </>
  );
}
