import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { TournamentCard } from "@/components/match/tournament-card";
import { CardsSkeleton } from "@/components/skeleton";
import type { Tournament } from "@/lib/api/models";
import { getPublicTournaments } from "@/lib/api/public";

export const metadata: Metadata = { title: "Tournois" };

function TournamentCards({ list }: { list: Tournament[] }) {
  return (
    <ul className="grid gap-4 sm:grid-cols-2">
      {list.map((t) => (
        <li key={t.id}>
          <TournamentCard tournament={t} />
        </li>
      ))}
    </ul>
  );
}

async function Tournaments() {
  // Read at request time, not at build time when the API is not there;
  // the answer is still cached between visitors
  await connection();
  const all = await getPublicTournaments();
  const open = all.filter((t) => t.status === "published");
  const running = all.filter((t) => t.status === "running");
  const finished = all.filter((t) => t.status === "finished");
  if (!all.length) {
    return <p>Aucun tournoi pour l&apos;instant. Reviens bientôt.</p>;
  }
  return (
    <>
      {open.length > 0 && (
        <section aria-labelledby="open-heading" className="flex flex-col gap-4">
          <h2 id="open-heading" className="title">
            Inscriptions ouvertes
          </h2>
          <TournamentCards list={open} />
        </section>
      )}
      <section
        aria-labelledby="running-heading"
        className="flex flex-col gap-4"
      >
        <h2 id="running-heading" className="title">
          En cours
        </h2>
        {running.length ? (
          <TournamentCards list={running} />
        ) : (
          <p>Aucun tournoi en cours.</p>
        )}
      </section>
      {finished.length > 0 && (
        <section
          aria-labelledby="finished-heading"
          className="flex flex-col gap-4"
        >
          <h2 id="finished-heading" className="title">
            Terminés
          </h2>
          <TournamentCards list={finished} />
        </section>
      )}
    </>
  );
}

// Public: anyone follows the tournaments, without signing in
export default function TournamentsPage() {
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-8 px-4 py-12">
      <h1 className="display">Tournois</h1>
      <Suspense fallback={<CardsSkeleton label="Chargement des tournois…" />}>
        <Tournaments />
      </Suspense>
    </div>
  );
}
