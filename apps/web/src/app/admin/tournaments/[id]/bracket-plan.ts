import type { BracketFormat, BracketPlan, SeedingMode } from "@/lib/api/models";
import { defaultFfa, type FfaChoice } from "./ffa-settings";
import {
  defaultFinalStage,
  type FinalStageChoice,
} from "./final-stage-settings";
import {
  defaultRoundRobin,
  type RoundRobinChoice,
} from "./round-robin-settings";

// What the bracket setup shows, filled from a plan
export interface BracketChoices {
  format: BracketFormat;
  seeding: SeedingMode;
  bestOf: number;
  grandFinalReset: boolean;
  // Swiss: null keeps the default number of rounds
  rounds: number | null;
  robin: RoundRobinChoice;
  ffa: FfaChoice;
  final: FinalStageChoice;
}

// The settings of a copied tournament's stages, as the setup form holds
// them; what the plan leaves out keeps its default
export function choicesOf(plan: BracketPlan): BracketChoices {
  const final = plan.finalStage;
  return {
    format: plan.format,
    seeding: plan.seeding,
    bestOf: plan.bestOf,
    grandFinalReset: plan.grandFinalReset ?? true,
    rounds: plan.format === "swiss" ? (plan.rounds ?? null) : null,
    robin: {
      ...defaultRoundRobin,
      groups: plan.groups ?? defaultRoundRobin.groups,
      points: plan.points
        ? {
            win: String(plan.points.win),
            draw: String(plan.points.draw),
            loss: String(plan.points.loss),
          }
        : defaultRoundRobin.points,
    },
    ffa:
      plan.format === "ffa"
        ? {
            rounds: String(plan.rounds ?? defaultFfa.rounds),
            lobbySize: String(plan.lobbySize ?? defaultFfa.lobbySize),
            points: plan.placementPoints?.join(", ") ?? defaultFfa.points,
            cuts: Object.fromEntries(
              (plan.cuts ?? []).map((cut) => [
                cut.afterRound,
                String(cut.keep),
              ]),
            ),
          }
        : defaultFfa,
    final: final
      ? {
          ...defaultFinalStage,
          enabled: true,
          format: final.format,
          // Hand placements name the groups of one edition: drawn again
          seeding: "auto",
          perGroup: final.perGroup,
          bestOf: final.bestOf,
          grandFinalReset: final.grandFinalReset ?? true,
        }
      : defaultFinalStage,
  };
}
