import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { TournamentPredictionsTab } from "@/components/predictions/tournament-predictions-tab";
import { CardsSkeleton } from "@/components/skeleton";
import { getPublicTournament } from "@/lib/api/public";

type Params = Promise<{ slug: string }>;

export async function generateMetadata({
  params,
}: {
  params: Params;
}): Promise<Metadata> {
  const data = await getPublicTournament((await params).slug);
  return {
    title: data ? `Mes pronostics · ${data.tournament.name}` : "Mes pronostics",
  };
}

async function Predictions({ params }: { params: Params }) {
  const { slug } = await params;
  await connection();
  const data = await getPublicTournament(slug);
  if (!data) notFound();
  return (
    <TournamentPredictionsTab tournament={{ id: data.tournament.id, slug }} />
  );
}

// The signed-in user's predictions on this tournament
export default function TournamentPredictionsPage({
  params,
}: PageProps<"/tournaments/[slug]/predictions">) {
  return (
    <section aria-labelledby="mine-heading" className="flex flex-col gap-4">
      <h2 id="mine-heading" className="title">
        Mes pronostics
      </h2>
      <Suspense
        fallback={
          <CardsSkeleton label="Chargement de tes pronostics…" count={2} />
        }
      >
        <Predictions params={params} />
      </Suspense>
    </section>
  );
}
