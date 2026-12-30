import { describe, expect, it, jest } from '@jest/globals';
import { SourceError } from '../source-error.js';
import { StartggApi } from './startgg-api.js';
import { StartggConnector } from './startgg.connector.js';
import type { Node } from './startgg-mapping.js';

// start.gg's answers, invented, in the shape the API gives them
const seeded = (seedNum: number, entrantId: number) => ({
  prereqId: `seed-${seedNum}`,
  prereqType: 'seed',
  entrant: { id: entrantId },
  seed: { seedNum },
  standing: null,
});
const EVENT = {
  id: 100,
  name: 'Simple Messieurs',
  slug: 'tournament/coupe-test/event/simple-messieurs',
  numEntrants: 4,
  startAt: 1_800_000_000,
  videogame: { id: 9, name: 'Jeu Test' },
  phases: [{ id: 7, name: 'Bracket', bracketType: 'SINGLE_ELIMINATION' }],
};
const TOURNAMENT = {
  id: 1,
  name: 'Coupe Test',
  slug: 'tournament/coupe-test',
  startAt: 1_800_000_000,
  endAt: 1_800_086_400,
  city: 'Lyon',
  countryCode: 'FR',
  venueAddress: null,
  events: [EVENT],
};
const ENTRANTS = [1, 2, 3, 4].map((n) => ({
  id: 10 + n,
  name: `Equipe ${n} | Joueur ${n}`,
  seeds: [{ seedNum: n, phase: { id: 7 } }],
  participants: [
    { id: 50 + n, gamerTag: `Joueur ${n}`, player: { id: 90 + n } },
  ],
}));
const SET = (id: number, round: number, slots: unknown[], extra = {}) => ({
  id,
  identifier: 'A',
  round,
  fullRoundText: 'Winners Round',
  state: 3,
  winnerId: 11,
  slots,
  ...extra,
});

function connector(
  answers: (query: string, variables: Record<string, unknown>) => Node,
  configured = true,
) {
  const query = jest.fn(async (q: string, v: Record<string, unknown>) =>
    answers(q, v),
  );
  const api = { configured: () => configured, query } as unknown as StartggApi;
  return { startgg: new StartggConnector(api), query };
}

