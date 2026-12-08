import type { BracketSide, PlannedMatch } from './single-elimination.js';
import { placementKey } from './stages.js';

// Layer 1 of the cascade (docs/data-model.md, section 6): from the bracket
// plan, the seeds and the results entered so far, who sits in every slot
// and how every match stands. Pure: same input, same output.

export type SlotState = 'open' | 'assigned' | 'bye';

export interface SlotView {
  participant: string | null;
  state: SlotState;
  resolvedFrom: 'seed' | 'feeder' | 'stage_rank' | 'bye' | 'none';
}

export interface OutcomeView {
  // conflict: the result contradicts itself; stale: it names teams that no
  // longer play this match. In both cases nobody goes through. skipped: a
  // grand final reset that is not needed.
  state: 'pending' | 'decided' | 'conflict' | 'stale' | 'skipped';
  winner: string | null;
  loser: string | null;
}

export interface BracketState {
  // Keyed "matchKey:slot", slot being 1 or 2
  slots: Map<string, SlotView>;
  outcomes: Map<string, OutcomeView>;
}

// The current result of a match, as layer 1 reads it
export interface ReportedResult {
  // Winning slot (see resultWinner), a draw (round robin), or a conflict
  winner: 1 | 2 | 'draw' | 'conflict';
  // Who the result says played in slots 1 and 2. A result naming other
  // teams than the slots now hold is stale (data model, section 6.4).
  // Left out, the teams are not checked.
  entrants?: readonly [string | null, string | null];
}

export const slotKey = (match: string, slot: 1 | 2) => `${match}:${slot}`;

export function computeBracket(
  plan: PlannedMatch[],
  // Participant of each seed
  seeds: ReadonlyMap<number, string>,
  // The current result of each played match
  results: ReadonlyMap<string, ReportedResult> = new Map(),
  // Who qualified at each placement of the stage before (placementKey);
  // empty while that stage is not complete
  qualified: ReadonlyMap<string, string> = new Map(),
): BracketState {
  const slots = new Map<string, SlotView>();
  const outcomes = new Map<string, OutcomeView>();
  const ordered = [...plan].sort(
    (a, b) =>
      SIDE_ORDER[a.bracket] - SIDE_ORDER[b.bracket] ||
      a.round - b.round ||
      a.position - b.position,
  );
  const open: SlotView = {
    participant: null,
    state: 'open',
    resolvedFrom: 'none',
  };

  // Rounds in order, so every feeder match is settled before it is read
  for (const match of ordered) {
    const reset = match.resetOf
      ? resetNeed(match.resetOf, slots, outcomes)
      : null;
    if (reset === 'skipped' || reset === 'unknown') {
      slots.set(slotKey(match.key, 1), open);
      slots.set(slotKey(match.key, 2), open);
      outcomes.set(match.key, {
        state: reset === 'skipped' ? 'skipped' : 'pending',
        winner: null,
        loser: null,
      });
      continue;
    }
    const views = match.slots.map((feeder): SlotView => {
      if (feeder.kind === 'bye') {
        return { participant: null, state: 'bye', resolvedFrom: 'bye' };
      }
      if (feeder.kind === 'seed') {
        const participant = seeds.get(feeder.seed) ?? null;
        return participant
          ? { participant, state: 'assigned', resolvedFrom: 'seed' }
          : { participant: null, state: 'open', resolvedFrom: 'none' };
      }
      if (feeder.kind === 'rank') {
        const participant =
          qualified.get(placementKey(feeder.group, feeder.rank)) ?? null;
        return participant
          ? { participant, state: 'assigned', resolvedFrom: 'stage_rank' }
          : open;
      }
      const outcome = outcomes.get(feeder.match);
      const participant =
        (feeder.kind === 'winner' ? outcome?.winner : outcome?.loser) ?? null;
      return participant
        ? { participant, state: 'assigned', resolvedFrom: 'feeder' }
        : open;
    }) as [SlotView, SlotView];

    views.forEach((view, i) =>
      slots.set(slotKey(match.key, (i + 1) as 1 | 2), view),
    );
    outcomes.set(match.key, decide(views, results.get(match.key)));
  }
  return { slots, outcomes };
}

// Winners bracket first, then the losers bracket that it feeds, then the
// grand final: with rounds in order, every feeder comes before its match
const SIDE_ORDER: Record<BracketSide, number> = {
  winners: 0,
  losers: 1,
  grand_final: 2,
};

// A grand final reset is played only when the losers bracket side (slot
// 2) wins the grand final; unknown until the grand final is decided
function resetNeed(
  grandFinal: string,
  slots: Map<string, SlotView>,
  outcomes: Map<string, OutcomeView>,
): 'needed' | 'skipped' | 'unknown' {
  const outcome = outcomes.get(grandFinal);
  if (outcome?.state !== 'decided') return 'unknown';
  const winnersSide = slots.get(slotKey(grandFinal, 1))?.participant;
  return outcome.winner === winnersSide ? 'skipped' : 'needed';
}

function decide(
  [first, second]: [SlotView, SlotView],
  result: ReportedResult | undefined,
): OutcomeView {
  // A bye: the participant facing nobody goes through without playing
  if (first.state === 'bye' || second.state === 'bye') {
    const through = first.state === 'assigned' ? first : second;
    return through.state === 'assigned'
      ? { state: 'decided', winner: through.participant, loser: null }
      : { state: 'pending', winner: null, loser: null };
  }
  // A result only counts once both participants are known
  if (!result || first.state !== 'assigned' || second.state !== 'assigned') {
    return { state: 'pending', winner: null, loser: null };
  }
  const { entrants } = result;
  if (
    entrants &&
    (entrants[0] !== first.participant || entrants[1] !== second.participant)
  ) {
    return { state: 'stale', winner: null, loser: null };
  }
  if (result.winner === 'conflict') {
    return { state: 'conflict', winner: null, loser: null };
  }
  // Decided, with nobody ahead: only a round robin match takes a draw
  if (result.winner === 'draw') {
    return { state: 'decided', winner: null, loser: null };
  }
  const [winner, loser] =
    result.winner === 1 ? [first, second] : [second, first];
  return {
    state: 'decided',
    winner: winner.participant,
    loser: loser.participant,
  };
}
