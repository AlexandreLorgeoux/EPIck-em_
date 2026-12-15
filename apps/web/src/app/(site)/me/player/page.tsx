import type { Metadata } from "next";
import { PlayerSpaceView } from "@/components/player/player-space-view";

export const metadata: Metadata = { title: "Mon espace joueur" };

// Signed-in users only: src/proxy.ts sends the others to the login page
export default function PlayerSpacePage() {
  return <PlayerSpaceView />;
}
