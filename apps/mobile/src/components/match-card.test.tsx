import { render, screen } from '@testing-library/react-native';

import type { Bracket } from '@/lib/api/models';
import { MatchCard } from './match-card';

const bracket: Bracket = {
  stage: {
    id: 's1',
    name: 'Phase finale',
    format: 'single-elimination',
    seeding: 'manual',
  },
  rounds: [
    {
      round: 1,
      matches: [
        {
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
              team: { id: 't1', name: 'Hérissons', tag: null },
              score: 3,
              winner: true,
            },
            {
              position: 2,
              state: 'assigned',
              seed: 2,
              team: { id: 't2', name: 'Lynx', tag: null },
              score: 1,
              winner: false,
            },
          ],
        },
      ],
    },
    {
      round: 2,
      matches: [
        {
          id: 'm2',
          label: 'Match 2',
          position: 1,
          state: 'pending',
          hasResult: false,
          predictionLock: 'teams-unknown',
          slots: [
            {
              position: 1,
              state: 'open',
              seed: null,
              team: null,
              score: null,
              winner: false,
            },
            {
              position: 2,
              state: 'open',
              seed: null,
              team: null,
              score: null,
              winner: false,
            },
          ],
        },
      ],
    },
  ],
};

describe('MatchCard', () => {
  it('states the winner and the loser in words, not colour only', async () => {
    await render(
      <MatchCard
        bracket={bracket}
        round={1}
        match={bracket.rounds[0].matches[0]}
      />,
    );

    expect(screen.getByText('Vainqueur')).toBeTruthy();
    expect(screen.getByText('Éliminé')).toBeTruthy();
    expect(
      screen.getByLabelText(
        'Match 1. Hérissons, vainqueur contre Lynx, éliminé, score 3 – 1. Terminé. Le vainqueur joue Match 2.',
      ),
    ).toBeTruthy();
  });

  it('names the match that feeds an empty slot', async () => {
    await render(
      <MatchCard
        bracket={bracket}
        round={2}
        match={bracket.rounds[1].matches[0]}
      />,
    );

    expect(screen.getAllByText('Vainqueur de Match 1')).toHaveLength(1);
    expect(screen.getByText('À déterminer')).toBeTruthy();
    expect(screen.getByText('En attente des équipes')).toBeTruthy();
  });
});
