import type { Feeder, PlannedMatch } from './single-elimination.js';

// Stage chaining (docs/tournament-formats.md): a round robin or Swiss
// stage sends its best teams to a final bracket. The bracket is planned
// with the first stage: each first-round slot names a rank in a group of
// that stage ("first of group A") and is filled once every match of the
// stage is decided, so a correction there moves the qualified teams too.

// A rank in a group of the stage before; group 1 is "A"
export interface Placement {
  group: number;
  rank: number;
}

export const placementKey = (group: number, rank: number) => `${group}:${rank}`;

// The qualified teams in seed order when the admin does not choose it:
// the first of every group, then the second... With 2 or 4 groups, two
// teams of the same group cannot meet in the first round.
export function autoPlacements(groups: number, perGroup: number): Placement[] {
  const placements: Placement[] = [];
  for (let rank = 1; rank <= perGroup; rank++) {
    for (let group = 1; group <= groups; group++) {
      placements.push({ group, rank });
    }
  }
  return placements;
}

// The final bracket planned for seeds 1 to n: seed k takes the k-th
// placement, and match numbers go on after the stage before
export function planFinalStage(
  plan: PlannedMatch[],
  placements: Placement[],
  firstNumber: number,
): PlannedMatch[] {
  return plan.map((match, i) => ({
    ...match,
    label: `Match ${firstNumber + i}`,
    slots: match.slots.map((feeder): Feeder =>
      feeder.kind === 'seed'
        ? { kind: 'rank', ...placements[feeder.seed - 1] }
        : feeder,
    ) as [Feeder, Feeder],
  }));
}

// Every match decided (a grand final reset not needed counts), and for a
// Swiss stage every round paired: `planned` is how many matches it plays
export const stageComplete = (states: readonly string[], planned: number) =>
  states.length === planned &&
  states.every((state) => state === 'decided' || state === 'skipped');

// Matches a stage plays in all: a Swiss stage pairs its rounds one at a
// time, half the teams playing in each; an FFA stage counts its lobbies
// when it starts
export const plannedMatches = (
  stage: { format: string; params: unknown },
  matches: number,
  teams: number,
) =>
  stage.format === 'swiss'
    ? (stage.params as { rounds: number }).rounds * Math.floor(teams / 2)
    : stage.format === 'ffa'
      ? (stage.params as { lobbies: number }).lobbies
      : matches;
