import type { Bracket, BracketMatch } from "@/lib/api/models";
import { onlyStage } from "./bracket";

const alpha = { id: "a", name: "Alpha", tag: null };
const bravo = { id: "b", name: "Bravo", tag: null };

// A match between Alpha and Bravo, in the state its lock says: open (null),
// started, played (Alpha wins 2-1), teams-unknown
export const match = (
  n: number,
  predictionLock: BracketMatch["predictionLock"],
  scheduledAt: string | null = null,
): BracketMatch => ({
  id: `m${n}`,
  label: `Match ${n}`,
  position: n,
  state: predictionLock === "played" ? "decided" : "pending",
  hasResult: predictionLock === "played",
  scheduledAt,
  predictionLock,
  bestOf: 1,
  group: null,
  winnerTo: null,
  loserTo: null,
  slots: [alpha, bravo].map((team, i) => ({
    position: i + 1,
    state: predictionLock === "teams-unknown" ? "open" : "assigned",
    seed: i + 1,
    team: predictionLock === "teams-unknown" ? null : team,
    score: predictionLock === "played" ? 2 - i : null,
    winner: predictionLock === "played" && i === 0,
    from: null,
  })),
});

// One round of single elimination with these matches
export const bracketOf = (...matches: BracketMatch[]): Bracket => ({
  stage: {
    id: "s1",
    position: 1,
    name: "Bracket",
    format: "single_elim",
    seeding: "auto",
    points: null,
    swissRounds: null,
    ffa: null,
  },
  groups: [],
  stages: onlyStage({ name: "Bracket", format: "single_elim" }),
  rounds: [{ bracket: "winners", round: 1, matches }],
});
