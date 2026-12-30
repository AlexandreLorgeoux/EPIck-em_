import { planDoubleElimination } from '../src/engine/double-elimination.js';
import { planRoundRobin, snakeGroups } from '../src/engine/round-robin.js';
import {
  planSingleElimination,
  type Feeder,
  type PlannedMatch,
} from '../src/engine/single-elimination.js';
import type {
  PhaseFormat,
  SourceEntrant,
  SourceEvent,
  SourceGroup,
  SourceSet,
  SourceSlot,
} from '../src/sources/source-types.js';

// Invented events in the shape a source gives them (SourceEvent), built from
// our own engine, so the tests need no network and no real tournament. The
// better seed always wins; a match won 2-0 or 2-1.

export interface FixtureOptions {
  format?: Exclude<PhaseFormat, 'swiss' | 'other'>;
  entrants?: number;
  // Round robin: how many groups
  groups?: number;
  // How many matches are played, all of them when left out
  played?: number;
  // Team events: players in a team
  teamSize?: number | null;
  name?: string;
  // No bracket yet (the organizer has not generated it)
  noBracket?: boolean;
  // Seeds the source does not give
  unseeded?: boolean;
}

const pad = (n: number) => String(n).padStart(2, '0');

export function sourceEntrants(
  count: number,
  teamSize: number | null = null,
  unseeded = false,
): SourceEntrant[] {
  return Array.from({ length: count }, (_, i) => {
    const seed = i + 1;
    const players = Array.from({ length: teamSize ?? 1 }, (_, p) => ({
      id: `p${pad(seed)}${p ? `-${p}` : ''}`,
      name: teamSize ? `Joueur ${pad(seed)}-${p + 1}` : `Joueur ${pad(seed)}`,
    }));
    return {
      id: `e${pad(seed)}`,
      name: teamSize ? `Equipe ${pad(seed)}` : `Joueur ${pad(seed)}`,
      seed: unseeded ? null : seed,
      players,
    };
  });
}

const entrantId = (seed: number) => `e${pad(seed)}`;

// The sets of an elimination bracket, as the source would number them
function eliminationSets(
  matches: PlannedMatch[],
  winnersRounds: number,
  played: number,
): SourceSet[] {
  const byKey = new Map(matches.map((m) => [m.key, m]));
  const hasBye = (m: PlannedMatch) => m.slots.some((f) => f.kind === 'bye');
  // As the source numbers them: the losers rounds start at -3, the losers
  // of the first round are sets of a hidden round -2 that it never returns,
  // and ids read "<bracket>_<round>_<index>"
  const roundOf = (m: PlannedMatch) =>
    m.bracket === 'winners'
      ? m.round
      : m.bracket === 'losers'
        ? -(m.round + 2)
        : winnersRounds + m.round;
  const setId = (m: PlannedMatch) =>
    `preview_1_${roundOf(m)}_${m.position - 1}`;

  type Who = { seed: number } | null;
  const winners = new Map<string, Who>();
  const losers = new Map<string, Who>();
  const done = new Set<string>();
  let budget = played;

  // Who is in a slot, and where the slot comes from
  const source = (
    feeder: Feeder,
  ): { seed: Who; slot: SourceSlot['prereq'] } => {
    if (feeder.kind === 'seed') {
      return {
        seed: { seed: feeder.seed },
        slot: { kind: 'seed', id: `seed-${feeder.seed}` },
      };
    }
    if (feeder.kind === 'bye')
      return { seed: null, slot: { kind: 'bye', id: null } };
    if (feeder.kind === 'rank') {
      return { seed: null, slot: { kind: null, id: null } };
    }
    const from = byKey.get(feeder.match)!;
    // A match with a bye is not a set: its winner comes straight through
    if (hasBye(from)) {
      const through = from.slots.find((f) => f.kind !== 'bye')!;
      return feeder.kind === 'winner'
        ? source(through)
        : { seed: null, slot: { kind: 'bye', id: null } };
    }
    const map = feeder.kind === 'winner' ? winners : losers;
    const hiddenLoser =
      feeder.kind === 'loser' && from.bracket === 'winners' && from.round === 1;
    return {
      seed: map.get(from.key) ?? null,
      slot: {
        kind: 'set',
        id: hiddenLoser ? `preview_1_-2_${from.position - 1}` : setId(from),
      },
    };
  };

  // Plays matches whose two teams are known, in the order of the plan
  const order = [...matches];
  let progressed = true;
  while (progressed && budget > 0) {
    progressed = false;
    for (const m of order) {
      if (budget <= 0) break;
      if (hasBye(m) || done.has(m.key) || m.resetOf) continue;
      const [a, b] = m.slots.map((f) => source(f).seed);
      if (!a || !b) continue;
      const [win, lose] = a.seed < b.seed ? [a, b] : [b, a];
      winners.set(m.key, win);
      losers.set(m.key, lose);
      done.add(m.key);
      budget--;
      progressed = true;
    }
  }

  const label = (m: PlannedMatch) =>
    m.bracket === 'winners'
      ? `Winners Round ${m.round}`
      : m.bracket === 'losers'
        ? `Losers Round ${m.round}`
        : m.round === 1
          ? 'Grand Final'
          : 'Grand Final Reset';

  return matches
    .filter((m) => !hasBye(m))
    .map((m, i): SourceSet => {
      // The reset is fed by the grand final it repeats, in both slots
      const feeders: Feeder[] = m.resetOf
        ? [
            { kind: 'winner', match: m.resetOf },
            { kind: 'winner', match: m.resetOf },
          ]
        : m.slots;
      const slots = feeders.map((feeder): SourceSlot => {
        const { seed, slot } = source(feeder);
        const win = winners.get(m.key);
        const lose = losers.get(m.key);
        const finished = done.has(m.key);
        const mine = seed?.seed;
        // Better seed wins 2-0, or 2-1 when the seeds are close
        const closeGame = win && lose ? Math.abs(win.seed - lose.seed) % 2 : 0;
        return {
          entrantId: seed ? entrantId(seed.seed) : null,
          seed: slot.kind === 'seed' ? (mine ?? null) : null,
          prereq: slot,
          score: finished ? (mine === win?.seed ? 2 : closeGame) : null,
        };
      });
      const win = winners.get(m.key);
      return {
        id: setId(m),
        round: roundOf(m),
        identifier: String.fromCharCode(65 + (i % 26)),
        label: label(m),
        state: done.has(m.key) ? 'completed' : 'pending',
        slots,
        winnerEntrantId: done.has(m.key) && win ? entrantId(win.seed) : null,
      };
    });
}

