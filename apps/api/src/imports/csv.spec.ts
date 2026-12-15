import { describe, expect, it } from '@jest/globals';
import { CsvError, detectSeparator, parseCsv } from './csv.js';

describe('parseCsv', () => {
  it('reads records with the line they start on', () => {
    expect(parseCsv('team,player\nAlpha,a1\nAlpha,a2\n')).toEqual([
      { line: 1, cells: ['team', 'player'] },
      { line: 2, cells: ['Alpha', 'a1'] },
      { line: 3, cells: ['Alpha', 'a2'] },
    ]);
  });

  it('reads CRLF, a BOM, and a last line without a break', () => {
    expect(parseCsv('﻿a,b\r\n1,2')).toEqual([
      { line: 1, cells: ['a', 'b'] },
      { line: 2, cells: ['1', '2'] },
    ]);
  });

  it('skips blank lines but keeps the numbering', () => {
    const records = parseCsv('a,b\n\n1,2\n');
    expect(records.map((r) => r.line)).toEqual([1, 3]);
  });

  it('trims unquoted cells and keeps quoted ones as they are', () => {
    expect(parseCsv(' a , " b " \n')[0].cells).toEqual(['a', ' b ']);
  });

  it('reads quotes: commas, doubled quotes and line breaks inside', () => {
    const records = parseCsv(
      'name,note\n"Smith, J","say ""hi"""\n"two\nlines",x\nnext,y',
    );
    expect(records[1].cells).toEqual(['Smith, J', 'say "hi"']);
    expect(records[2]).toEqual({ line: 3, cells: ['two\nlines', 'x'] });
    expect(records[3].line).toBe(5);
  });

  it('keeps empty cells', () => {
    expect(parseCsv('a,,c\n,,\n')[0].cells).toEqual(['a', '', 'c']);
    expect(parseCsv('a,,c\n,,\n')[1].cells).toEqual(['', '', '']);
  });

  it('reads semicolons when the header uses them', () => {
    expect(parseCsv('team;player\nAlpha;a1')[1].cells).toEqual(['Alpha', 'a1']);
    expect(detectSeparator('a;b;c')).toBe(';');
    expect(detectSeparator('a,b;c')).toBe(',');
    expect(detectSeparator('"a;b",c')).toBe(',');
  });

  it('refuses a quote that never closes, at its line', () => {
    expect(() => parseCsv('a,b\n1,"oops\n2,3')).toThrow(CsvError);
    try {
      parseCsv('a,b\n1,"oops\n2,3');
    } catch (error) {
      expect((error as CsvError).line).toBe(2);
    }
  });

  it('returns nothing for an empty file', () => {
    expect(parseCsv('')).toEqual([]);
    expect(parseCsv('\n\n')).toEqual([]);
  });
});
