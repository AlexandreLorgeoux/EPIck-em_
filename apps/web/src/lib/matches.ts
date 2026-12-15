import { roundTitle } from "@/components/bracket/bracket-text";
import type { Bracket, BracketMatch, TournamentStatus } from "@/lib/api/models";

// Where a match stands for someone following the tournament:
// live: started, no result yet; upcoming: both teams known, not started;
// played: has a result; waiting: a team is not known yet; bye: not played
export type MatchPhase = "live" | "upcoming" | "played" | "waiting" | "bye";

export function matchPhase(match: BracketMatch): MatchPhase {
  if (match.slots.some((slot) => slot.state === "bye")) return "bye";
  if (match.hasResult) return "played";
  if (match.predictionLock === "started") return "live";
  if (match.slots.every((slot) => slot.team)) return "upcoming";
  return "waiting";
}

// A match with what a card says about where it is played
export interface MatchInContext {
  match: BracketMatch;
  // "Demi-finales", "Groupe A", "Tableau des perdants : tour 2"
  round: string;
}

// Every match of a bracket, in play order, with its round's name
export function matchesOf(bracket: Bracket): MatchInContext[] {
  return bracket.rounds.flatMap((entry) =>
    entry.matches.map((match) => ({
      match,
      round: match.group ? match.group.name : roundTitle(bracket, entry),
    })),
  );
}

const startOf = (item: MatchInContext) =>
  item.match.scheduledAt
    ? Date.parse(item.match.scheduledAt)
    : Number.POSITIVE_INFINITY;

// The matches of a bracket a visitor cares about first: live ones, the
// next ones by start time (unscheduled last), and the last results
export function matchFeed(bracket: Bracket, { upcoming = 4, played = 4 } = {}) {
  const all = matchesOf(bracket);
  const byPhase = (phase: MatchPhase) =>
    all.filter((item) => matchPhase(item.match) === phase);
  return {
    live: byPhase("live"),
    upcoming: byPhase("upcoming")
      .sort((a, b) => startOf(a) - startOf(b))
      .slice(0, upcoming),
    // Play order: the latest rounds were played last
    played: byPhase("played").reverse().slice(0, played),
  };
}

// The action that matters most on a tournament now
export type MainAction =
  "register" | "predict" | "live" | "results" | "bracket";

export function mainAction(
  status: TournamentStatus,
  bracket: Bracket | null,
): MainAction {
  if (status === "finished") return "results";
  // No bracket yet: the thing to do is to register
  if (status === "published") return "register";
  if (!bracket) return "bracket";
  const phases = bracket.rounds
    .flatMap((r) => r.matches)
    .map((m) => ({ phase: matchPhase(m), open: m.predictionLock === null }));
  if (phases.some((p) => p.phase === "live")) return "live";
  if (phases.some((p) => p.phase === "upcoming" && p.open)) return "predict";
  return "bracket";
}

const relative = new Intl.RelativeTimeFormat("fr", { numeric: "auto" });

// "dans 2 heures", "il y a 5 minutes", "demain": the unit that reads best
export function relativeTime(iso: string, now: number): string {
  const seconds = Math.round((Date.parse(iso) - now) / 1000);
  const steps: [Intl.RelativeTimeFormatUnit, number][] = [
    ["minute", 60],
    ["hour", 3600],
    ["day", 86_400],
  ];
  if (Math.abs(seconds) < 60) return "maintenant";
  for (const [unit, size] of steps.slice().reverse()) {
    if (Math.abs(seconds) >= size) {
      return relative.format(Math.round(seconds / size), unit);
    }
  }
  return relative.format(Math.round(seconds / 60), "minute");
}
