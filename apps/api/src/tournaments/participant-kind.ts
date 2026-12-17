import type { ParticipantKind } from '../generated/prisma/enums.js';

// Solo or team: set on the tournament, or else the game's. Tournaments
// created before it was set keep following their game.
export const participantKindOf = (tournament: {
  participantKind: ParticipantKind | null;
  game: { participantKind: ParticipantKind };
}): ParticipantKind =>
  tournament.participantKind ?? tournament.game.participantKind;
