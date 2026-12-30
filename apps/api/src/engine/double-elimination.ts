import {
  matchKey,
  planSingleElimination,
  type BracketSide,
  type Feeder,
  type PlannedMatch,
} from './single-elimination.js';

// Double elimination (docs/tournament-formats.md): a participant is out
// after two lost matches. The winners bracket is the single-elimination
// bracket; its losers drop into the losers bracket; the two winners meet
// in the grand final.

export interface DoubleEliminationOptions {
  // Replay the grand final when the losers bracket side wins it, so the
  // winners bracket side also loses twice before being out
  grandFinalReset: boolean;
  // Where the losers of an odd winners round drop in: shifted by half the
  // round (ours), or reversed first and then shifted (what brackets imported
  // from another source do, see docs/import-startgg.md)
  oddDrops?: 'half_shift' | 'reverse_half_shift';
}

export function planDoubleElimination(
  participants: number,
  { grandFinalReset, oddDrops = 'half_shift' }: DoubleEliminationOptions,
): PlannedMatch[] {
  const winners = planSingleElimination(participants);
  const winnersRounds = Math.max(...winners.map((m) => m.round));
  const countIn = (round: number) =>
    winners.filter((m) => m.round === round).length;
  const winnersFinal = matchKey(winnersRounds, 1);

  const losers: PlannedMatch[] = [];
  const add = (round: number, slots: [Feeder, Feeder][]) =>
    slots.forEach((pair, i) =>
      losers.push({
        key: matchKey(round, i + 1, 'losers'),
        bracket: 'losers',
        round,
        position: i + 1,
        label: '',
        slots: pair,
      }),
    );
  const loser = (round: number, position: number): Feeder => ({
    kind: 'loser',
    match: matchKey(round, position),
  });
  const winner = (round: number, position: number): Feeder => ({
    kind: 'winner',
    match: matchKey(round, position, 'losers'),
  });

  if (winnersRounds >= 2) {
    // Losers bracket round 1: the losers of winners round 1, in pairs
    add(
      1,
      range(countIn(1) / 2).map((p) => [loser(1, 2 * p - 1), loser(1, 2 * p)]),
    );
    let round = 1;
    for (let w = 2; w <= winnersRounds; w++) {
      // Drop round: the losers of winners round w join the survivors.
      // Placement rule: reversed order, then halves swapped, alternately,
      // so a dropped participant does not meet again soon the part of the
      // bracket it came from
      const count = countIn(w);
      const shifted = (p: number) =>
        ((p - 1 + Math.floor(count / 2)) % count) + 1;
      const drop = (p: number) =>
        w % 2 === 0
          ? count + 1 - p
          : shifted(oddDrops === 'reverse_half_shift' ? count + 1 - p : p);
      round++;
      const dropRound = round;
      add(
        dropRound,
        range(count).map((p) => [winner(dropRound - 1, p), loser(w, drop(p))]),
      );
      // Then the survivors play each other, until one is left
      if (count > 1) {
        round++;
        add(
          round,
          range(count / 2).map((p) => [
            winner(dropRound, 2 * p - 1),
            winner(dropRound, 2 * p),
          ]),
        );
      }
    }
  }

  // With 2 participants there is no losers bracket: the loser of the only
  // match plays the grand final again
  const losersChampion: Feeder = losers.length
    ? { kind: 'winner', match: losers.at(-1)!.key }
    : { kind: 'loser', match: winnersFinal };
  const finalSlots: [Feeder, Feeder] = [
    { kind: 'winner', match: winnersFinal },
    losersChampion,
  ];
  const grandFinal: PlannedMatch[] = [
    {
      key: matchKey(1, 1, 'grand_final'),
      bracket: 'grand_final',
      round: 1,
      position: 1,
      label: '',
      slots: finalSlots,
    },
  ];
  if (grandFinalReset) {
    grandFinal.push({
      key: matchKey(2, 1, 'grand_final'),
      bracket: 'grand_final',
      round: 2,
      position: 1,
      label: '',
      slots: finalSlots,
      resetOf: grandFinal[0].key,
    });
  }

  return renumber([
    ...winners,
    ...withoutByeMatches([...losers, ...grandFinal], byeMatches(winners)),
  ]);
}

