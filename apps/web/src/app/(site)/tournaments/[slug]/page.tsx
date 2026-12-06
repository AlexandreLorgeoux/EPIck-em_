import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { TournamentOverview } from "@/components/match/tournament-overview";
import { CardsSkeleton } from "@/components/skeleton";
import { getPublicTournament } from "@/lib/api/public";

type Params = Promise<{ slug: string }>;

export async function generateMetadata({
  params,
}: {
  params: Params;
}): Promise<Metadata> {
  const data = await getPublicTournament((await params).slug);
  return { title: data ? data.tournament.name : "Tournoi" };
}

async function Overview({ params }: { params: Params }) {
  const { slug } = await params;
  await connection();
  const data = await getPublicTournament(slug);
  if (!data) notFound();
  const { tournament, bracket } = data;
  if (!bracket) {
    return (
      <p>
        L&apos;arbre n&apos;est pas encore généré : les matchs
        s&apos;afficheront ici dès qu&apos;il le sera.
      </p>
    );
  }
  return <TournamentOverview tournament={tournament} bracket={bracket} />;
}

// First tab of a public tournament: live, next and last matches. Public and
// read-only; rendered on the server from cached data, then kept live.
export default function TournamentPage({
  params,
}: PageProps<"/tournaments/[slug]">) {
  return (
    <Suspense
      fallback={<CardsSkeleton label="Chargement des matchs…" count={4} />}
    >
      <Overview params={params} />
    </Suspense>
  );
}
