/**
 * dates.ts: calendar arithmetic on "YYYY-MM-DD" strings. No `Date` object, no clock, no time zone.
 * "Today" is always a parameter of the engine.
 */
import type { Duration, IsoDate, PartialIsoDate } from "@/lib/contracts";

export interface Ymd {
  y: number;
  m: number;
  d: number;
}

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const PARTIAL = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/;

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInMonth(year: number, month: number): number {
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  return month === 4 || month === 6 || month === 9 || month === 11 ? 30 : 31;
}

/** Parses a full calendar day. Returns null for anything else (partial date, impossible day). */
export function parseIso(iso: string): Ymd | null {
  const match = ISO_DAY.exec(iso);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (m < 1 || m > 12 || d < 1 || d > daysInMonth(y, m)) return null;
  return { y, m, d };
}

export function isIsoDay(value: string | null | undefined): value is IsoDate {
  return typeof value === "string" && parseIso(value) !== null;
}

function pad(value: number, width: number): string {
  return String(value).padStart(width, "0");
}

export function toIso(y: number, m: number, d: number): IsoDate {
  return `${pad(y, 4)}-${pad(m, 2)}-${pad(d, 2)}`;
}

/**
 * Adds calendar months. End-of-month rule: when the target month is shorter, the day is clamped to
 * its last day (31.01 + 1 month = 28.02 or 29.02; 31.08 + 6 months = 28.02).
 */
export function addMonths(iso: IsoDate, months: number): IsoDate {
  const date = parseIso(iso);
  if (!date) throw new Error(`addMonths: not a calendar day: "${iso}"`);
  const index = date.y * 12 + (date.m - 1) + months;
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  return toIso(year, month, Math.min(date.d, daysInMonth(year, month)));
}

/** Adds calendar years (29.02.2004 + 1 year = 28.02.2005; + 4 years = 29.02.2008). */
export function addYears(iso: IsoDate, years: number): IsoDate {
  return addMonths(iso, years * 12);
}

/** Days since a fixed origin (proleptic Gregorian calendar), used only for day arithmetic. */
function dayNumber({ y, m, d }: Ymd): number {
  const year = m <= 2 ? y - 1 : y;
  const era = Math.floor(year / 400);
  const yearOfEra = year - era * 400;
  const dayOfYear = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + d - 1;
  const dayOfEra = yearOfEra * 365 + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100) + dayOfYear;
  return era * 146097 + dayOfEra;
}

function fromDayNumber(days: number): Ymd {
  const era = Math.floor(days / 146097);
  const dayOfEra = days - era * 146097;
  const yearOfEra = Math.floor(
    (dayOfEra - Math.floor(dayOfEra / 1460) + Math.floor(dayOfEra / 36524) - Math.floor(dayOfEra / 146096)) / 365,
  );
  const dayOfYear = dayOfEra - (365 * yearOfEra + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100));
  const shifted = Math.floor((5 * dayOfYear + 2) / 153);
  const d = dayOfYear - Math.floor((153 * shifted + 2) / 5) + 1;
  const m = shifted < 10 ? shifted + 3 : shifted - 9;
  const y = yearOfEra + era * 400 + (m <= 2 ? 1 : 0);
  return { y, m, d };
}

export function addDays(iso: IsoDate, days: number): IsoDate {
  const date = parseIso(iso);
  if (!date) throw new Error(`addDays: not a calendar day: "${iso}"`);
  const result = fromDayNumber(dayNumber(date) + days);
  return toIso(result.y, result.m, result.d);
}

/** Years, then months, then weeks and days. */
export function addDuration(iso: IsoDate, duration: Duration): IsoDate {
  let result = iso;
  if (duration.years) result = addYears(result, duration.years);
  if (duration.months) result = addMonths(result, duration.months);
  const days = (duration.weeks ?? 0) * 7 + (duration.days ?? 0);
  return days === 0 ? result : addDays(result, days);
}