// Byes go to the top seeds in winners round 1, so some losers bracket
// slots never get anybody: the loser of a match with a bye. A losers
// bracket match left with one participant is removed, and that
// participant goes straight to the next match; a match left with nobody
// is removed too. `matches` are in play order.
function withoutByeMatches(
  matches: PlannedMatch[],
  // Winners bracket matches with a bye: they have no loser
  fromBye: Set<string>,
): PlannedMatch[] {
  // Removed losers bracket matches: who goes through instead, null if nobody
  const through = new Map<string, Feeder | null>();

  const resolve = (feeder: Feeder): Feeder | null => {
    if (feeder.kind === 'bye') return null;
    if (feeder.kind === 'loser' && fromBye.has(feeder.match)) return null;
    if (feeder.kind === 'winner' && through.has(feeder.match)) {
      return through.get(feeder.match)!;
    }
    return feeder;
  };

  const kept: PlannedMatch[] = [];
  // Rounds in order, so a removed match is known before it is read
  for (const match of matches) {
    const [first, second] = match.slots.map(resolve);
    if (first && second) {
      kept.push({ ...match, slots: [first, second] });
    } else {
      through.set(match.key, first ?? second);
    }
  }
  return kept;
}

const byeMatches = (winners: PlannedMatch[]) =>
  new Set(
    winners
      .filter((m) => m.slots.some((s) => s.kind === 'bye'))
      .map((m) => m.key),
  );

// Rounds and positions without gaps after removing matches, keys to
// match, and labels "Match 1", "Match 2"... in play order: winners
// bracket, losers bracket, grand final
function renumber(plan: PlannedMatch[]): PlannedMatch[] {
  const sides: BracketSide[] = ['winners', 'losers', 'grand_final'];
  const newKey = new Map<string, string>();
  const ordered: PlannedMatch[] = [];
  for (const bracket of sides) {
    const ofSide = plan.filter((m) => m.bracket === bracket);
    const rounds = [...new Set(ofSide.map((m) => m.round))].sort(
      (a, b) => a - b,
    );
    rounds.forEach((oldRound, i) => {
      ofSide
        .filter((m) => m.round === oldRound)
        .sort((a, b) => a.position - b.position)
        .forEach((m, j) => {
          const moved = { ...m, round: i + 1, position: j + 1 };
          moved.key = matchKey(moved.round, moved.position, bracket);
          newKey.set(m.key, moved.key);
          ordered.push(moved);
        });
    });
  }
  const rekey = (feeder: Feeder): Feeder =>
    feeder.kind === 'winner' || feeder.kind === 'loser'
      ? { ...feeder, match: newKey.get(feeder.match)! }
      : feeder;
  return ordered.map((m, i) => ({
    ...m,
    label: `Match ${i + 1}`,
    slots: m.slots.map(rekey) as [Feeder, Feeder],
    ...(m.resetOf ? { resetOf: newKey.get(m.resetOf)! } : {}),
  }));
}

const range = (count: number) => Array.from({ length: count }, (_, i) => i + 1);

// The round a match counts as when scoring predictions, so later matches
// are worth more (pointsForRound): a losers bracket match counts like the
// winners round of the participants it receives, the grand final like one
// more round than the winners final
export function scoringRound(
  match: Pick<PlannedMatch, 'bracket' | 'round'>,
  winnersRounds: number,
): number {
  switch (match.bracket) {
    case 'winners':
      return match.round;
    case 'losers':
      return Math.floor(match.round / 2) + 1;
    case 'grand_final':
      return winnersRounds + 1;
  }
}
