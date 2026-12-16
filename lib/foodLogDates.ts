export const MAX_FOOD_LOG_DATES = 7;

/** Local diary dates, not instants. Keep the diary date first. */
export function foodLogDates(primary: string, extra: readonly string[]): string[] | null {
  const dates = [primary, ...extra];
  if (dates.length > MAX_FOOD_LOG_DATES || new Set(dates).size !== dates.length) return null;
  for (const date of dates) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
    const parsed = new Date(date + "T12:00:00Z");
    if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) return null;
  }
  return dates;
}
