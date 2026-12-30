import { describe, expect, it } from '@jest/globals';
import { parseStartggLink } from './startgg-link.js';

describe('parseStartggLink', () => {
  it.each([
    'https://www.start.gg/tournament/coupe-test',
    'https://start.gg/tournament/coupe-test/details',
    'http://www.start.gg/tournament/Coupe-Test/',
    'www.start.gg/tournament/coupe-test',
    'start.gg/tournament/coupe-test?tab=events',
    'tournament/coupe-test',
    '  https://www.start.gg/tournament/coupe-test/events  ',
  ])('reads the tournament of %s', (input) => {
    expect(parseStartggLink(input)).toEqual({
      tournament: 'tournament/coupe-test',
      event: null,
    });
  });

  it('reads the event of a link to one', () => {
    expect(
      parseStartggLink(
        'https://www.start.gg/tournament/coupe-test/event/Simple-Messieurs/brackets/1/2',
      ),
    ).toEqual({
      tournament: 'tournament/coupe-test',
      event: 'tournament/coupe-test/event/simple-messieurs',
    });
  });

  it.each(['coupe test', 'Coupe d’Hiver 2027', 'tournoi', ''])(
    'takes %p for a name to search',
    (input) => {
      expect(parseStartggLink(input)).toBeNull();
    },
  );

  it.each([
    'https://example.test/tournament/coupe-test',
    'https://start.gg.example.test/tournament/coupe-test',
    'ftp://evil.test/start.gg/tournament/x',
  ])('refuses a link to another site: %s', (input) => {
    expect(parseStartggLink(input)).toBe('foreign');
  });

  it('does not take a start.gg page that is not a tournament for one', () => {
    expect(parseStartggLink('https://www.start.gg/user/abc')).toBeNull();
    expect(parseStartggLink('https://www.start.gg/')).toBeNull();
  });

  it('refuses a slug with odd characters', () => {
    expect(
      parseStartggLink('https://www.start.gg/tournament/a%20b;c'),
    ).toBeNull();
  });
});
