import type { Metadata } from "next";
import { Suspense } from "react";
import { TeamRosterView } from "@/components/player/team-roster-view";

export const metadata: Metadata = { title: "Mon équipe" };

// The id is only known at request time: read it under Suspense so the rest
// of the page can still be prerendered (Cache Components)
async function Team({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <TeamRosterView id={id} />;
}

// Signed-in users only: src/proxy.ts sends the others to the login page
export default function TeamPage({ params }: PageProps<"/me/teams/[id]">) {
  return (
    <Suspense fallback={<p className="px-4 py-12 text-center">Chargement…</p>}>
      <Team params={params} />
    </Suspense>
  );
}
