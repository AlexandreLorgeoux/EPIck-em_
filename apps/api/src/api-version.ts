import { readFileSync } from 'node:fs';

// The API's version, from its package.json (next to src/ and dist/)
export const apiVersion = (
  JSON.parse(
    readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
  ) as { version: string }
).version;
