"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api/client";
import type { Game } from "@/lib/api/models";
import { routes } from "@/lib/routes";
import { GameForm, gameBody } from "../game-form";

export function NewGame() {
  const router = useRouter();
  return (
    <div className="mx-auto flex max-w-xl flex-col gap-6 px-4 py-12">
      <Link href={routes.admin.games} className="underline underline-offset-4">
        Retour aux jeux
      </Link>
      <h1 className="display">Ajouter un jeu</h1>
      <GameForm
        submitLabel="Ajouter le jeu"
        onSubmit={async (values) => {
          const { description, logoUrl, ...rest } = gameBody(values);
          const game = await api.post<Game>("/games", {
            ...rest,
            description: description ?? undefined,
            logoUrl: logoUrl ?? undefined,
          });
          // Next step: choose its statistics
          router.push(routes.admin.game(game.id));
          return `Jeu ${game.name} ajouté : choisis maintenant ses statistiques.`;
        }}
      />
    </div>
  );
}
