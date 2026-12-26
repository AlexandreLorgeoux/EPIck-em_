import type { Metadata } from "next";
import Link from "next/link";
import { routes } from "@/lib/routes";

export const metadata: Metadata = { title: "Administration" };

const sections = [
  {
    href: routes.admin.games,
    title: "Jeux",
    text: "Décrire les jeux et choisir les statistiques saisies avec les résultats.",
  },
  {
    href: routes.admin.tournaments,
    title: "Tournois",
    text: "Créer un tournoi, inscrire les équipes et générer l'arbre.",
  },
  {
    href: routes.admin.teams,
    title: "Équipes",
    text: "Consulter les équipes créées par les joueurs, leurs membres et leur capitaine.",
  },
  {
    href: routes.admin.players,
    title: "Joueurs",
    text: "Consulter les joueurs créés depuis leur espace joueur et gérer leur pseudo.",
  },
];

// Entry of the admin area, reserved to admins by src/proxy.ts
export default function AdminHomePage() {
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-12">
      <h1 className="display">Administration</h1>
      <ul className="grid gap-4 sm:grid-cols-2">
        {sections.map((section) => (
          <li key={section.href} className="oc-card">
            <h2 className="heading">
              <Link
                href={section.href}
                className="underline underline-offset-4"
              >
                {section.title}
              </Link>
            </h2>
            <p>{section.text}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
