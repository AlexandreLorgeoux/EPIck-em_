import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { LeaderboardBoard } from "@/components/leaderboard/leaderboard-board";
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
    title: data ? `Classement · ${data.tournament.name}` : "Classement",
  };
}

async function Ranking({ params }: { params: Params }) {
  const { slug } = await params;
  await connection();
  const data = await getPublicTournament(slug);
  if (!data) notFound();
  return <LeaderboardBoard tournamentId={data.tournament.id} slug={slug} />;
}

// Public: anyone follows the ranking; a signed-in user sees their own place
export default function LeaderboardPage({
  params,
}: PageProps<"/tournaments/[slug]/leaderboard">) {
  return (
    <Suspense
      fallback={
        <CardsSkeleton
          label="Chargement du classement…"
          count={2}
          height="h-48"
        />
      }
    >
      <Ranking params={params} />
    </Suspense>
  );
}
