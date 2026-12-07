import { fireEvent, render, screen } from '@testing-library/react-native';

import type { Leaderboard } from '@/lib/api/models';
import { LeaderboardList } from './leaderboard-list';

const board: Leaderboard = {
  version: 'v1',
  page: 1,
  pageSize: 20,
  total: 45,
  me: null,
  entries: [
    {
      rank: 1,
      user: { id: 'u1', displayName: 'Pronostiqueur Alpaga' },
      points: 10,
      correctPicks: 2,
      predictions: 4,
    },
    {
      rank: 2,
      user: { id: 'u2', displayName: 'Gecko Malin' },
      points: 8,
      correctPicks: 2,
      predictions: 4,
    },
    {
      rank: 3,
      user: { id: 'u3', displayName: 'Phoque Joyeux' },
      points: 8,
      correctPicks: 2,
      predictions: 4,
    },
  ],
};

describe('LeaderboardList', () => {
  it('reads each row as one accessible sentence', async () => {
    await render(<LeaderboardList board={board} page={1} onPage={jest.fn()} />);

    expect(
      screen.getByLabelText(
        'Rang 1. Pronostiqueur Alpaga. 10 points. 2 bons pronostics sur 4.',
      ),
    ).toBeTruthy();
    expect(screen.getByText('Gecko Malin')).toBeTruthy();
    expect(screen.getAllByText('2 sur 4 bons pronostics')).toHaveLength(3);
  });

  it('moves to the next page and stops at the first', async () => {
    const onPage = jest.fn();
    await render(<LeaderboardList board={board} page={1} onPage={onPage} />);

    expect(screen.getByText('Page 1 sur 3')).toBeTruthy();

    await fireEvent.press(screen.getByText('Page précédente'));
    expect(onPage).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByText('Page suivante'));
    expect(onPage).toHaveBeenCalledWith(2);
  });

  it('marks the signed-in user row', async () => {
    await render(
      <LeaderboardList
        board={{ ...board, me: board.entries[1] }}
        page={1}
        onPage={jest.fn()}
      />,
    );

    expect(screen.getByText('Gecko Malin (toi)')).toBeTruthy();
  });
});
