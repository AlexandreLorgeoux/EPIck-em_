import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { CardsSkeleton } from "@/components/skeleton";
import { getPublicTournaments } from "@/lib/api/public";
import { TournamentsView } from "./tournaments-view";

export const metadata: Metadata = { title: "Tournois" };

type SearchParams = Promise<{ status?: string; game?: string }>;

async function Tournaments({ searchParams }: { searchParams: SearchParams }) {
  // Read at request time, not at build time when the API is not there;
  // the answer is still cached between visitors
  await connection();
  const [all, params] = await Promise.all([
    getPublicTournaments(),
    searchParams,
  ]);
  return (
    <TournamentsView
      tournaments={all}
      status={params.status}
      game={params.game}
    />
  );
}

// Public: anyone follows the tournaments, without signing in
export default function TournamentsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-8 px-4 py-12">
      <h1 className="display">Tournois</h1>
      <Suspense fallback={<CardsSkeleton label="Chargement des tournois…" />}>
        <Tournaments searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
