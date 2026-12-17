// Values shared by the create and edit bodies of a tournament
export const VENUE_MODES = ['online', 'onsite', 'mixed'] as const;
export const PARTICIPANT_KINDS = ['team', 'player'] as const;

export type VenueModeValue = (typeof VENUE_MODES)[number];
export type ParticipantKindValue = (typeof PARTICIPANT_KINDS)[number];