describe('StartggConnector', () => {
  it('says what it is, and where an event is', () => {
    const { startgg } = connector(() => ({}));
    expect(startgg.name).toBe('startgg');
    expect(startgg.label).toBe('start.gg');
    expect(startgg.urlOf('tournament/a/event/b')).toBe(
      'https://www.start.gg/tournament/a/event/b',
    );
  });

  it('is configured when the server can reach start.gg', () => {
    expect(connector(() => ({}), false).startgg.configured()).toBe(false);
    expect(connector(() => ({})).startgg.configured()).toBe(true);
  });

  describe('search', () => {
    it('reads a link: the tournament, its events and their phases', async () => {
      const { startgg, query } = connector(() => ({ tournament: TOURNAMENT }));
      const found = await startgg.search(
        'https://www.start.gg/tournament/Coupe-Test/event/x',
      );
      expect(query.mock.calls[0][1]).toEqual({ slug: 'tournament/coupe-test' });
      expect(found).toEqual([
        {
          ref: 'tournament/coupe-test',
          name: 'Coupe Test',
          url: 'https://www.start.gg/tournament/coupe-test',
          startsAt: '2027-01-15T08:00:00.000Z',
          endsAt: '2027-01-16T08:00:00.000Z',
          venue: 'Lyon, FR',
          events: [
            {
              ref: 'tournament/coupe-test/event/simple-messieurs',
              name: 'Simple Messieurs',
              game: 'Jeu Test',
              entrants: 4,
              startsAt: '2027-01-15T08:00:00.000Z',
              url: 'https://www.start.gg/tournament/coupe-test/event/simple-messieurs',
              phases: [
                {
                  name: 'Bracket',
                  format: 'single_elim',
                  sourceFormat: 'SINGLE_ELIMINATION',
                  supported: true,
                },
              ],
            },
          ],
        },
      ]);
    });

    it('searches words by name', async () => {
      const { startgg, query } = connector(() => ({
        tournaments: {
          nodes: [TOURNAMENT, { ...TOURNAMENT, slug: 'tournament/b' }],
        },
      }));
      const found = await startgg.search('  coupe  ');
      expect(query.mock.calls[0][1]).toEqual({ name: 'coupe', perPage: 8 });
      expect(found.map((t) => t.ref)).toEqual([
        'tournament/coupe-test',
        'tournament/b',
      ]);
    });

    it('finds nothing: an empty list', async () => {
      const { startgg } = connector(() => ({ tournaments: { nodes: [] } }));
      expect(await startgg.search('rien du tout')).toEqual([]);
    });

    it('says a link to another site is not start.gg', async () => {
      const { startgg, query } = connector(() => ({}));
      await expect(
        startgg.search('https://example.test/tournament/x'),
      ).rejects.toMatchObject({ code: 'not_found' });
      expect(query).not.toHaveBeenCalled();
    });

    it('says a tournament start.gg does not have is not found', async () => {
      const { startgg } = connector(() => ({ tournament: null }));
      await expect(
        startgg.search('https://www.start.gg/tournament/rien'),
      ).rejects.toBeInstanceOf(SourceError);
    });

    it('shows an event without a bracket yet, with no phase', async () => {
      const { startgg } = connector(() => ({
        tournament: { ...TOURNAMENT, events: [{ ...EVENT, phases: null }] },
      }));
      const [found] = await startgg.search('tournament/coupe-test');
      expect(found.events[0].phases).toEqual([]);
    });

    it('names a format it does not know, and marks it unsupported', async () => {
      const { startgg } = connector(() => ({
        tournament: {
          ...TOURNAMENT,
          events: [
            {
              ...EVENT,
              phases: [
                { id: 1, name: 'Poules', bracketType: 'MATCHMAKING' },
                { id: 2, name: 'Suisse', bracketType: 'SWISS' },
              ],
            },
          ],
        },
      }));
      const [found] = await startgg.search('tournament/coupe-test');
      expect(found.events[0].phases).toEqual([
        {
          name: 'Poules',
          format: 'other',
          sourceFormat: 'MATCHMAKING',
          supported: false,
        },
        {
          name: 'Suisse',
          format: 'swiss',
          sourceFormat: 'SWISS',
          supported: false,
        },
      ]);
    });
  });

  describe('fetchEvent', () => {
    const REF = 'tournament/coupe-test/event/simple-messieurs';
    const answers =
      (pages: { entrants?: number; sets?: number } = {}) =>
      (query: string, variables: Record<string, unknown>): Node => {
        if (query.includes('teamRosterSize')) {
          return {
            event: {
              ...EVENT,
              teamRosterSize: null,
              tournament: TOURNAMENT,
            },
          };
        }
        if (query.includes('entrants(')) {
          const page = variables.page as number;
          const total = pages.entrants ?? 1;
          return {
            event: {
              entrants: {
                pageInfo: { totalPages: total },
                nodes: page === 1 ? ENTRANTS.slice(0, 2) : ENTRANTS.slice(2),
              },
            },
          };
        }
        if (query.includes('phaseGroups(')) {
          return {
            phase: {
              phaseGroups: {
                pageInfo: { totalPages: 1 },
                nodes: [{ id: 700, displayIdentifier: '1' }],
              },
            },
          };
        }
        const page = variables.page as number;
        const total = pages.sets ?? 1;
        return {
          phaseGroup: {
            sets: {
              pageInfo: { totalPages: total },
              nodes:
                page === 1
                  ? [
                      SET(1, 1, [
                        {
                          ...seeded(1, 11),
                          standing: { stats: { score: { value: 2 } } },
                        },
                        {
                          ...seeded(4, 14),
                          standing: { stats: { score: { value: 0 } } },
                        },
                      ]),
                    ]
                  : [
                      SET(2, 1, [seeded(2, 12), seeded(3, 13)], {
                        state: 1,
                        winnerId: null,
                      }),
                    ],
            },
          },
        };
      };

    it('reads the event, its entrants and its sets, page after page', async () => {
      const { startgg } = connector(answers({ entrants: 2, sets: 2 }));
      const event = await startgg.fetchEvent(REF);

      expect(event).toMatchObject({
        ref: REF,
        name: 'Simple Messieurs',
        game: { ref: '9', name: 'Jeu Test' },
        teamSize: null,
        tournament: {
          name: 'Coupe Test',
          startsAt: new Date('2027-01-15T08:00:00Z'),
          venue: 'Lyon, FR',
        },
      });
      expect(
        event.entrants.map((e) => [e.id, e.seed, e.players[0].name]),
      ).toEqual([
        ['11', 1, 'Joueur 1'],
        ['12', 2, 'Joueur 2'],
        ['13', 3, 'Joueur 3'],
        ['14', 4, 'Joueur 4'],
      ]);
      const [phase] = event.phases;
      expect(phase).toMatchObject({ format: 'single_elim', name: 'Bracket' });
      const [first, second] = phase.groups[0].sets;
      expect(first).toMatchObject({
        id: '1',
        round: 1,
        state: 'completed',
        winnerEntrantId: '11',
      });
      expect(first.slots.map((s) => [s.entrantId, s.seed, s.score])).toEqual([
        ['11', 1, 2],
        ['14', 4, 0],
      ]);
      expect(second).toMatchObject({ state: 'pending', winnerEntrantId: null });
    });

    it('keeps what start.gg answered, as received, to replay the import', async () => {
      const { startgg } = connector(answers({ entrants: 2, sets: 2 }));
      const { records } = await startgg.fetchEvent(REF);
      expect(records.filter((r) => r.entityType === 'event')).toHaveLength(1);
      expect(records.filter((r) => r.entityType === 'entrant')).toHaveLength(4);
      const sets = records.filter((r) => r.entityType === 'set');
      expect(sets.map((r) => r.externalId)).toEqual(['1', '2']);
      expect(sets[0].payload).toMatchObject({ id: 1, winnerId: 11 });
    });

    it('imports an event with no phase as upcoming', async () => {
      const { startgg, query } = connector((q, v) =>
        q.includes('teamRosterSize')
          ? { event: { ...EVENT, phases: [], tournament: TOURNAMENT } }
          : answers({ entrants: 2 })(q, v),
      );
      const event = await startgg.fetchEvent(REF);
      expect(event.phases).toEqual([]);
      expect(event.entrants).toHaveLength(4);
      // No bracket to read: no group, no set asked for
      expect(query.mock.calls.some(([q]) => q.includes('phaseGroup'))).toBe(
        false,
      );
    });

    it('takes missing characters, stages and games as normal', async () => {
      const { startgg } = connector((q, v) =>
        q.includes('sets(')
          ? {
              phaseGroup: {
                sets: {
                  pageInfo: { totalPages: 1 },
                  nodes: [
                    {
                      id: 3,
                      round: 1,
                      state: 3,
                      winnerId: 11,
                      games: null,
                      slots: [
                        { entrant: { id: 11 }, seed: null, standing: null },
                        { entrant: { id: 14 } },
                      ],
                    },
                  ],
                },
              },
            }
          : answers()(q, v),
      );
      const [set] = (await startgg.fetchEvent(REF)).phases[0].groups[0].sets;
      expect(set.slots).toEqual([
        {
          entrantId: '11',
          seed: null,
          prereq: { kind: null, id: null },
          score: null,
        },
        {
          entrantId: '14',
          seed: null,
          prereq: { kind: null, id: null },
          score: null,
        },
      ]);
    });

    it('takes a disqualification, scored -1, as no score', async () => {
      const { startgg } = connector((q, v) =>
        q.includes('sets(')
          ? {
              phaseGroup: {
                sets: {
                  pageInfo: { totalPages: 1 },
                  nodes: [
                    SET(4, 1, [
                      {
                        ...seeded(1, 11),
                        standing: { stats: { score: { value: 0 } } },
                      },
                      {
                        ...seeded(4, 14),
                        standing: { stats: { score: { value: -1 } } },
                      },
                    ]),
                  ],
                },
              },
            }
          : answers()(q, v),
      );
      const [set] = (await startgg.fetchEvent(REF)).phases[0].groups[0].sets;
      expect(set.slots.map((s) => s.score)).toEqual([0, null]);
    });

    it('reads a team event, its roster size, and the team name', async () => {
      const { startgg } = connector((q, v) =>
        q.includes('teamRosterSize')
          ? {
              event: {
                ...EVENT,
                teamRosterSize: { maxPlayers: 2 },
                tournament: TOURNAMENT,
              },
            }
          : answers()(q, v),
      );
      const event = await startgg.fetchEvent(REF);
      expect(event.teamSize).toBe(2);
    });

    it('refuses what is not the reference of an event', async () => {
      const { startgg, query } = connector(() => ({}));
      for (const ref of ['tournament/coupe-test', 'x', '../etc/passwd', '']) {
        await expect(startgg.fetchEvent(ref)).rejects.toMatchObject({
          code: 'not_found',
        });
      }
      expect(query).not.toHaveBeenCalled();
    });

    it('says an event start.gg does not have is not found', async () => {
      const { startgg } = connector(() => ({ event: null }));
      await expect(startgg.fetchEvent(REF)).rejects.toMatchObject({
        code: 'not_found',
      });
    });

    it('stops on a list that never ends rather than loop', async () => {
      const { startgg } = connector((q, v) =>
        q.includes('entrants(')
          ? {
              event: {
                entrants: {
                  pageInfo: { totalPages: 10_000 },
                  nodes: [ENTRANTS[0]],
                },
              },
            }
          : answers()(q, v),
      );
      await expect(startgg.fetchEvent(REF)).rejects.toMatchObject({
        code: 'refused',
      });
    });
  });
});
