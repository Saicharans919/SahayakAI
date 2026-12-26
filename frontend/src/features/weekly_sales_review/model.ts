export const weeklyLocales = ["en", "te", "hi"] as const;
export type WeeklyLocale = (typeof weeklyLocales)[number];
const startingDigit = { en: 0x30, te: 0xc66, hi: 0x966 };
const daysInCommonYear = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;
export const weekFields = ["earlierEnd", "laterEnd", "earlierCount", "laterCount", "earlierComplete", "laterComplete", "sameMetric"] as const;
export type WeekField = (typeof weekFields)[number];
export type WeeklySalesDraft = Readonly<{
  locale: WeeklyLocale;
  earlierEnd: string;
  laterEnd: string;
  earlierCount: string;
  laterCount: string;
  earlierComplete: boolean;
  laterComplete: boolean;
  sameMetric: boolean;
}>;
type Period = Readonly<{ start: string; end: string; count: number }>;
type Issue = Readonly<{ status: "missing" | "invalid" | "reversed" | "overlap" | "unconfirmed"; field: WeekField }>;
export type WeeklySalesReview =
  | Issue
  | Readonly<{ status: "reviewed"; earlier: Period; later: Period; change: "higher" | "lower" | "unchanged"; delta: number }>;

function betweenDigit(value: number, base: number) {
  return value >= base && value <= base + 9;
}
function countValue(raw: unknown, locale: WeeklyLocale): number | null | undefined {
  if (raw === "") return undefined;
  if (typeof raw !== "string" || raw.length > 6) return null;
  let value = 0;
  let script: number | undefined;
  const local = startingDigit[locale];
  for (const symbol of raw) {
    const point = symbol.codePointAt(0)!;
    const base = betweenDigit(point, 0x30) ? 0x30 : betweenDigit(point, local) ? local : null;
    if (base === null || (script !== undefined && script !== base)) return null;
    script = base;
    value = value * 10 + point - base;
  }
  return value;
}

export function acceptsWeekCountDraft(raw: string, locale: WeeklyLocale): boolean {
  return countValue(raw, locale) !== null;
}
export function acceptsWeekEndDraft(raw: string): boolean {
  return !/[^0-9-]/u.test(raw) && /^[0-9]{0,4}(?:-[0-9]{0,2}(?:-[0-9]{0,2})?)?$/u.test(raw);
}

function isLeap(year: number) {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}
function monthLength(year: number, month: number) {
  return month === 2 && isLeap(year) ? 29 : daysInCommonYear[month - 1];
}
function daysBeforeYear(year: number) {
  const n = year - 1;
  return 365 * n + Math.floor(n / 4) - Math.floor(n / 100) + Math.floor(n / 400);
}

// One-based proleptic Gregorian ordinal. No clock, time zone, Date.parse,
// locale date convention, JavaScript 1900 offset, or inferred period endpoint.
function ordinal(end: unknown): number | undefined | null {
  if (end === "") return undefined;
  if (typeof end !== "string" || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/u.test(end) || end.length !== 10) return null;
  const [year, month, day] = end.split("-").map(Number);
  if (year < 1 || year > 9999 || month < 1 || month > 12 || day < 1 || day > monthLength(year, month)) return null;
  let n = daysBeforeYear(year) + day;
  for (let m = 1; m < month; m++) n += monthLength(year, m);
  return n < 7 ? null : n; // The entire 7-day range must fit the defined calendar.
}
function isoDate(day: number): string {
  let low = 1;
  let high = 9999;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (daysBeforeYear(mid) < day) low = mid;
    else high = mid - 1;
  }
  let remaining = day - daysBeforeYear(low);
  let month = 1;
  while (remaining > monthLength(low, month)) remaining -= monthLength(low, month++);
  return [String(low).padStart(4, "0"), String(month).padStart(2, "0"), String(remaining).padStart(2, "0")].join("-");
}

const fail = (status: Issue["status"], field: WeekField): Issue => ({ status, field });
const own = (draft: object, key: keyof WeeklySalesDraft) => Object.getOwnPropertyDescriptor(draft, key)?.value;

