/** Calendar helpers. Dates are `YYYY-MM-DD` in the local civil calendar. */

export type DateRange = { start: string; end: string };

export function parseISODate(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1);
}

export function formatISODate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function todayISO(now = new Date()): string {
  return formatISODate(now);
}

export function addDays(iso: string, days: number): string {
  const date = parseISODate(iso);
  date.setDate(date.getDate() + days);
  return formatISODate(date);
}

export function eachDate(start: string, end: string): string[] {
  if (end < start) return [];
  const out: string[] = [];
  let cursor = start;
  while (cursor <= end) {
    out.push(cursor);
    cursor = addDays(cursor, 1);
  }
  return out;
}

/** Cycle that contains `anchor`, starting on `firstDay` (1–28). End is the day before the next start. */
export function cycleContaining(anchor: string, firstDay: number): DateRange {
  const day = Math.min(28, Math.max(1, firstDay));
  const date = parseISODate(anchor);
  const start =
    date.getDate() >= day
      ? new Date(date.getFullYear(), date.getMonth(), day)
      : new Date(date.getFullYear(), date.getMonth() - 1, day);
  const end = new Date(start.getFullYear(), start.getMonth() + 1, day - 1);
  return { start: formatISODate(start), end: formatISODate(end) };
}

export function shiftCycle(start: string, firstDay: number, deltaMonths: number): DateRange {
  const date = parseISODate(start);
  const moved = new Date(date.getFullYear(), date.getMonth() + deltaMonths, Math.min(28, Math.max(1, firstDay)));
  return cycleContaining(formatISODate(moved), firstDay);
}

export function daysLeftIncludingToday(today: string, start: string, end: string): number {
  if (today > end) return 0;
  const from = today < start ? start : today;
  return eachDate(from, end).length;
}

export function daysElapsedInclusive(today: string, start: string, end: string): number {
  if (today < start) return 0;
  const until = today > end ? end : today;
  return eachDate(start, until).length;
}

export function clampDay(year: number, monthIndex: number, day: number): string {
  const last = new Date(year, monthIndex + 1, 0).getDate();
  return formatISODate(new Date(year, monthIndex, Math.min(day, last)));
}

export function addMonthsClamped(iso: string, months: number): string {
  const date = parseISODate(iso);
  const targetMonth = date.getMonth() + months;
  const year = date.getFullYear() + Math.floor(targetMonth / 12);
  const month = ((targetMonth % 12) + 12) % 12;
  return clampDay(year, month, date.getDate());
}

export function formatLong(iso: string, locale: "id" | "en"): string {
  return new Intl.DateTimeFormat(locale === "id" ? "id-ID" : "en-US", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(parseISODate(iso));
}

export function formatDayMonth(iso: string, locale: "id" | "en"): string {
  return new Intl.DateTimeFormat(locale === "id" ? "id-ID" : "en-US", {
    day: "numeric",
    month: "short",
  }).format(parseISODate(iso));
}

export function nextDueDate(today: string, dueDay: number): string {
  const day = Math.min(28, Math.max(1, dueDay));
  const date = parseISODate(today);
  let due = clampDay(date.getFullYear(), date.getMonth(), day);
  if (due < today) {
    const next = new Date(date.getFullYear(), date.getMonth() + 1, 1);
    due = clampDay(next.getFullYear(), next.getMonth(), day);
  }
  return due;
}

export function daysUntil(today: string, due: string): number {
  if (due <= today) return due === today ? 0 : -1;
  return eachDate(today, due).length - 1;
}
