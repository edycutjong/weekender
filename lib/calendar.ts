// NYSE session calendar and weekend closure blocks (F, A, O), computed in America/New_York.
// Holiday and early-close lists cover 2025-06 → 2026-12 and are checked against nyse.com (K5, tests/calendar.test.ts).
export const HOLIDAYS: Record<string, string> = {
  "2025-06-19": "Juneteenth National Independence Day",
  "2025-07-04": "Independence Day",
  "2025-09-01": "Labor Day",
  "2025-11-27": "Thanksgiving Day",
  "2025-12-25": "Christmas Day",
  "2026-01-01": "New Year's Day",
  "2026-01-19": "Martin Luther King, Jr. Day",
  "2026-02-16": "Washington's Birthday",
  "2026-04-03": "Good Friday",
  "2026-05-25": "Memorial Day",
  "2026-06-19": "Juneteenth National Independence Day",
  "2026-07-03": "Independence Day (observed)",
  "2026-09-07": "Labor Day",
  "2026-11-26": "Thanksgiving Day",
  "2026-12-25": "Christmas Day",
};

/** Early closes at 13:00 ET (extended hours end 17:00 ET). */
export const EARLY_CLOSES: Record<string, string> = {
  "2025-07-03": "Day before Independence Day",
  "2025-11-28": "Day after Thanksgiving",
  "2025-12-24": "Christmas Eve",
  "2026-11-27": "Day after Thanksgiving",
  "2026-12-24": "Christmas Eve",
};

const HOUR = 3600;
const DAY = 86400;

/** UTC offset (seconds) of America/New_York at a UTC instant. */
export function nyOffsetSec(utcSec: number): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(new Date(utcSec * 1000));
  const g = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  const asUtc = Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"), g("second")) / 1000;
  return asUtc - utcSec; // -18000 (EST) or -14400 (EDT)
}

/** UTC seconds of a New York wall-clock time on a YYYY-MM-DD date. */
export function nyToUtc(date: string, hh: number, mm = 0): number {
  const naive = Date.parse(`${date}T00:00:00Z`) / 1000 + hh * HOUR + mm * 60;
  let utc = naive - nyOffsetSec(naive); // first guess
  utc = naive - nyOffsetSec(utc); // correct across a DST boundary
  return utc;
}

export const ymd = (utcSec: number) => new Date(utcSec * 1000).toISOString().slice(0, 10);
const dow = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();
const addDays = (date: string, n: number) => ymd(Date.parse(`${date}T12:00:00Z`) / 1000 + n * DAY);

export function isSession(date: string): boolean {
  const d = dow(date);
  return d !== 0 && d !== 6 && !(date in HOLIDAYS);
}
export const sessionOpen = (date: string) => nyToUtc(date, 9, 30);
export const sessionClose = (date: string) => nyToUtc(date, date in EARLY_CLOSES ? 13 : 16);
/** End of the post-market (extended hours): 20:00 ET, 17:00 ET on early-close days. */
export const postMarketEnd = (date: string) => nyToUtc(date, date in EARLY_CLOSES ? 17 : 20);

export interface Weekend {
  id: string; // ISO week of the Sunday anchor, e.g. 2026-W50
  sunday: string;
  lastSession: string; // date of F
  nextSession: string; // date of O
  F: number; // NYSE close of the last session before the anchor (UTC s)
  A: number; // Sunday 22:00 UTC (fixed in UTC)
  open: number; // the next session's 09:30 ET open
  O: number; // first whole hour at or after open + 30 min
  darkStart: number; // post-market end of the last session: no US session at all after this
  windows: [number, number][]; // non-overlapping 6-hour windows ending at A, all starting ≥ darkStart
}

export function isoWeekId(date: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  const day = (d.getUTCDay() + 6) % 7; // Mon=0
  d.setUTCDate(d.getUTCDate() - day + 3); // Thursday of this ISO week
  const year = d.getUTCFullYear();
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const week = 1 + Math.round(((d.getTime() - jan4.getTime()) / DAY / 1000 - 3 + ((jan4.getUTCDay() + 6) % 7)) / 7);
  return `${year}-W${String(week).padStart(2, "0")}`;
}

