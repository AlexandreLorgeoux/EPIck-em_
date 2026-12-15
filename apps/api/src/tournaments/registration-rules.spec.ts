import { describe, expect, it } from '@jest/globals';
import {
  closedReason,
  hasRoom,
  rosterProblem,
  statusOnApproval,
  statusOnRequest,
} from './registration-rules.js';

describe('places', () => {
  it('has room without a capacity, or below it', () => {
    expect(hasRoom(null, 1000)).toBe(true);
    expect(hasRoom(8, 7)).toBe(true);
    expect(hasRoom(8, 8)).toBe(false);
  });

  it('registers while there is room and waitlists once full', () => {
    expect(statusOnRequest('open', 2, 1)).toBe('registered');
    expect(statusOnRequest('open', 2, 2)).toBe('waitlisted');
    expect(statusOnRequest('open', null, 99)).toBe('registered');
  });

  it('holds every request for approval, full or not', () => {
    expect(statusOnRequest('approval', 2, 0)).toBe('pending');
    expect(statusOnRequest('approval', 2, 2)).toBe('pending');
  });

  it('places an approved entry in the places, or on the waiting list', () => {
    expect(statusOnApproval(2, 1)).toBe('registered');
    expect(statusOnApproval(2, 2)).toBe('waitlisted');
  });
});

describe('rosterProblem', () => {
  const limits = {
    teamMinStarters: 2,
    teamMaxStarters: 5,
    teamMaxSubstitutes: 1,
  };

  it('accepts a roster inside the limits', () => {
    expect(rosterProblem({ starters: 2, substitutes: 0 }, limits)).toBeNull();
    expect(rosterProblem({ starters: 5, substitutes: 1 }, limits)).toBeNull();
  });

  it('says how many starters are needed', () => {
    expect(rosterProblem({ starters: 1, substitutes: 0 }, limits)).toBe(
      'The roster needs between 2 and 5 starter(s): it has 1',
    );
    expect(rosterProblem({ starters: 6, substitutes: 0 }, limits)).toMatch(
      /between 2 and 5/,
    );
    expect(
      rosterProblem(
        { starters: 3, substitutes: 0 },
        { ...limits, teamMinStarters: 5 },
      ),
    ).toBe('The roster needs 5 starter(s): it has 3');
  });

  it('says how many substitutes are allowed', () => {
    expect(rosterProblem({ starters: 3, substitutes: 2 }, limits)).toBe(
      'The roster allows at most 1 substitute(s): it has 2',
    );
  });
});

describe('closedReason', () => {
  const now = new Date('2026-12-15T12:00:00Z');
  const past = new Date('2026-12-01T00:00:00Z');
  const future = new Date('2027-01-01T00:00:00Z');

  it('is closed for a draft and an archived tournament', () => {
    expect(
      closedReason({ lifecycle: 'draft', startsAt: null }, false, now),
    ).toBe('not_published');
    expect(
      closedReason({ lifecycle: 'archived', startsAt: null }, false, now),
    ).toBe('archived');
  });

  it('is open while published, with no bracket and no start date passed', () => {
    expect(
      closedReason({ lifecycle: 'published', startsAt: null }, false, now),
    ).toBeNull();
    expect(
      closedReason({ lifecycle: 'published', startsAt: future }, false, now),
    ).toBeNull();
  });

  it('closes once the bracket exists, or the start date has passed', () => {
    expect(
      closedReason({ lifecycle: 'published', startsAt: null }, true, now),
    ).toBe('started');
    expect(
      closedReason({ lifecycle: 'published', startsAt: past }, false, now),
    ).toBe('started');
    expect(
      closedReason({ lifecycle: 'published', startsAt: now }, false, now),
    ).toBe('started');
  });
});
