import type { Metadata } from "next";
import { OverallBoard } from "@/components/leaderboard/overall-board";

export const metadata: Metadata = { title: "Classements" };

// Public: anyone sees the ranking; a signed-in user sees their own place
export default function LeaderboardsPage() {
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-8 px-4 py-12">
      <h1 className="display">Classements</h1>
      <OverallBoard />
    </div>
  );
}
