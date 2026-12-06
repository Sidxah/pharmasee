/**
 * uncertain.ts: a date that is partial ("1977") or has several readings ("19.01.16 or 19.11.16")
 * is never guessed. The engine computes the answer for every reading (for a partial date: its first
 * and last possible day). Same answer under all readings -> the answer stands and the trace says so.
 * Different answers -> "information missing" and the pharmacist confirms the date.
 */
import type { HistoryEntry, IsoDate } from "@/lib/contracts";
import { isIsoDay, partialBounds } from "./dates";

/** The calendar days a history entry may stand for (empty when the date is unreadable). */
export function readings(entry: Pick<HistoryEntry, "date" | "dateAlternatives">): IsoDate[] {
  if (entry.date !== null) {
    if (isIsoDay(entry.date)) return [entry.date];
    const bounds = partialBounds(entry.date);
    return bounds ? [bounds.earliest, bounds.latest] : [];
  }
  const days = entry.dateAlternatives.filter(isIsoDay);
  return [...new Set(days)].sort();
}

/** True when the entry has exactly one possible day. */
export function isCertain(entry: Pick<HistoryEntry, "date" | "dateAlternatives">): boolean {
  return readings(entry).length === 1;
}

export interface ReadingOutcome<T> {
  reading: IsoDate;
  value: T;
}

export interface UncertainResult<T> {
  /** True when every reading gives the same answer (or there is only one reading). */
  agreed: boolean;
  outcomes: ReadingOutcome<T>[];
}

/** Computes `compute` for every reading and says whether the answers agree. */
export function evaluateReadings<T>(
  days: IsoDate[],
  compute: (day: IsoDate) => T,
  same: (a: T, b: T) => boolean,
): UncertainResult<T> {
  const outcomes = days.map((reading) => ({ reading, value: compute(reading) }));
  const first = outcomes[0];
  const agreed = first !== undefined && outcomes.every((item) => same(item.value, first.value));
  return { agreed, outcomes };
}
