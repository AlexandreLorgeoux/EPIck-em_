// The stage settings of a tournament, in the shape the bracket setup
// takes them (POST /tournaments/:id/bracket), so a copy can start from
// its source's formats without its teams or results (ticket #114).

type Format = 'single_elim' | 'double_elim' | 'round_robin' | 'swiss' | 'ffa';
type Seeding = 'auto' | 'manual';

export interface PlannedStage {
  format: Format;
  seedingMode: Seeding;
  advanceCount: number | null;
  params: unknown;
  // Groups of a round robin
  pools: number;
  // Best-of of the stage's first round
  bestOf: number;
}

export interface BracketPlan {
  format: Format;
  seeding: Seeding;
  bestOf: number;
  grandFinalReset?: boolean;
  // Swiss or FFA rounds
  rounds?: number;
  groups?: number;
  points?: { win: number; draw: number; loss: number };
  lobbySize?: number;
  placementPoints?: number[];
  cuts?: { afterRound: number; keep: number }[];
  finalStage?: {
    format: Format;
    seeding: Seeding;
    bestOf: number;
    perGroup: number;
    grandFinalReset?: boolean;
  };
}

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' ? (value as Record<string, unknown>) : {};

const int = (value: unknown) =>
  typeof value === 'number' && Number.isInteger(value) ? value : undefined;

const ints = (value: unknown) =>
  Array.isArray(value) && value.every((v) => int(v) !== undefined)
    ? (value as number[])
    : undefined;

// What each format keeps in stage.params (BracketService.generate)
function settingsOf(stage: PlannedStage): Partial<BracketPlan> {
  const params = record(stage.params);
  switch (stage.format) {
    case 'double_elim':
      return { grandFinalReset: params.grandFinalReset !== false };
    case 'swiss':
      return { rounds: int(params.rounds) };
    case 'round_robin': {
      const points = record(params.points);
      const [win, draw, loss] = [points.win, points.draw, points.loss].map(int);
      return {
        groups: Math.max(stage.pools, 1),
        points:
          win !== undefined && draw !== undefined && loss !== undefined
            ? { win, draw, loss }
            : undefined,
      };
    }
    case 'ffa': {
      const cuts = Array.isArray(params.cuts)
        ? params.cuts
            .map(record)
            .map((cut) => ({
              afterRound: int(cut.afterRound),
              keep: int(cut.keep),
            }))
            .filter(
              (cut): cut is { afterRound: number; keep: number } =>
                cut.afterRound !== undefined && cut.keep !== undefined,
            )
        : [];
      return {
        rounds: int(params.rounds),
        lobbySize: int(params.lobbySize),
        placementPoints: ints(params.points),
        cuts,
      };
    }
    default:
      return {};
  }
}

// Undefined settings are left out: the setup keeps its defaults for them
const defined = <T extends object>(value: T) =>
  Object.fromEntries(
    Object.entries(value).filter(([, v]) => v !== undefined),
  ) as T;

// The plan of the stages, first one first; null when there is none
export function planOf(stages: PlannedStage[]): BracketPlan | null {
  const [first, final] = stages;
  if (!first) return null;
  const plan: BracketPlan = defined({
    format: first.format,
    seeding: first.seedingMode,
    bestOf: first.bestOf,
    ...settingsOf(first),
  });
  if (final) {
    const groups =
      first.format === 'round_robin' ? Math.max(first.pools, 1) : 1;
    plan.finalStage = defined({
      format: final.format,
      seeding: final.seedingMode,
      bestOf: final.bestOf,
      perGroup: Math.max(
        1,
        Math.round((first.advanceCount ?? groups) / groups),
      ),
      grandFinalReset:
        final.format === 'double_elim'
          ? record(final.params).grandFinalReset !== false
          : undefined,
    });
  }
  return plan;
}
