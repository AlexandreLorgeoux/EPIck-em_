import type {
  RegistrationMode,
  RegistrationStatus,
  TournamentLifecycle,
} from '../generated/prisma/enums.js';

// Registrations that hold a place: the waiting list starts when they fill
// the tournament
export const COUNTED_STATUSES: RegistrationStatus[] = [
  'registered',
  'checked_in',
];

// Entries a team or a player can still take back, or an admin answer
export const WITHDRAWABLE_STATUSES: RegistrationStatus[] = [
  'pending',
  'registered',
  'waitlisted',
  'checked_in',
];

export const hasRoom = (capacity: number | null, taken: number) =>
  capacity === null || taken < capacity;

// What a new registration becomes: it waits for approval when the admin
// approves each one, otherwise it takes a place or the waiting list
export function statusOnRequest(
  mode: RegistrationMode,
  capacity: number | null,
  taken: number,
): RegistrationStatus {
  if (mode === 'approval') return 'pending';
  return hasRoom(capacity, taken) ? 'registered' : 'waitlisted';
}

// What an accepted entry becomes
export function statusOnApproval(
  capacity: number | null,
  taken: number,
): RegistrationStatus {
  return hasRoom(capacity, taken) ? 'registered' : 'waitlisted';
}

export interface RosterLimits {
  teamMinStarters: number;
  teamMaxStarters: number;
  teamMaxSubstitutes: number;
}

// Why a roster does not fit the tournament, in words for the captain; null
// when it fits
export function rosterProblem(
  roster: { starters: number; substitutes: number },
  limits: RosterLimits,
): string | null {
  const { teamMinStarters: min, teamMaxStarters: max } = limits;
  const subs = limits.teamMaxSubstitutes;
  if (roster.starters < min || roster.starters > max) {
    const range = min === max ? `${min}` : `between ${min} and ${max}`;
    return `The roster needs ${range} starter(s): it has ${roster.starters}`;
  }
  if (roster.substitutes > subs) {
    return `The roster allows at most ${subs} substitute(s): it has ${roster.substitutes}`;
  }
  return null;
}

export type ClosedReason = 'not_published' | 'started' | 'archived';

// Registration is open from the publication until the first stage starts:
// when the bracket is generated, or when the tournament's start date has
// passed on the server clock. Never the client's.
export function closedReason(
  tournament: { lifecycle: TournamentLifecycle; startsAt: Date | null },
  hasMatches: boolean,
  now: Date = new Date(),
): ClosedReason | null {
  if (tournament.lifecycle === 'draft') return 'not_published';
  if (tournament.lifecycle === 'archived') return 'archived';
  if (hasMatches) return 'started';
  if (tournament.startsAt && tournament.startsAt <= now) return 'started';
  return null;
}
