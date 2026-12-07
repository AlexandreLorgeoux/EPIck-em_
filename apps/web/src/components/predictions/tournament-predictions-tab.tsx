"use client";

import Link from "next/link";
import { useAuth } from "@/lib/auth/auth-provider";
import { loginPath } from "@/lib/auth/return-path";
import { routes } from "@/lib/routes";
import { MyPredictionsView } from "./my-predictions-view";

// The "Mes pronostics" tab of a tournament: the user's predictions there,
// or a way to sign in for a visitor who followed a link to it
export function TournamentPredictionsTab({
  tournament,
}: {
  tournament: { id: string; slug: string };
}) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <p role="status" className="text-ink-soft">
        Chargement de tes pronostics…
      </p>
    );
  }
  if (!user) {
    return (
      <p>
        <Link
          href={loginPath(routes.tournamentPredictions(tournament.slug))}
          className="underline underline-offset-4"
        >
          Connecte-toi
        </Link>{" "}
        pour voir tes pronostics sur ce tournoi.
      </p>
    );
  }
  return <MyPredictionsView tournament={tournament} />;
}