export function reviewWeeklySales(input: WeeklySalesDraft): WeeklySalesReview {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return fail("invalid", "earlierEnd");
  const rawEarlier = own(input, "earlierEnd");
  const earlierDay = ordinal(rawEarlier);
  if (earlierDay === undefined || rawEarlier === undefined) return fail("missing", "earlierEnd");
  if (earlierDay === null) return fail("invalid", "earlierEnd");

  const rawLater = own(input, "laterEnd");
  const laterDay = ordinal(rawLater);
  if (laterDay === undefined || rawLater === undefined) return fail("missing", "laterEnd");
  if (laterDay === null) return fail("invalid", "laterEnd");
  if (laterDay < earlierDay) return fail("reversed", "laterEnd");
  if (laterDay - earlierDay < 7) return fail("overlap", "laterEnd");

  const locale = own(input, "locale") as WeeklyLocale;
  if (!weeklyLocales.includes(locale)) return fail("invalid", "earlierCount");
  const rawEarlierCount = own(input, "earlierCount");
  const earlierCount = countValue(rawEarlierCount, locale);
  if (earlierCount === undefined || rawEarlierCount === undefined) return fail("missing", "earlierCount");
  if (earlierCount === null) return fail("invalid", "earlierCount");
  const rawLaterCount = own(input, "laterCount");
  const laterCount = countValue(rawLaterCount, locale);
  if (laterCount === undefined || rawLaterCount === undefined) return fail("missing", "laterCount");
  if (laterCount === null) return fail("invalid", "laterCount");

  if (own(input, "earlierComplete") !== true) return fail("unconfirmed", "earlierComplete");
  if (own(input, "laterComplete") !== true) return fail("unconfirmed", "laterComplete");
  if (own(input, "sameMetric") !== true) return fail("unconfirmed", "sameMetric");
  const delta = laterCount - earlierCount;
  return {
    status: "reviewed",
    earlier: { start: isoDate(earlierDay - 6), end: isoDate(earlierDay), count: earlierCount },
    later: { start: isoDate(laterDay - 6), end: isoDate(laterDay), count: laterCount },
    change: delta < 0 ? "lower" : delta > 0 ? "higher" : "unchanged",
    delta,
  };
}

export const weekdays = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
export type Weekday = (typeof weekdays)[number];
export type ReviewedWeeks = Extract<WeeklySalesReview, { status: "reviewed" }>;
export type WeekdayDraft = Readonly<{
  weekday: Weekday | "";
  earlierDayCount: string;
  laterDayCount: string;
  sameCompletedDay: boolean;
}>;
export type WeekdayField = keyof WeekdayDraft;
type WeekdayPair = Readonly<{ earlier: string; later: string }>;
type WeekdayIssue = Readonly<{
  status: "missing" | "invalid" | "unconfirmed" | "overWeek";
  field: WeekdayField;
}>;
export type WeekdayReview = WeekdayIssue | Readonly<{
  status: "reviewed"; dates: WeekdayPair; earlierCount: number; laterCount: number; delta: number;
}>;

// Ordinal 1 (0001-01-01) was a Monday. Compute on the same date-only calendar as
// the reviewed periods; unequal weekday endpoints need not have equal offsets.
export function reviewedWeekdayPair(weeks: ReviewedWeeks, weekday: Weekday | ""): WeekdayPair | undefined {
  const chosen = weekdays.findIndex(value => value === weekday);
  if (chosen < 0) return undefined;
  const earlier = ordinal(weeks.earlier.end);
  const later = ordinal(weeks.later.end);
  if (earlier == null || later == null || later - earlier < 7 ||
      weeks.earlier.start !== isoDate(earlier - 6) || weeks.later.start !== isoDate(later - 6)) return undefined;
  const dateInWeek = (end: number) => isoDate(end - ((end - 1 - chosen + 7) % 7));
  return { earlier: dateInWeek(earlier), later: dateInWeek(later) };
}

export function reviewWeekdaySales(weeks: ReviewedWeeks, draft: WeekdayDraft, locale: WeeklyLocale): WeekdayReview {
  const dates = reviewedWeekdayPair(weeks, draft.weekday);
  if (!dates) return { status: draft.weekday === "" ? "missing" : "invalid", field: "weekday" };
  const earlierCount = countValue(draft.earlierDayCount, locale);
  if (earlierCount === undefined) return { status: "missing", field: "earlierDayCount" };
  if (earlierCount === null) return { status: "invalid", field: "earlierDayCount" };
  if (earlierCount > weeks.earlier.count) return { status: "overWeek", field: "earlierDayCount" };
  const laterCount = countValue(draft.laterDayCount, locale);
  if (laterCount === undefined) return { status: "missing", field: "laterDayCount" };
  if (laterCount === null) return { status: "invalid", field: "laterDayCount" };
  if (laterCount > weeks.later.count) return { status: "overWeek", field: "laterDayCount" };
  if (draft.sameCompletedDay !== true) return { status: "unconfirmed", field: "sameCompletedDay" };
  return { status: "reviewed", dates, earlierCount, laterCount, delta: laterCount - earlierCount };
}