/** ISO days compare as strings. */
export function isOnOrBefore(a: IsoDate, b: IsoDate): boolean {
  return a <= b;
}

/**
 * Completed years on a given day. A birthday counts from the day itself
 * (D01 p8: "vom 4. Geburtstag bis zum Tag vor dem 8. Geburtstag"). Born on 29.02: the birthday of a
 * non-leap year falls on 01.03.
 */
export function ageOn(birthDate: IsoDate, on: IsoDate): number {
  const birth = parseIso(birthDate);
  const day = parseIso(on);
  if (!birth || !day) throw new Error(`ageOn: not a calendar day: "${birthDate}" / "${on}"`);
  const beforeBirthday = day.m < birth.m || (day.m === birth.m && day.d < birth.d);
  return day.y - birth.y - (beforeBirthday ? 1 : 0);
}

/** First and last possible day of a partial date ("1977" -> 01.01.1977 .. 31.12.1977). */
export function partialBounds(partial: PartialIsoDate): { earliest: IsoDate; latest: IsoDate } | null {
  const match = PARTIAL.exec(partial);
  if (!match) return null;
  const y = Number(match[1]);
  if (match[3] !== undefined) {
    return isIsoDay(partial) ? { earliest: partial, latest: partial } : null;
  }
  if (match[2] !== undefined) {
    const m = Number(match[2]);
    if (m < 1 || m > 12) return null;
    return { earliest: toIso(y, m, 1), latest: toIso(y, m, daysInMonth(y, m)) };
  }
  return { earliest: toIso(y, 1, 1), latest: toIso(y, 12, 31) };
}

/** The most recent occurrence of a yearly "MM-DD" mark on or before `on` (null if "MM-DD" is malformed). */
export function lastYearlyMark(monthDay: string, on: IsoDate): IsoDate | null {
  const match = /^(\d{2})-(\d{2})$/.exec(monthDay);
  const day = parseIso(on);
  if (!match || !day) return null;
  const thisYear = `${pad(day.y, 4)}-${monthDay}`;
  if (!isIsoDay(thisYear)) return null;
  return thisYear <= on ? thisYear : `${pad(day.y - 1, 4)}-${monthDay}`;
}

/** Earliest year a booklet date can be read in (two-digit years are placed inside [FIRST, today]). */
export const BOOKLET_FIRST_YEAR = 1950;

/** What fixes the century of a two-digit year: the label's expiry year first, then the birth year (#7 amendment b). */
export interface CenturyHints {
  expYear?: number | null;
  birthYear?: number | null;
}

/**
 * The year of "yy". With a label expiry year, the dose was given on or before it: the latest candidate
 * not after it; if that is before the birth year, `conflict` (no year). Without one, the window
 * [BOOKLET_FIRST_YEAR, today]; the birth year only breaks a tie (two candidates or none in the window)
 * and never removes the only candidate, so a misread birth date cannot make a dose vanish.
 */
export function centuryOf(yy: number, todayYear: number, hints: CenturyHints = {}): { year: number | null; conflict: boolean } {
  const all = [1900 + yy, 2000 + yy].filter((year) => year <= todayYear);
  const inWindow = all.filter((year) => year >= BOOKLET_FIRST_YEAR);
  const birthYear = hints.birthYear ?? null;
  const afterBirth = birthYear === null ? [] : all.filter((year) => year >= birthYear);
  const fallback = inWindow.length === 1 ? (inWindow[0] ?? null) : afterBirth.length === 1 ? (afterBirth[0] ?? null) : null;
  const expYear = hints.expYear ?? null;
  const beforeExp = expYear === null ? [] : all.filter((year) => year <= expYear);
  if (beforeExp.length === 0) return { year: fallback, conflict: false };
  const byExp = Math.max(...beforeExp);
  return birthYear !== null && byExp < birthYear ? { year: null, conflict: true } : { year: byExp, conflict: false };
}

export const MONTHS_PER_YEAR = 12;
