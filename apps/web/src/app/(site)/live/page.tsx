import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import {
  LiveDashboard,
  type LiveEntry,
} from "@/components/live/live-dashboard";
import { CardsSkeleton } from "@/components/skeleton";
import { getPublicFeed } from "@/lib/api/public-feed";

export const metadata: Metadata = { title: "En direct" };

async function Dashboard() {
  // Read at request time, not at build time when the API is not there;
  // the answers are still cached between visitors
  await connection();
  const feed = await getPublicFeed();
  const entries = feed.running.flatMap(({ tournament, bracket }) =>
    bracket ? [{ tournament, bracket } satisfies LiveEntry] : [],
  );
  return <LiveDashboard entries={entries} upcoming={feed.upcoming} />;
}

// Public live dashboard (#120): every running tournament at once, read on
// the server from the cached public data, then kept live in the browser
export default function LivePage() {
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-8 px-4 py-10">
      <Suspense
        fallback={<CardsSkeleton label="Chargement du direct…" count={3} />}
      >
        <Dashboard />
      </Suspense>
    </div>
  );
}
