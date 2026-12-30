// What a tournament source gives the import, in one shape whatever the
// source. The import service only knows these types and the interface at
// the bottom: a new source is a new class that implements it, registered in
// SourcesModule (see docs/import-startgg.md).

export type SourceName = 'startgg';

// The format of a phase, as Oracup names it. `other` is a format the import
// does not know (race, ladder, custom schedule...): its event is refused.
export type PhaseFormat =
  'single_elim' | 'double_elim' | 'round_robin' | 'swiss' | 'other';

// The formats an import can build
export const IMPORTABLE_FORMATS: readonly PhaseFormat[] = [
  'single_elim',
  'double_elim',
  'round_robin',
];

export interface SourcePhaseSummary {
  name: string;
  format: PhaseFormat;
  // The name the source gives the format, shown when it is not supported
  sourceFormat: string;
  supported: boolean;
}

// What the admin sees before picking an event to import
export interface SourceEventSummary {
  // Identifies the event at the source (its slug)
  ref: string;
  name: string;
  game: string | null;
  entrants: number;
  startsAt: string | null;
  url: string;
  // Empty while the organizer has not generated the bracket: the event is
  // imported as upcoming
  phases: SourcePhaseSummary[];
}

export interface SourceTournamentSummary {
  ref: string;
  name: string;
  url: string;
  startsAt: string | null;
  endsAt: string | null;
  venue: string | null;
  events: SourceEventSummary[];
}

export interface SourceEntrant {
  id: string;
  name: string;
  // Rank given by the organizer, null when the event is not seeded
  seed: number | null;
  players: { id: string; name: string }[];
}

export interface SourceSlot {
  entrantId: string | null;
  seed: number | null;
  // Where the slot comes from: a seed, the winner or loser of another set
  prereq: { kind: 'seed' | 'set' | 'bye' | null; id: string | null };
  // Games won; null when the source did not report a score
  score: number | null;
}

export interface SourceSet {
  id: string;
  // Positive in the winners bracket, negative in the losers bracket
  round: number;
  identifier: string | null;
  label: string | null;
  state: 'pending' | 'started' | 'completed';
  slots: SourceSlot[];
  winnerEntrantId: string | null;
}

export interface SourceGroup {
  id: string;
  name: string;
  sets: SourceSet[];
}

export interface SourcePhase {
  id: string;
  name: string;
  format: PhaseFormat;
  sourceFormat: string;
  groups: SourceGroup[];
}

// A payload as the source sent it, kept to replay the import (SourceRecord)
export interface SourceRecordDraft {
  entityType: string;
  externalId: string;
  payload: unknown;
}

export interface SourceEvent {
  ref: string;
  name: string;
  url: string;
  game: { ref: string; name: string } | null;
  tournament: {
    name: string;
    startsAt: Date | null;
    endsAt: Date | null;
    venue: string | null;
    timezone: string | null;
  };
  // Players in a team, null for a solo event
  teamSize: number | null;
  entrants: SourceEntrant[];
  phases: SourcePhase[];
  records: SourceRecordDraft[];
}

export type SourceErrorCode =
  'not_configured' | 'not_found' | 'unreachable' | 'refused' | 'rate_limited';

// What the interface below implements
export interface TournamentSource {
  readonly name: SourceName;
  // The name shown to people: "start.gg"
  readonly label: string;
  // False when the server has no access to the source (no token): searching
  // and importing say so instead of failing
  configured(): boolean;
  // A link, or words: the tournaments found, with their events
  search(query: string): Promise<SourceTournamentSummary[]>;
  // Everything the import needs about one event
  fetchEvent(ref: string): Promise<SourceEvent>;
  // The public page of an event, for the link on its tournament page
  urlOf(ref: string): string;
}

// Injection token of the sources the app knows
export const TOURNAMENT_SOURCES = Symbol('TOURNAMENT_SOURCES');
