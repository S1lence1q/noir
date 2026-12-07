import type { ListeningEvent } from './eventsStore';

const DAY_MS = 24 * 60 * 60 * 1000;

export type YearDays = {
  /** Minutes listened per day, oldest first, in whole weeks (Monday first); `null` = outside the year. */
  days: Array<number | null>;
  /** Index in `days` of the first day shown (a year ago tomorrow) and of today. */
  firstIndex: number;
  todayIndex: number;
  /** Local midnight of days[0]. */
  start: number;
  activeDays: number;
  longestRun: number;
  peakIndex: number;
  totalMinutes: number;
};

function midnight(t: number): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Local calendar days between two midnights (DST-safe). */
function dayDiff(a: number, b: number): number {
  return Math.round((b - a) / DAY_MS);
}

/**
 * The last 365 days as a calendar for "Your year" (Your sound): minutes per day from listens
 * (skips don't count), laid out in Monday-first weeks so the grid is 7 rows. Null when fewer than
 * seven days have music: a mostly empty year says nothing yet.
 */
export function yearDays(events: ReadonlyArray<ListeningEvent>, now = Date.now()): YearDays | null {
  const today = midnight(now);
  const first = midnight(today - 364 * DAY_MS + DAY_MS / 2);
  const mondayOffset = (new Date(first).getDay() + 6) % 7;
  const start = midnight(first - mondayOffset * DAY_MS + DAY_MS / 2);
  const firstIndex = dayDiff(start, first);
  const todayIndex = dayDiff(start, today);
  const total = Math.ceil((todayIndex + 1) / 7) * 7;
  const minutes = new Array<number>(total).fill(0);

  for (const e of events) {
    if (e.outcome === 'skipped' || e.startedAt < first || e.startedAt >= today + DAY_MS) continue;
    const i = dayDiff(start, midnight(e.startedAt));
    if (i >= firstIndex && i <= todayIndex) minutes[i] += e.listenedMs / 60_000;
  }

  let activeDays = 0;
  let longestRun = 0;
  let run = 0;
  let peakIndex = firstIndex;
  let totalMinutes = 0;
  for (let i = firstIndex; i <= todayIndex; i++) {
    const m = minutes[i];
    totalMinutes += m;
    if (m >= 1) {
      activeDays++;
      run++;
      longestRun = Math.max(longestRun, run);
    } else run = 0;
    if (m > minutes[peakIndex]) peakIndex = i;
  }
  if (activeDays < 7) return null;

  const days = minutes.map((m, i) => (i < firstIndex || i > todayIndex ? null : Math.round(m)));
  return { days, firstIndex, todayIndex, start, activeDays, longestRun, peakIndex, totalMinutes: Math.round(totalMinutes) };
}

/** The date of a cell in `YearDays.days`. */
export function yearDayDate(year: YearDays, index: number): Date {
  const d = new Date(year.start + index * DAY_MS + DAY_MS / 2);
  d.setHours(0, 0, 0, 0);
  return d;
}
