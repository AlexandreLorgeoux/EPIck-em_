import type { Metadata } from "next";
import { MyTournaments } from "@/components/profile/my-tournaments";

export const metadata: Metadata = { title: "Mes tournois" };

// Signed-in users only: src/proxy.ts sends the others to the login page
export default function MyTournamentsPage() {
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-8 px-4 py-12">
      <h1 className="display">Mes tournois</h1>
      <MyTournaments />
    </div>
  );
}
