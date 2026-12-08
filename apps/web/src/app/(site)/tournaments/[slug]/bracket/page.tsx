import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { PredictionBoard } from "@/components/predictions/prediction-board";
import { CardsSkeleton } from "@/components/skeleton";
import { getPublicTournament } from "@/lib/api/public";

type Params = Promise<{ slug: string }>;

export async function generateMetadata({
  params,
}: {
  params: Params;
}): Promise<Metadata> {
  const data = await getPublicTournament((await params).slug);
  return { title: data ? `Arbre · ${data.tournament.name}` : "Arbre" };
}

async function Board({ params }: { params: Params }) {
  const { slug } = await params;
  await connection();
  const data = await getPublicTournament(slug);
  if (!data) notFound();
  const { tournament, bracket } = data;
  return bracket ? (
    <PredictionBoard tournament={tournament} bracket={bracket} />
  ) : (
    <p>L&apos;arbre n&apos;est pas encore généré.</p>
  );
}

// The whole bracket, with each match's prediction for a signed-in user.
// Rendered on the server from cached data, refreshed after each result.
export default function BracketPage({
  params,
}: PageProps<"/tournaments/[slug]/bracket">) {
  return (
    <section aria-labelledby="bracket-heading" className="flex flex-col gap-4">
      <h2 id="bracket-heading" className="title">
        Matchs et résultats
      </h2>
      <Suspense
        fallback={<CardsSkeleton label="Chargement de l'arbre…" count={4} />}
      >
        <Board params={params} />
      </Suspense>
    </section>
  );
}
