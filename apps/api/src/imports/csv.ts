// A small CSV reader (RFC 4180): quoted fields, doubled quotes, commas and
// line breaks inside quotes, CRLF, a leading BOM. The separator is a comma,
// or a semicolon when the header line uses one (a French spreadsheet saves
// that way). No dependency: the files are small and the rules are few.

export interface CsvRecord {
  // Line of the file where the record starts, from 1: errors name it
  line: number;
  cells: string[];
}

export class CsvError extends Error {
  constructor(
    message: string,
    readonly line: number,
  ) {
    super(message);
    this.name = 'CsvError';
  }
}

// The separator a header line uses, ignoring what is inside quotes
export function detectSeparator(text: string): ',' | ';' {
  let quoted = false;
  let commas = 0;
  let semicolons = 0;
  for (const ch of text) {
    if (ch === '"') quoted = !quoted;
    else if (!quoted && (ch === '\n' || ch === '\r')) break;
    else if (!quoted && ch === ',') commas += 1;
    else if (!quoted && ch === ';') semicolons += 1;
  }
  return semicolons > commas ? ';' : ',';
}

// Blank lines are skipped. Throws CsvError for a quote that never closes.
export function parseCsv(input: string): CsvRecord[] {
  const text = input.replace(/^﻿/, '');
  const separator = detectSeparator(text);
  const records: CsvRecord[] = [];
  let cells: string[] = [];
  let cell = '';
  let quoted = false;
  let wasQuoted = false;
  let line = 1;
  let startLine = 1;

  const endCell = () => {
    cells.push(wasQuoted ? cell : cell.trim());
    cell = '';
    wasQuoted = false;
  };
  const endRecord = () => {
    endCell();
    // A line with nothing on it is not a record
    if (!(cells.length === 1 && cells[0] === '')) {
      records.push({ line: startLine, cells });
    }
    cells = [];
  };

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else quoted = false;
      } else {
        if (ch === '\n') line += 1;
        cell += ch;
      }
    } else if (ch === '"' && cell.trim() === '') {
      quoted = true;
      wasQuoted = true;
      cell = '';
    } else if (wasQuoted && (ch === ' ' || ch === '\t')) {
      // Spaces after a closing quote are not part of the value
    } else if (ch === separator) endCell();
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      endRecord();
      line += 1;
      startLine = line;
    } else cell += ch;
  }
  if (quoted) throw new CsvError('A quoted value is never closed', startLine);
  if (cell !== '' || cells.length || wasQuoted) endRecord();
  return records;
}
