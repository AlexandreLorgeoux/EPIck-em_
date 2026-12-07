import { describe, expect, it } from '@jest/globals';
import {
  computeFfaStandings,
  computeLobby,
  DEFAULT_PLACEMENT_POINTS,
  placementErrors,
  placementPoints,
  planLobbies,
  roundSizes,
} from './ffa.js';

// Seed n is played by "Tn"
const teams = (n: number) =>
  new Map(Array.from({ length: n }, (_, i) => [i + 1, `T${i + 1}`]));

describe('placementPoints', () => {
  it('reads the scale, and gives 0 past its end', () => {
    expect(placementPoints(DEFAULT_PLACEMENT_POINTS, 1)).toBe(10);
    expect(placementPoints(DEFAULT_PLACEMENT_POINTS, 7)).toBe(1);
    expect(placementPoints(DEFAULT_PLACEMENT_POINTS, 8)).toBe(0);
    expect(placementPoints([5, 0, 3], 3)).toBe(3);
  });
});

describe('roundSizes', () => {
  it('keeps everybody until a cut', () => {
    expect(roundSizes(20, 4, [{ afterRound: 2, keep: 8 }])).toEqual([
      20, 20, 8, 8,
    ]);
    expect(roundSizes(6, 2, [])).toEqual([6, 6]);
  });
});

describe('planLobbies', () => {
  it('puts up to the lobby size in one lobby', () => {
    expect(planLobbies([1, 2, 3, 4], 16, 1, 1)).toEqual([
      { round: 1, position: 1, label: 'Lobby 1', seeds: [1, 2, 3, 4] },
    ]);
  });

  it('deals the ranking by snake into balanced lobbies', () => {
    const lobbies = planLobbies([1, 2, 3, 4, 5, 6, 7], 4, 2, 3);
    expect(lobbies.map((l) => l.seeds)).toEqual([
      [1, 4, 5],
      [2, 3, 6, 7],
    ]);
    expect(lobbies.map((l) => l.label)).toEqual(['Lobby 3', 'Lobby 4']);
    // 17 teams in lobbies of 16 at most: 9 and 8, never one alone
    expect(
      planLobbies(
        Array.from({ length: 17 }, (_, i) => i + 1),
        16,
        1,
        1,
      ).map((l) => l.seeds.length),
    ).toEqual([9, 8]);
  });
});

describe('computeLobby', () => {
  it('waits for the result, then crowns the 1st place', () => {
    expect(computeLobby([1, 2, 3], teams(3), undefined).outcome.state).toBe(
      'pending',
    );
    const { slots, outcome } = computeLobby([3, 1, 2], teams(3), {
      placements: [2, 3, 1],
    });
    expect(slots.map((s) => s.participant)).toEqual(['T3', 'T1', 'T2']);
    expect(outcome).toEqual({ state: 'decided', winner: 'T2', loser: null });
  });

  it('flags a result naming other teams as stale', () => {
    expect(
      computeLobby([1, 2], teams(2), {
        placements: [1, 2],
        entrants: ['T1', 'T9'],
      }).outcome.state,
    ).toBe('stale');
  });
});

describe('computeFfaStandings', () => {
  const scale = [10, 6, 4, 0];
  const members = ['A', 'B', 'C', 'D'];

  it('sums the points of every round', () => {
    const rows = computeFfaStandings(
      members,
      [
        { round: 1, participants: members, placements: [1, 2, 3, 4] },
        { round: 2, participants: members, placements: [4, 1, 2, 3] },
      ],
      scale,
    );
    expect(
      rows.map((r) => [r.participant, r.points, r.wins, r.bestPlacement]),
    ).toEqual([
      ['B', 16, 1, 1],
      ['A', 10, 1, 1],
      ['C', 10, 0, 2],
      ['D', 4, 0, 3],
    ]);
  });

  it('separates participants on the same points by their best placement', () => {
    const rows = computeFfaStandings(
      members,
      [
        { round: 1, participants: members, placements: [1, 2, 3, 4] },
        { round: 2, participants: members, placements: [2, 3, 4, 1] },
      ],
      // The first three places are worth the same
      [5, 5, 5, 0],
    );
    expect(
      rows.map((r) => [r.participant, r.points, r.bestPlacement, r.tiebreak]),
    ).toEqual([
      ['A', 10, 1, 'best_placement'],
      ['B', 10, 2, null],
      ['D', 5, 1, 'best_placement'],
      ['C', 5, 3, null],
    ]);
  });

  it('separates participants on the same points by their wins', () => {
    const rows = computeFfaStandings(
      ['A', 'B'],
      [
        { round: 1, participants: ['A', 'B'], placements: [1, 2] },
        { round: 2, participants: ['A', 'B'], placements: [1, 2] },
        { round: 3, participants: ['A', 'B'], placements: [2, 1] },
      ],
      // 1st and 2nd are worth the same: both on 6, both once 1st at best
      [2, 2],
    );
    expect(rows.map((r) => [r.participant, r.wins, r.tiebreak])).toEqual([
      ['A', 2, 'wins'],
      ['B', 1, null],
    ]);
  });

  it('ranks the teams cut from a round after those who play it', () => {
    const rows = computeFfaStandings(
      members,
      [
        { round: 1, participants: members, placements: [1, 2, 3, 4] },
        // C and D were cut; round 2 is not played yet
        { round: 2, participants: ['A', 'B'], placements: null },
      ],
      scale,
    );
    expect(rows.map((r) => [r.participant, r.lastRound])).toEqual([
      ['A', 2],
      ['B', 2],
      ['C', 1],
      ['D', 1],
    ]);
  });

  it('starts everybody on 0, by seed', () => {
    expect(
      computeFfaStandings(members, [], scale).map((r) => [
        r.participant,
        r.points,
        r.bestPlacement,
      ]),
    ).toEqual([
      ['A', 0, null],
      ['B', 0, null],
      ['C', 0, null],
      ['D', 0, null],
    ]);
  });
});

describe('placementErrors', () => {
  it('accepts each place once', () => {
    expect(placementErrors([2, 3, 1]).size).toBe(0);
  });

  it('says which slot repeats or overflows a place', () => {
    expect([...placementErrors([1, 1, 4])]).toEqual([
      [
        1,
        'placement 1 is already given to slot 1: each place goes to one team',
      ],
      [
        2,
        'placement must be between 1 and 3, the number of teams in the lobby',
      ],
    ]);
  });
});
