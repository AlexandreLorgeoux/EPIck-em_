import type { Metadata } from "next";
import { NewGame } from "./new-game";

export const metadata: Metadata = { title: "Ajouter un jeu · Administration" };

export default function NewGamePage() {
  return <NewGame />;
}
