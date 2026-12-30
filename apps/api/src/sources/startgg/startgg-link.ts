// What an admin pastes to find a start.gg tournament: a link to the
// tournament or to one of its events, with or without the scheme and the
// page after it ("/details", "/brackets/..."). Anything else is a name.

export interface StartggLink {
  // "tournament/genesis-cup-46"
  tournament: string;
  // "tournament/genesis-cup-46/event/t8-genesis-cup", when the link has one
  event: string | null;
}

const SLUG = /^[a-z0-9][a-z0-9-]*$/i;
const HOSTS = new Set(['start.gg', 'www.start.gg']);

// null: not a link, search it by name. 'foreign': a link to another site.
export function parseStartggLink(
  input: string,
): StartggLink | 'foreign' | null {
  const text = input.trim();
  const looksLikeLink =
    /^[a-z][a-z0-9+.-]*:\/\//i.test(text) || /^(www\.)?start\.gg\//i.test(text);
  if (!looksLikeLink && !/^tournament\//i.test(text)) return null;

  let path = text;
  if (looksLikeLink) {
    let url: URL;
    try {
      url = new URL(
        /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`,
      );
    } catch {
      return 'foreign';
    }
    if (!HOSTS.has(url.hostname.toLowerCase())) return 'foreign';
    path = url.pathname;
  }

  const parts = path.split('/').filter(Boolean);
  if (parts[0]?.toLowerCase() !== 'tournament' || !parts[1]) return null;
  if (!SLUG.test(parts[1])) return null;
  const tournament = `tournament/${parts[1].toLowerCase()}`;
  const event =
    parts[2]?.toLowerCase() === 'event' && parts[3] && SLUG.test(parts[3])
      ? `${tournament}/event/${parts[3].toLowerCase()}`
      : null;
  return { tournament, event };
}

export const startggUrl = (ref: string) => `https://www.start.gg/${ref}`;
