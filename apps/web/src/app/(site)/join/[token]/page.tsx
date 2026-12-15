import type { Metadata } from "next";
import { Suspense } from "react";
import { JoinTeamView } from "@/components/player/join-team-view";

export const metadata: Metadata = { title: "Invitation dans une équipe" };

// The token is only known at request time: read it under Suspense so the
// rest of the page can still be prerendered (Cache Components)
async function Join({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <JoinTeamView token={token} />;
}

// Signed-in users only (rule in lib/routes.ts): a visitor signs in, then
// comes back to the link
export default function JoinPage({ params }: PageProps<"/join/[token]">) {
  return (
    <Suspense fallback={<p className="px-4 py-12 text-center">Chargement…</p>}>
      <Join params={params} />
    </Suspense>
  );
}
