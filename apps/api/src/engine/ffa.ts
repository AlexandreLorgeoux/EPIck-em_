import type { OutcomeView, SlotView } from './bracket.js';

// Free-for-all (docs/tournament-formats.md): every match is a lobby of 2
// to 16 participants, ranked by placement. Each placement is worth points
// from the stage's scale, summed over the rounds. Rounds are made one at
// a time from the standings, and a cut can keep only the best for the
// next round. Pure, like the rest of the engine.

export const MIN_LOBBY = 2;
export const MAX_LOBBY = 16;

// Points of the 1st, 2nd... place; a place past the list is worth 0
export const DEFAULT_PLACEMENT_POINTS = [10, 7, 5, 4, 3, 2, 1];

export const placementPoints = (scale: readonly number[], placement: number) =>
  scale[placement - 1] ?? 0;

// After round `afterRound`, only the `keep` best play on
export interface Cut {
  afterRound: number;
  keep: number;
}

// How many play each round: everybody, until a cut keeps fewer
export function roundSizes(
  participants: number,
  rounds: number,
  cuts: readonly Cut[],
): number[] {
  const sizes: number[] = [];
  let playing = participants;
  for (let round = 1; round <= rounds; round++) {
    sizes.push(playing);
    playing = cuts.find((c) => c.afterRound === round)?.keep ?? playing;
  }
  return sizes;
}

// As few lobbies as the size allows, their sizes differing by one at most
export const lobbyCount = (participants: number, lobbySize: number) =>
  Math.ceil(participants / lobbySize);

export interface FfaLobby {
  round: number;
  position: number;
  label: string;
  // Seeds of the lobby's slots, in slot order
  seeds: number[];
}

/**
 * The lobbies of a round. `ranked` lists the seeds playing it, best first
 * (by seed for round 1, by the standings after). They are dealt by snake
 * (1, 2, 3, 3, 2, 1...), so every lobby gets strong and weak participants
 * alike. Lobbies are numbered from `firstNumber`.
 */
export function planLobbies(
  ranked: readonly number[],
  lobbySize: number,
  round: number,
  firstNumber: number,
): FfaLobby[] {
  const count = lobbyCount(ranked.length, lobbySize);
  const lobbies: number[][] = Array.from({ length: count }, () => []);
  ranked.forEach((seed, i) => {
    const lap = Math.floor(i / count);
    const at = i % count;
    lobbies[lap % 2 === 0 ? at : count - 1 - at].push(seed);
  });
  return lobbies.map((seeds, i) => ({
    round,
    position: i + 1,
    label: `Lobby ${firstNumber + i}`,
    seeds,
  }));
}

// The current result of a lobby: the placement of each slot, and who the
// result says played in each slot (a stale check, as for duels)
export interface LobbyResult {
  placements: readonly number[];
  entrants?: readonly (string | null)[];
}

export interface LobbyState {
  slots: SlotView[];
  outcome: OutcomeView;
}

// Layer 1 for a lobby: its slots are seeds, known from the start; it is
// decided by its result, won by the 1st place. Nobody loses: the full
// order is the placements.
export function computeLobby(
  seeds: readonly number[],
  participantOf: ReadonlyMap<number, string>,
  result: LobbyResult | undefined,
): LobbyState {
  const slots = seeds.map((seed): SlotView => {
    const participant = participantOf.get(seed) ?? null;
    return participant
      ? { participant, state: 'assigned', resolvedFrom: 'seed' }
      : { participant: null, state: 'open', resolvedFrom: 'none' };
  });
  const pending = { state: 'pending', winner: null, loser: null } as const;
  if (!result || slots.some((s) => s.state !== 'assigned')) {
    return { slots, outcome: pending };
  }
  if (
    result.entrants &&
    result.entrants.some((e, i) => e !== slots[i].participant)
  ) {
    return { slots, outcome: { state: 'stale', winner: null, loser: null } };
  }
  const first = result.placements.indexOf(1);
  return {
    slots,
    outcome: {
      state: 'decided',
      winner: slots[first]?.participant ?? null,
      loser: null,
    },
  };
}

// What separates a participant from the next one on the same points
export type FfaTiebreak = 'best_placement' | 'wins' | 'seed';

export interface LobbyFacts {
  round: number;
  // Who sits in each slot, null while unknown
  participants: readonly (string | null)[];
  // Placement of each slot, once the lobby is decided
  placements: readonly number[] | null;
}

export interface FfaRow {
  participant: string;
  rank: number;
  // Lobbies played, with a result
  played: number;
  // 1st places
  wins: number;
  points: number;
  // Best place in a lobby, null before the first result
  bestPlacement: number | null;
  // Last round the participant is in: below it after a cut
  lastRound: number;
  tiebreak: FfaTiebreak | null;
}

/**
 * Cumulative standings of an FFA stage. Participants cut from a round
 * come after everybody who plays it. Then by points, and between
 * participants on the same points: the best placement, the number of
 * wins, and last the seed, so the order is always complete.
 */
export function computeFfaStandings(
  // Participants of the stage, best seed first
  members: readonly string[],
  lobbies: readonly LobbyFacts[],
  scale: readonly number[],
): FfaRow[] {
  const rows = new Map(
    members.map((participant) => [
      participant,
      {
        participant,
        played: 0,
        wins: 0,
        points: 0,
        bestPlacement: null as number | null,
        lastRound: 0,
      },
    ]),
  );
  for (const lobby of lobbies) {
    lobby.participants.forEach((participant, i) => {
      const row = participant ? rows.get(participant) : undefined;
      if (!row) return;
      row.lastRound = Math.max(row.lastRound, lobby.round);
      const placement = lobby.placements?.[i];
      if (placement === undefined) return;
      row.played++;
      row.points += placementPoints(scale, placement);
      if (placement === 1) row.wins++;
      row.bestPlacement = Math.min(row.bestPlacement ?? placement, placement);
    });
  }
  const seed = new Map(members.map((m, i) => [m, i]));
  // A placement not reached yet comes after every real one
  const best = (row: { bestPlacement: number | null }) =>
    row.bestPlacement ?? Number.POSITIVE_INFINITY;
  const ordered = [...rows.values()].sort(
    (a, b) =>
      b.lastRound - a.lastRound ||
      b.points - a.points ||
      best(a) - best(b) ||
      b.wins - a.wins ||
      seed.get(a.participant)! - seed.get(b.participant)!,
  );
  return ordered.map((row, i) => {
    const next = ordered[i + 1];
    const level =
      next && next.lastRound === row.lastRound && next.points === row.points;
    return {
      ...row,
      rank: i + 1,
      tiebreak: !level
        ? null
        : best(row) !== best(next)
          ? 'best_placement'
          : row.wins !== next.wins
            ? 'wins'
            : 'seed',
    };
  });
}

// Why a list of placements cannot be a lobby's result, by slot index:
// each place from 1 to the number of slots, once
export function placementErrors(
  placements: readonly number[],
): Map<number, string> {
  const errors = new Map<number, string>();
  const seen = new Map<number, number>();
  placements.forEach((placement, i) => {
    if (placement < 1 || placement > placements.length) {
      errors.set(
        i,
        `placement must be between 1 and ${placements.length}, the number of teams in the lobby`,
      );
    } else if (seen.has(placement)) {
      errors.set(
        i,
        `placement ${placement} is already given to slot ${seen.get(placement)! + 1}: each place goes to one team`,
      );
    } else {
      seen.set(placement, i);
    }
  });
  return errors;
}