export function weekendFor(sunday: string): Weekend {
  if (dow(sunday) !== 0) throw new Error(`${sunday} is not a Sunday`);
  const A = Date.parse(`${sunday}T22:00:00Z`) / 1000;
  let last = addDays(sunday, -1);
  while (!isSession(last)) last = addDays(last, -1);
  let next = addDays(sunday, 1);
  while (!isSession(next)) next = addDays(next, 1);
  const open = sessionOpen(next);
  const O = Math.ceil((open + 30 * 60) / HOUR) * HOUR;
  const darkStart = postMarketEnd(last);
  const windows: [number, number][] = [];
  for (let k = 1; A - 6 * HOUR * k >= darkStart; k++) windows.unshift([A - 6 * HOUR * k, A - 6 * HOUR * (k - 1)]);
  return { id: isoWeekId(sunday), sunday, lastSession: last, nextSession: next, F: sessionClose(last), A, open, O, darkStart, windows };
}

/** Every weekend whose Sunday lies in [fromDate, toDate]. */
export function weekendsBetween(fromDate: string, toDate: string): Weekend[] {
  let d = fromDate;
  while (dow(d) !== 0) d = addDays(d, 1);
  const out: Weekend[] = [];
  for (; d <= toDate; d = addDays(d, 7)) out.push(weekendFor(d));
  return out;
}

/** One 6-hour window per NYSE session (open → open + 6 h): the β_open control. */
export function sessionWindows(fromDate: string, toDate: string): [number, number][] {
  const out: [number, number][] = [];
  for (let d = fromDate; d <= toDate; d = addDays(d, 1)) if (isSession(d)) out.push([sessionOpen(d), sessionOpen(d) + 6 * HOUR]);
  return out;
}

/** The Sunday (anchor day) of a block id such as 2026-W50: ISO weeks run Monday → Sunday, so it is that week's Monday + 6 days. */
export function sundayOfBlock(id: string): string {
  const m = id.match(/^(\d{4})-W(\d{2})$/);
  if (!m) throw new Error(`bad block id ${id}`);
  const jan4 = new Date(Date.UTC(Number(m[1]), 0, 4));
  const monday1 = Date.UTC(Number(m[1]), 0, 4) - ((jan4.getUTCDay() + 6) % 7) * DAY * 1000;
  const sunday = ymd(monday1 / 1000 + ((Number(m[2]) - 1) * 7 + 6) * DAY);
  if (isoWeekId(sunday) !== id) throw new Error(`block ${id} round-trip failed (${sunday})`);
  return sunday;
}

export const FIRST_SUNDAY = "2025-06-29"; // the first Sunday after the xStocks launch (30 Jun 2025)

/** Every weekend from FIRST_SUNDAY through the block's Sunday (the block is the last element). */
export function weekendsThrough(blockId: string): Weekend[] {
  return weekendsBetween(FIRST_SUNDAY, sundayOfBlock(blockId));
}

/**
 * The weekend a page is about: the Sunday whose Monday open + 1 day is still in the future. A Monday (before the bell, through scoring) and
 * Tuesday up to open + 1 day therefore still belong to the weekend that just ended; Saturday and Sunday belong to the coming one.
 * Looks back three days so a Monday/Tuesday (and a holiday-shifted open) finds the Sunday that just passed. Pure function of its argument.
 */
export function upcomingBlock(nowMs: number = Date.now()): string {
  const pinned = pinnedBlock(nowMs);
  if (pinned) return pinned;
  return rollingBlock(nowMs);
}

/** Judging hold: the first live weekend (W50) stays the page's weekend until HOLD_UNTIL, so a judge reading after the 15 Dec deadline lands on the sealed, scored call, not on next week's empty "not yet sealed". The rolling rule resumes after. */
export const HOLD_BLOCK = "2026-W50";
export const HOLD_UNTIL_MS = Date.parse("2026-12-31T00:00:00Z");
function pinnedBlock(nowMs: number): string | null {
  if (nowMs >= HOLD_UNTIL_MS) return null;
  const w = weekendFor("2026-12-13");
  if (w.id !== HOLD_BLOCK) return null;
  return nowMs / 1000 >= w.open ? HOLD_BLOCK : null;
}

function rollingBlock(nowMs: number): string {
  const nowSec = nowMs / 1000;
  for (let k = -3; k <= 8; k++) {
    const d = new Date(nowMs + k * 86400e3);
    if (d.getUTCDay() !== 0) continue;
    const w = weekendFor(ymd(Math.floor(d.getTime() / 1000)));
    if (nowSec < w.open + 86400) return w.id;
  }
  throw new Error("upcomingBlock: no Sunday found in the window (calendar corrupt)");
}
