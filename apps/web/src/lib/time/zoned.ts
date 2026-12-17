// Times of a tournament are shown and typed in the tournament's own time
// zone, the same on the server and in every browser, and always named.

const parts = (date: Date, timeZone: string) => {
  const values = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
      .formatToParts(date)
      .map(({ type, value }) => [type, value]),
  );
  return values as Record<
    "year" | "month" | "day" | "hour" | "minute" | "second",
    string
  >;
};

// How far the zone is ahead of UTC at that instant, in milliseconds
function offsetAt(instant: number, timeZone: string) {
  const p = parts(new Date(instant), timeZone);
  const asUtc = Date.UTC(
    Number(p.year),
    Number(p.month) - 1,
    Number(p.day),
    Number(p.hour),
    Number(p.minute),
    Number(p.second),
  );
  return asUtc - Math.floor(instant / 1000) * 1000;
}

// "2026-12-05T14:00", the value of a datetime-local field, in the zone
export function toZonedInput(iso: string, timeZone: string): string {
  const p = parts(new Date(iso), timeZone);
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

// The instant a datetime-local value names in the zone, as ISO 8601 in
// UTC; null when it is not a complete date and time
export function fromZonedInput(value: string, timeZone: string) {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
  if (!match) return null;
  const [year, month, day, hour, minute] = match.slice(1).map(Number);
  const wall = Date.UTC(year, month - 1, day, hour, minute);
  // The offset depends on the date (summer time): computed twice, around
  // the instant itself
  let instant = wall - offsetAt(wall, timeZone);
  instant = wall - offsetAt(instant, timeZone);
  return new Date(instant).toISOString();
}

// "sam. 5 déc., 14:00"
export function formatInZone(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("fr-FR", {
    timeZone,
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

// "Europe/Paris" read as "Paris": the place, not a code
export const zoneName = (timeZone: string) =>
  timeZone.split("/").pop()!.replaceAll("_", " ");

// Zones offered when a tournament is created: where Oracup tournaments are
// played, west to east, then UTC
export const TOURNAMENT_ZONES = [
  "America/Los_Angeles",
  "America/New_York",
  "America/Sao_Paulo",
  "Europe/London",
  "Europe/Paris",
  "Europe/Helsinki",
  "Asia/Dubai",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Australia/Sydney",
  "UTC",
] as const;
