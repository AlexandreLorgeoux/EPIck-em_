import type {
  PhaseFormat,
  SourceEntrant,
  SourceEventSummary,
  SourceSet,
  SourceSlot,
  SourceTournamentSummary,
} from '../source-types.js';
import { IMPORTABLE_FORMATS } from '../source-types.js';
import { startggUrl } from './startgg-link.js';

// start.gg's answers, as far as the import reads them. Everything may be
// missing: the shapes below are only guarded accessors, never trusted.
export type Node = Record<string, unknown>;

export const node = (value: unknown): Node =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Node)
    : {};
export const list = (value: unknown): Node[] =>
  Array.isArray(value) ? value.map(node) : [];
export const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim()
    ? value.trim()
    : typeof value === 'number'
      ? String(value)
      : null;
const int = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.trunc(value)
    : null;
// start.gg counts time in seconds
const date = (value: unknown): Date | null => {
  const seconds = int(value);
  return seconds === null ? null : new Date(seconds * 1000);
};
const iso = (value: unknown) => date(value)?.toISOString() ?? null;

const FORMATS: Record<string, PhaseFormat> = {
  SINGLE_ELIMINATION: 'single_elim',
  DOUBLE_ELIMINATION: 'double_elim',
  ROUND_ROBIN: 'round_robin',
  SWISS: 'swiss',
};

export const phaseFormat = (bracketType: unknown): PhaseFormat =>
  FORMATS[String(bracketType)] ?? 'other';

export function phaseSummary(phase: Node) {
  const format = phaseFormat(phase.bracketType);
  return {
    name: text(phase.name) ?? 'Phase',
    format,
    sourceFormat: text(phase.bracketType) ?? 'UNKNOWN',
    supported: IMPORTABLE_FORMATS.includes(format),
  };
}

export function eventSummary(event: Node): SourceEventSummary {
  const ref = text(event.slug) ?? '';
  return {
    ref,
    name: text(event.name) ?? ref,
    game: text(node(event.videogame).name),
    entrants: int(event.numEntrants) ?? 0,
    startsAt: iso(event.startAt),
    url: startggUrl(ref),
    phases: list(event.phases).map(phaseSummary),
  };
}

export function tournamentSummary(tournament: Node): SourceTournamentSummary {
  const ref = text(tournament.slug) ?? '';
  return {
    ref,
    name: text(tournament.name) ?? ref,
    url: startggUrl(ref),
    startsAt: iso(tournament.startAt),
    endsAt: iso(tournament.endAt),
    venue: venueOf(tournament),
    events: list(tournament.events).map(eventSummary),
  };
}

export function venueOf(tournament: Node) {
  const place = [text(tournament.city), text(tournament.countryCode)]
    .filter(Boolean)
    .join(', ');
  return text(tournament.venueAddress) ?? (place || null);
}

export function entrantOf(entrant: Node, phaseIds: string[]): SourceEntrant {
  const id = text(entrant.id) ?? '';
  const players = list(entrant.participants).map((p) => ({
    id: text(node(p.player).id) ?? text(p.id) ?? '',
    name: text(p.gamerTag) ?? text(entrant.name) ?? id,
  }));
  // The seed of the event: the one of its first phase
  const seeds = list(entrant.seeds);
  const first =
    seeds.find((s) => phaseIds.includes(text(node(s.phase).id) ?? '')) ??
    seeds[0];
  return {
    id,
    name: text(entrant.name) ?? players[0]?.name ?? id,
    seed: int(first?.seedNum),
    players,
  };
}

const PREREQ = { seed: 'seed', set: 'set', bye: 'bye' } as const;

function slotOf(slot: Node): SourceSlot {
  const kind = PREREQ[String(slot.prereqType) as keyof typeof PREREQ] ?? null;
  const score = int(node(node(node(slot.standing).stats).score).value);
  return {
    entrantId: text(node(slot.entrant).id),
    seed: int(node(slot.seed).seedNum),
    prereq: { kind, id: text(slot.prereqId) },
    // A negative score is how start.gg says "disqualified"
    score: score !== null && score >= 0 ? score : null,
  };
}

// start.gg's activity states: 3 is completed, 2 and 6 are being played
export function setOf(set: Node): SourceSet {
  const state = int(set.state);
  return {
    id: text(set.id) ?? '',
    round: int(set.round) ?? 0,
    identifier: text(set.identifier),
    label: text(set.fullRoundText),
    state:
      state === 3
        ? 'completed'
        : state === 2 || state === 6
          ? 'started'
          : 'pending',
    slots: list(set.slots).map(slotOf),
    winnerEntrantId: text(set.winnerId),
  };
}
