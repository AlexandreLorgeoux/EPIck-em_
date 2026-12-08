import Link from "next/link";
import { Suspense } from "react";
import { Skeleton } from "@/components/skeleton";
import {
  CurrentTournamentNav,
  TournamentNav,
} from "@/components/tournament-nav";
import { routes } from "@/lib/routes";
import { TournamentHeader } from "./tournament-header";

async function Header({ params }: { params: Promise<{ slug: string }> }) {
  return <TournamentHeader slug={(await params).slug} />;
}

async function Tabs({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return (
    <Suspense fallback={<TournamentNav slug={slug} current={null} />}>
      <CurrentTournamentNav slug={slug} />
    </Suspense>
  );
}

// Frame of a public tournament: its header, then the tabs (Aperçu, Arbre,
// Classement), each its own page. The h1 is here; tabs start with h2.
export default function TournamentLayout({
  children,
  params,
}: LayoutProps<"/tournaments/[slug]">) {
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-10">
      <Link href={routes.tournaments} className="underline underline-offset-4">
        Tous les tournois
      </Link>
      <Suspense
        fallback={
          <div className="flex flex-col gap-4">
            <p role="status" className="sr-only">
              Chargement du tournoi…
            </p>
            <Skeleton className="h-7 w-64" />
            <Skeleton className="h-14 w-3/4" />
            <Skeleton className="h-12 w-44" />
          </div>
        }
      >
        <Header params={params} />
      </Suspense>
      <Suspense fallback={<Skeleton className="h-12" />}>
        <Tabs params={params} />
      </Suspense>
      {children}
    </div>
  );
}
