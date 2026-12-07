import { describe, expect, it } from '@jest/globals';
import { BadRequestException } from '@nestjs/common';
import { optionsFor } from './games.service.js';

describe('optionsFor', () => {
  it('keeps the values of a choice once each, in order', () => {
    expect(optionsFor('choice', ['Bind', 'Ascent', 'Bind'])).toEqual([
      'Bind',
      'Ascent',
    ]);
  });

  it('refuses a choice without values', () => {
    expect(() => optionsFor('choice', [])).toThrow(BadRequestException);
    try {
      optionsFor('choice', undefined);
    } catch (caught) {
      expect((caught as BadRequestException).getResponse()).toMatchObject({
        errors: {
          options: ['options must list at least one value for a choice'],
        },
      });
    }
    expect.assertions(2);
  });

  it('drops the values of the other types', () => {
    expect(optionsFor('number', ['a'])).toEqual([]);
    expect(optionsFor('player', undefined)).toEqual([]);
  });
});
