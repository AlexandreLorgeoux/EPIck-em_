import type {
  Bracket,
  BracketMatch,
  MatchState,
  TournamentStatus,
} from './api/models';

export const statusLabels: Record<TournamentStatus, string> = {
  draft: 'Brouillon',
  running: 'En cours',
  finished: 'Terminé',
};

// "5 déc. 2026, 15:00", or a dash when the date is not set
export function formatDate(value: string | null): string {
  if (!value) return '—';
  try {
    return new Intl.DateTimeFormat('fr-FR', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(value));
  } catch {
    return new Date(value).toLocaleString('fr-FR');
  }
}

// "5 déc. 2026", for a tournament header where the hour matters less
export function formatDay(value: string | null): string {
  if (!value) return 'date à confirmer';
  try {
    return new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long' }).format(
      new Date(value),
    );
  } catch {
    return new Date(value).toLocaleDateString('fr-FR');
  }
}

// Name of a round from its distance to the final: "Finale", "Demi-finales"
export function roundName(round: number, rounds: number) {
  const fromFinal = rounds - round;
  if (fromFinal === 0) return 'Finale';
  if (fromFinal === 1) return 'Demi-finales';
  if (fromFinal === 2) return 'Quarts de finale';
  return `Tour ${round}`;
}

export const isBye = (match: BracketMatch) =>
  match.slots.some((slot) => slot.state === 'bye');

// Whether a result can be entered or corrected now
export const isPlayable = (match: BracketMatch) =>
  !isBye(match) && match.slots.every((slot) => slot.state === 'assigned');

// The state of a match in words, so it never relies on colour
export function matchStatus(match: BracketMatch): string {
  if (isBye(match)) return 'Sans adversaire';
  const states: Record<MatchState, string> = {
    pending: isPlayable(match) ? 'À jouer' : 'En attente des équipes',
    decided: 'Terminé',
    stale: 'À corriger : les équipes ont changé',
    conflict: 'Résultat incohérent : à corriger',
    void: 'Annulé',
  };
  return states[match.state];
}

export const needsAttention = (match: BracketMatch) =>
  match.state === 'stale' || match.state === 'conflict';

// Where the winner of a match goes; null for the final
export function nextMatch(
  bracket: Bracket,
  round: number,
  position: number,
): BracketMatch | null {
  const next = bracket.rounds.find((r) => r.round === round + 1);
  return (
    next?.matches.find((m) => m.position === Math.ceil(position / 2)) ?? null
  );
}

// The match whose winner takes a slot; null in the first round
export function feederMatch(
  bracket: Bracket,
  round: number,
  position: number,
  slot: number,
): BracketMatch | null {
  const previous = bracket.rounds.find((r) => r.round === round - 1);
  const feeder = 2 * (position - 1) + slot;
  return previous?.matches.find((m) => m.position === feeder) ?? null;
}

// The path of the bracket in words: "Le vainqueur joue Match 5"
export function nextText(bracket: Bracket, round: number, position: number) {
  const next = nextMatch(bracket, round, position);
  return next
    ? `Le vainqueur joue ${next.label}`
    : 'Le vainqueur remporte le tournoi';
}

// "3 – 1", or nothing before the match is played
export const scoreText = (match: BracketMatch) =>
  match.hasResult ? match.slots.map((slot) => slot.score ?? 0).join(' – ') : '';

// What the slot shows: a team, a bye, or the match that feeds it
export function slotName(
  bracket: Bracket,
  round: number,
  match: BracketMatch,
  slotIndex: number,
): string {
  const slot = match.slots[slotIndex];
  if (!slot) return 'Équipe inconnue';
  if (slot.state === 'bye') return 'Exempt';
  if (!slot.team) {
    const feeder = feederMatch(bracket, round, match.position, slot.position);
    return feeder ? `Vainqueur de ${feeder.label}` : 'À déterminer';
  }
  return slot.team.name;
}

// A team in a slot, as the screen reader should hear it
export function slotText(
  bracket: Bracket,
  round: number,
  match: BracketMatch,
  slotIndex: number,
): string {
  const slot = match.slots[slotIndex];
  const name = slotName(bracket, round, match, slotIndex);
  if (slot && slot.team && match.hasResult && match.state === 'decided') {
    return `${name}, ${slot.winner ? 'vainqueur' : 'éliminé'}, score ${slot.score ?? 0}`;
  }
  return name;
}

// One sentence per match, for a card read as a whole by TalkBack
export function matchSummary(
  bracket: Bracket,
  round: number,
  match: BracketMatch,
): string {
  const decided = match.state === 'decided' && match.hasResult;
  const teams = match.slots
    .map((slot, index) => {
      const name = slotName(bracket, round, match, index);
      if (decided && slot.team) {
        return `${name}, ${slot.winner ? 'vainqueur' : 'éliminé'}`;
      }
      return name;
    })
    .join(' contre ');
  const score = match.hasResult ? `, score ${scoreText(match)}` : '';
  return `${match.label}. ${teams}${score}. ${matchStatus(match)}. ${nextText(
    bracket,
    round,
    match.position,
  )}.`;
}
