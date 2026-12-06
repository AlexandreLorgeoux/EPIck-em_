import { matchKey, type PlannedMatch } from './single-elimination.js';

// Round robin (docs/tournament-formats.md): participants are split into
// groups, and everyone meets everyone in their group once. Pure, like the
// rest of the engine.

// Seeds split into `groups` groups by a snake: with 3 groups, seeds 1, 2,
// 3 open groups A, B, C, then 4, 5, 6 go to C, B, A, and so on, so every
// group gets a fair share of strong and weak seeds
export function snakeGroups(participants: number, groups: number): number[][] {
  if (!Number.isInteger(groups) || groups < 1) {
    throw new Error('A round robin needs at least 1 group');
  }
  if (participants < 2 * groups) {
    throw new Error('Each group needs at least 2 participants');
  }
  const result: number[][] = Array.from({ length: groups }, () => []);
  for (let i = 0; i < participants; i++) {
    const row = Math.floor(i / groups);
    const column = i % groups;
    result[row % 2 === 0 ? column : groups - 1 - column].push(i + 1);
  }
  return result;
}

export interface RoundRobinPlan {
  matches: PlannedMatch[];
  // Who sits out each round of a group with an odd number of participants
  rests: { group: number; round: number; seed: number }[];
}

// The matches of every group, by the circle method: with k participants
// (k + 1 when odd, the extra place being a rest), k - 1 rounds where
// everybody plays once. Matches are numbered round by round, group by
// group, so "Match 1" is played first.
export function planRoundRobin(groups: number[][]): RoundRobinPlan {
  if (!groups.length || groups.some((g) => g.length < 2)) {
    throw new Error('Each group needs at least 2 participants');
  }
  const byRound = new Map<
    number,
    { group: number; first: number; second: number }[]
  >();
  const rests: RoundRobinPlan['rests'] = [];

  groups.forEach((seeds, group) => {
    // null is the rest: whoever faces it does not play that round
    const circle: (number | null)[] =
      seeds.length % 2 ? [...seeds, null] : [...seeds];
    const size = circle.length;
    for (let round = 1; round < size; round++) {
      for (let i = 0; i < size / 2; i++) {
        let first = circle[i];
        let second = circle[size - 1 - i];
        // The fixed participant swaps sides every other round, so nobody
        // is always slot 1
        if (i === 0 && round % 2 === 0) [first, second] = [second, first];
        if (first === null || second === null) {
          rests.push({ group, round, seed: (first ?? second)! });
          continue;
        }
        const list = byRound.get(round) ?? [];
        list.push({ group, first, second });
        byRound.set(round, list);
      }
      // Rotate every place but the first
      circle.splice(1, 0, circle.pop()!);
    }
  });

  const matches: PlannedMatch[] = [];
  let number = 1;
  for (const round of [...byRound.keys()].sort((a, b) => a - b)) {
    byRound.get(round)!.forEach((pair, i) => {
      matches.push({
        key: matchKey(round, i + 1),
        bracket: 'winners',
        round,
        position: i + 1,
        label: `Match ${number++}`,
        group: pair.group,
        slots: [
          { kind: 'seed', seed: pair.first },
          { kind: 'seed', seed: pair.second },
        ],
      });
    });
  }
  return { matches, rests };
}

export interface PointsScale {
  win: number;
  draw: number;
  loss: number;
}

// Football-style points when the stage sets none
export const DEFAULT_POINTS: PointsScale = { win: 3, draw: 1, loss: 0 };

// A match of the group as layer 1 left it
export interface GroupMatch {
  participants: readonly [string | null, string | null];
  // Only decided matches count; a draw is decided with no winner
  decided: boolean;
  winner: string | null;
  // Score of the result, in slot order
  score: readonly [number, number] | null;
}

export type Tiebreak =
  'buchholz' | 'head_to_head' | 'round_difference' | 'rounds_won' | 'seed';

export interface StandingRow {
  participant: string;
  rank: number;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  roundsWon: number;
  roundsLost: number;
  points: number;
  // Swiss: points of the opponents met; null for a round robin
  buchholz: number | null;
  // Why this row is ahead of the next one on the same points, null when
  // the points already separate them or for the last row
  tiebreak: Tiebreak | null;
}

export interface StandingOptions {
  // Swiss: byes per participant, each one a win without rounds
  byes?: ReadonlyMap<string, number>;
  // Swiss: the Buchholz score separates participants on the same points,
  // before head-to-head
  buchholz?: boolean;
}

