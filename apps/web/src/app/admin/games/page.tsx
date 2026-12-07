import type { Metadata } from "next";
import { GameList } from "./game-list";

export const metadata: Metadata = { title: "Jeux · Administration" };

export default function AdminGamesPage() {
  return <GameList />;
}
