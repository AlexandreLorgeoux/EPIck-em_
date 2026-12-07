import type { Bracket, BracketMatch } from './api/models';
import {
  feederMatch,
  formatDate,
  matchStatus,
  matchSummary,
  nextText,
  roundName,
  scoreText,
  slotName,
  slotText,
  statusLabels,
} from './format';

const team = (name: string) => ({ id: name, name, tag: null });

const played: BracketMatch = {
  id: 'm1',
  label: 'Match 1',
  position: 1,
  state: 'decided',
  hasResult: true,
  predictionLock: 'played',
  slots: [
    {
      position: 1,
      state: 'assigned',
      seed: 1,
      team: team('Alpha'),
      score: 3,
      winner: true,
    },
    {
      position: 2,
      state: 'assigned',
      seed: 2,
      team: team('Beta'),
      score: 1,
      winner: false,
    },
  ],
};

const waiting: BracketMatch = {
  id: 'm2',
  label: 'Match 2',
  position: 2,
  state: 'pending',
  hasResult: false,
  predictionLock: 'teams-unknown',
  slots: [
    { position: 1, state: 'open', seed: null, team: null, score: null, winner: false },
    { position: 2, state: 'open', seed: null, team: null, score: null, winner: false },
  ],
};

const final: BracketMatch = {
  id: 'm3',
  label: 'Match 3',
  position: 1,
  state: 'pending',
  hasResult: false,
  predictionLock: 'teams-unknown',
  slots: [
    { position: 1, state: 'open', seed: null, team: null, score: null, winner: false },
    { position: 2, state: 'open', seed: null, team: null, score: null, winner: false },
  ],
};

const bracket: Bracket = {
  stage: { id: 's1', name: 'Phase finale', format: 'single-elimination', seeding: 'manual' },
  rounds: [
    { round: 1, matches: [played, waiting] },
    { round: 2, matches: [final] },
  ],
};

describe('roundName', () => {
  it('names the last rounds from the final', () => {
    expect(roundName(1, 1)).toBe('Finale');
    expect(roundName(1, 2)).toBe('Demi-finales');
    expect(roundName(1, 3)).toBe('Quarts de finale');
    expect(roundName(1, 5)).toBe('Tour 1');
  });
});

describe('bracket navigation', () => {
  it('feeds the next round two matches at a time', () => {
    expect(feederMatch(bracket, 2, 1, 1)?.label).toBe('Match 1');
    expect(feederMatch(bracket, 2, 1, 2)?.label).toBe('Match 2');
    expect(feederMatch(bracket, 1, 1, 1)).toBeNull();
  });

  it('says where the winner goes', () => {
    expect(nextText(bracket, 1, 1)).toBe('Le vainqueur joue Match 3');
    expect(nextText(bracket, 2, 1)).toBe('Le vainqueur remporte le tournoi');
  });
});

describe('match words', () => {
  it('shows the score only once played', () => {
    expect(scoreText(played)).toBe('3 – 1');
    expect(scoreText(waiting)).toBe('');
  });

  it('names the state without relying on colour', () => {
    expect(matchStatus(played)).toBe('Terminé');
    expect(matchStatus(waiting)).toBe('En attente des équipes');
  });

  it('names the teams and the outcome', () => {
    expect(slotName(bracket, 1, played, 0)).toBe('Alpha');
    expect(slotName(bracket, 2, final, 0)).toBe('Vainqueur de Match 1');
    expect(slotText(bracket, 1, played, 1)).toBe(
      'Beta, éliminé, score 1',
    );
  });

  it('summarises a match in one sentence', () => {
    const summary = matchSummary(bracket, 1, played);
    expect(summary).toContain('Match 1');
    expect(summary).toContain('Alpha, vainqueur contre Beta, éliminé');
    expect(summary).toContain('score 3 – 1');
    expect(summary).toContain('Terminé');
    expect(summary).toContain('Le vainqueur joue Match 3');
  });
});

describe('dates and labels', () => {
  it('falls back to a dash without a date', () => {
    expect(formatDate(null)).toBe('—');
  });

  it('keeps the status labels in French', () => {
    expect(statusLabels.running).toBe('En cours');
    expect(statusLabels.finished).toBe('Terminé');
  });
});
