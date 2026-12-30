import type { Question } from "@/lib/api/models";

// A question on the winner, open, between two teams
export const question = (over: Partial<Question> = {}): Question => ({
  id: "q1",
  template: "tournament_winner",
  prompt: "Qui va remporter le tournoi ?",
  points: 5,
  picks: 1,
  options: ["Alpha", "Bravo"].map((label) => ({ id: label, label })),
  locksAt: null,
  lock: { reason: null, at: null },
  answered: false,
  cancelledReason: null,
  ...over,
});