export function sourceEvent(options: FixtureOptions = {}): SourceEvent {
  const {
    format = 'single_elim',
    entrants: count = 8,
    groups = 2,
    played = Number.POSITIVE_INFINITY,
    teamSize = null,
    name = 'Coupe Test',
    noBracket = false,
    unseeded = false,
  } = options;
  const entrants = sourceEntrants(count, teamSize, unseeded);

  let phaseGroups: SourceGroup[] = [];
  if (!noBracket && format === 'round_robin') {
    const seedGroups = snakeGroups(count, groups);
    const plan = planRoundRobin(seedGroups).matches;
    let left = played;
    phaseGroups = seedGroups.map((_, g) => ({
      id: `group-${g + 1}`,
      name: String.fromCharCode(65 + g),
      sets: plan
        .filter((m) => m.group === g)
        .map((m, i): SourceSet => {
          const [a, b] = m.slots.map((f) => (f.kind === 'seed' ? f.seed : 0));
          const finished = left-- > 0;
          const win = Math.min(a, b);
          const score = (seed: number) =>
            finished ? (seed === win ? 2 : (a + b) % 2) : null;
          return {
            id: `set-${g}-${m.key}`,
            round: m.round,
            identifier: String.fromCharCode(65 + (i % 26)),
            label: `Round ${m.round}`,
            state: finished ? 'completed' : 'pending',
            slots: [a, b].map((seed) => ({
              entrantId: entrantId(seed),
              seed,
              prereq: { kind: 'seed' as const, id: `seed-${seed}` },
              score: score(seed),
            })),
            winnerEntrantId: finished ? entrantId(win) : null,
          };
        }),
    }));
  } else if (!noBracket) {
    const winnersRounds = Math.max(
      ...planSingleElimination(count).map((m) => m.round),
    );
    const matches =
      format === 'double_elim'
        ? planDoubleElimination(count, {
            grandFinalReset: true,
            oddDrops: 'reverse_half_shift',
          })
        : planSingleElimination(count);
    phaseGroups = [
      {
        id: 'group-1',
        name: '1',
        sets: eliminationSets(matches, winnersRounds, played),
      },
    ];
  }

  return {
    ref: 'tournament/coupe-test/event/principal',
    name,
    url: 'https://www.start.gg/tournament/coupe-test/event/principal',
    game: { ref: '1', name: 'Jeu Test' },
    tournament: {
      name: 'Coupe Test',
      startsAt: new Date('2027-02-06T10:00:00Z'),
      endsAt: new Date('2027-02-07T18:00:00Z'),
      venue: 'Salle des fetes, Lyon',
      timezone: 'Europe/Paris',
    },
    teamSize,
    entrants,
    phases: noBracket
      ? []
      : [
          {
            id: 'phase-1',
            name: 'Phase 1',
            format,
            sourceFormat: format.toUpperCase(),
            groups: phaseGroups,
          },
        ],
    records: [
      { entityType: 'event', externalId: '1', payload: { id: 1, name } },
      ...entrants.map((e) => ({
        entityType: 'entrant',
        externalId: e.id,
        payload: { id: e.id, name: e.name },
      })),
    ],
  };
}
