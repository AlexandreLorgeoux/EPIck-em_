import { startggUrl } from './startgg/startgg-link.js';

// The public page of what was imported, with the name of its source: the
// tournament page names the source as text and links to it
const SOURCES = {
  startgg: { label: 'start.gg', url: startggUrl },
} as const;

export function sourceLink(
  kind: string,
  ref: string | null,
): { name: string; label: string; url: string } | null {
  const source = SOURCES[kind as keyof typeof SOURCES];
  if (!source || !ref) return null;
  return { name: kind, label: source.label, url: source.url(ref) };
}
