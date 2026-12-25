/** Date helpers shared by the tool modules (yyyy-MM-dd, UTC). */

export function today(): string {
  return new Date().toISOString().slice(0, 10);
}

export function daysAgo(days: number): string {
  return new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
}

/** A bare date becomes noon UTC, so it stays that day in any time zone. */
export function atNoon(date: string | undefined): string | undefined {
  return date?.length === 10 ? `${date}T12:00:00Z` : date;
}

/** The backend reads a bare end date as midnight, which would leave that day out. */
export function endOfDay(day: string): string {
  return `${day}T23:59:59.999Z`;
}

/** Days in an inclusive yyyy-MM-dd range. */
export function dayCount(from: string, to: string): number {
  return Math.max(1, Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1);
}

/** yyyy-MM-dd plus N days (for half-open backend ranges). */
export function addDays(day: string, n: number): string {
  const d = new Date(day + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Backend range params from optional from/to; undefined bounds are omitted. */
export function rangeParams(
  from: string | undefined,
  to: string | undefined,
): Record<string, string | number | undefined> {
  const params: Record<string, string | number | undefined> = {};
  if (from) params.startDate = from;
  if (to) params.endDate = endOfDay(to);
  return params;
}

/** Defaults `from`/`to` to the last `days` days ending today. */
export function resolvePeriod(
  from: string | undefined,
  to: string | undefined,
  days = 30,
): { from: string; to: string } {
  return { from: from ?? daysAgo(days), to: to ?? today() };
}
