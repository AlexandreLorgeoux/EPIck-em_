import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { QuestionBoard } from "@/components/questions/question-board";
import { CardsSkeleton } from "@/components/skeleton";
import { getPublicTournament } from "@/lib/api/public";

type Params = Promise<{ slug: string }>;

export async function generateMetadata({
  params,
}: {
  params: Params;
}): Promise<Metadata> {
  const data = await getPublicTournament((await params).slug);
  return { title: data ? `Pick'em · ${data.tournament.name}` : "Pick'em" };
}

async function Questions({ params }: { params: Params }) {
  const { slug } = await params;
  await connection();
  const data = await getPublicTournament(slug);
  if (!data) notFound();
  return <QuestionBoard tournament={data.tournament} />;
}

// The Pick'em questions of the tournament, answered here
export default function TournamentQuestionsPage({
  params,
}: PageProps<"/tournaments/[slug]/questions">) {
  return (
    <Suspense
      fallback={<CardsSkeleton label="Chargement des questions…" count={3} />}
    >
      <Questions params={params} />
    </Suspense>
  );
}