/**
 * Standings of one group. Ranked by points, then, between participants
 * on the same points: the points of the matches between them
 * (head-to-head), the round difference, the rounds won, and last the seed,
 * so the order is always complete and the same for the same input.
 * A Swiss stage reads the Buchholz score first: the sum of the points of
 * the opponents met, so the harder schedule goes ahead.
 */
export function computeStandings(
  // Participants of the group, best seed first
  members: readonly string[],
  matches: readonly GroupMatch[],
  scale: PointsScale,
  options: StandingOptions = {},
): StandingRow[] {
  const inGroup = new Set(members);
  const played = matches.filter(
    (m): m is GroupMatch & { score: readonly [number, number] } =>
      m.decided &&
      m.score !== null &&
      m.participants.every((p) => p !== null && inGroup.has(p)),
  );
  const tally = (among: ReadonlySet<string>) => {
    const rows = new Map(
      [...among].map((p) => [
        p,
        {
          played: 0,
          wins: 0,
          draws: 0,
          losses: 0,
          roundsWon: 0,
          roundsLost: 0,
          points: 0,
        },
      ]),
    );
    for (const match of played) {
      const [a, b] = match.participants as [string, string];
      if (!among.has(a) || !among.has(b)) continue;
      match.participants.forEach((p, i) => {
        const row = rows.get(p!)!;
        row.played++;
        row.roundsWon += match.score[i];
        row.roundsLost += match.score[1 - i];
        if (match.winner === null) {
          row.draws++;
          row.points += scale.draw;
        } else if (match.winner === p) {
          row.wins++;
          row.points += scale.win;
        } else {
          row.losses++;
          row.points += scale.loss;
        }
      });
    }
    return rows;
  };

  const overall = tally(inGroup);
  for (const [p, count] of options.byes ?? []) {
    const row = overall.get(p);
    if (!row) continue;
    row.played += count;
    row.wins += count;
    row.points += count * scale.win;
  }
  const buchholz = new Map(members.map((p) => [p, 0]));
  for (const match of played) {
    const [a, b] = match.participants as [string, string];
    buchholz.set(a, buchholz.get(a)! + overall.get(b)!.points);
    buchholz.set(b, buchholz.get(b)! + overall.get(a)!.points);
  }
  const seedOf = new Map(members.map((p, i) => [p, i]));
  const ordered = [...members].sort(
    (a, b) => overall.get(b)!.points - overall.get(a)!.points,
  );

  // Head-to-head is read among everybody level until then: on the same
  // points, and the same Buchholz score in a Swiss stage
  const level = (p: string) =>
    options.buchholz
      ? `${overall.get(p)!.points}:${buchholz.get(p)}`
      : `${overall.get(p)!.points}`;
  const headToHead = new Map<string, number>();
  for (const key of new Set(ordered.map(level))) {
    const tied = new Set(ordered.filter((p) => level(p) === key));
    const mini = tally(tied);
    for (const p of tied) headToHead.set(p, mini.get(p)!.points);
  }

  type Criterion = [Tiebreak, (p: string) => number];
  const criteria: Criterion[] = [
    ...(options.buchholz
      ? [['buchholz', (p) => buchholz.get(p)!] satisfies Criterion]
      : []),
    ['head_to_head', (p) => headToHead.get(p)!],
    [
      'round_difference',
      (p) => overall.get(p)!.roundsWon - overall.get(p)!.roundsLost,
    ],
    ['rounds_won', (p) => overall.get(p)!.roundsWon],
    // Lower seed index first: negated so that higher is better
    ['seed', (p) => -seedOf.get(p)!],
  ];
  ordered.sort((a, b) => {
    const byPoints = overall.get(b)!.points - overall.get(a)!.points;
    if (byPoints) return byPoints;
    for (const [, value] of criteria) {
      const diff = value(b) - value(a);
      if (diff) return diff;
    }
    return 0;
  });

  return ordered.map((participant, i) => {
    const next = ordered[i + 1];
    const row = overall.get(participant)!;
    const tiebreak =
      next && overall.get(next)!.points === row.points
        ? criteria.find(([, value]) => value(participant) !== value(next))![0]
        : null;
    return {
      participant,
      rank: i + 1,
      ...row,
      buchholz: options.buchholz ? buchholz.get(participant)! : null,
      tiebreak,
    };
  });
}
