"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Suspense } from "react";
import { useRouter } from "next/router";
import { Metadata } from "next";
import { TournamentCard } from "@/components/match/tournament-card";
import { CardsSkeleton } from "@/components/skeleton";
import type { Tournament } from "@/lib/api/models";
import { getPublicTournaments } from "@/lib/api/public";
import { formatDate } from "@/components/tournament-status";
import { routes } from "@/lib/routes";

export const metadata: Metadata = { title: "Tournois" };

function statusToQuery(status: string): string {
  switch (status) {
    case "published":
      return "open";
    case "running":
      return "running";
    case "finished":
      return "finished";
    default:
      return "";
  }
}

function queryToStatus(query: string): string | null {
  switch (query) {
    case "open":
      return "published";
    case "running":
      return "running";
    case "finished":
      return "finished";
    default:
      return null;
  }
}

export default function TournamentsPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [statusFilter, setStatusFilter] = useState(
    searchParams.get("status") as string | null,
  );
  const [gameFilter, setGameFilter] = useState(
    searchParams.get("game") as string | null,
  );

  useEffect(() => {
    // Sync URL changes to state
    const params = useSearchParams();
    const status = params.get("status") as string | null;
    const game = params.get("game") as string | null;
    if (status !== statusFilter || game !== gameFilter) {
      setStatusFilter(status);
      setGameFilter(game);
    }
  }, [statusFilter, gameFilter]);

  // Keep URL in sync when filters change
  useEffect(() => {
    const newParams = new URLSearchParams(searchParams.toString());
    if (statusFilter) newParams.set("status", statusFilter);
    else newParams.delete("status");
    if (gameFilter) newParams.set("game", gameFilter);
    else newParams.delete("game");
    router.push(`?${newParams.toString()}`);
  }, [statusFilter, gameFilter, searchParams]);

  // Fetch and filter tournaments
  const [filtered, setFiltered] = useState<Tournament[] | null>(null);

  useEffect(() => {
    async function load() {
      const all = await getPublicTournaments();
      let result = all;

      // Filter by status
      if (statusFilter) {
        const status = queryToStatus(statusFilter)!;
        result = result.filter((t) => t.status === status);
      }

      // Filter by game (case-insensitive)
      if (gameFilter) {
        result = result.filter(
          (t) => t.game.id.toLowerCase() === gameFilter.toLowerCase(),
        );
      }

      setFiltered(result);
    }
    load();
  }, [statusFilter, gameFilter]);

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-12">
      <h1 className="display">Tournois</h1>

      {/* Filter controls */}
      <nav
        aria-label="Filtres de tournoi"
        className="flex flex-wrap gap-4 border-b pb-4"
      >
        <button
          type="button"
          className={`label inline-flex min-h-11 items-center border-b-4 text-ink no-underline ${
            !statusFilter ? "border-brand" : "border-transparent"
          }`}
          onClick={() => {
            setStatusFilter(null);
            setGameFilter("");
          }}
        >
          Tous
        </button>
        <button
          type="button"
          className={`label inline-flex min-h-11 items-center border-b-4 text-ink no-underline ${
            statusFilter === "open" ? "border-brand" : "border-transparent"
          }`}
          onClick={() => {
            setStatusFilter("published");
            setGameFilter("");
          }}
        >
          Inscriptionsouvertes
        </button>
        <button
          type="button"
          className={`label inline-flex min-h-11 items-center border-b-4 text-ink no-underline ${
            statusFilter === "running" ? "border-brand" : "border-transparent"
          }`}
          onClick={() => {
            setStatusFilter("running");
            setGameFilter("");
          }}
        >
          En cours
        </button>
        <button
          type="button"
          className={`label inline-flex min-h-11 items-center border-b-4 text-ink no-underline ${
            statusFilter === "finished" ? "border-brand" : "border-transparent"
          }`}
          onClick={() => {
            setStatusFilter("finished");
            setGameFilter("");
          }}
        >
          Terminé
        </button>
      </nav>

      {/* Game filter */}
      <div className="mt-4">
        <label className="sr-only">Filtrer par jeu</label>
        <select
          className="select select-bordered w-full max-w-xs"
          onChange={(e) => {
            setGameFilter(e.target.value);
            setStatusFilter("");
          }}
        >
          <option value="">Tous les jeux</option>
          {["esport", "board_game", "sport", "other"].map((kind) => (
            <option
              key={kind}
              value={kind}
              selected={gameFilter === kind}
            >
              {kind}
            </option>
          ))}
        </select>
      </div>

      <Suspense fallback={<CardsSkeleton label="Chargement des tournois…" />}>
        {filtered?.length === 0 ? (
          <p role="status">Aucun tournoi pour l'instant. Reviens bientôt.</p>
        ) : (
          <>
            {filtered!.map((t) => (
              <TournamentCard tournament={t} key={t.id} />
            ))}
          </>
        )}
      </Suspense>
    </div>
  );
}