/**
 * history.ts: which past doses count for a vaccine, and when the last one was given.
 * Only documented doses with a readable date count. Nothing is guessed: an entry with several
 * possible dates yields several possible "last dose" days.
 */
import type { Antigen, HistoryEntry, IsoDate, VaccineId } from "@/lib/contracts";
import { readings } from "./uncertain";

/** Antigen that makes a booklet entry count for a card (a combined product counts through its component). */
const TRACKED_ANTIGENS: Record<VaccineId, readonly Antigen[]> = {
  influenza: ["influenza"],
  covid19: ["covid19"],
  tbe: ["tbe"],
  zoster: ["zoster"],
  dtp_booster: ["tetanus"],
  pneumococcal: ["pneumococcal_conjugate", "pneumococcal_polysaccharide"],
  meningococcal: ["meningococcal_acwy", "meningococcal_b", "meningococcal_c"],
  rsv: ["rsv"],
};

export interface DosesForVaccine {
  /** Documented entries with at least one readable day. */
  counted: HistoryEntry[];
  /** Entries that are not documented ("lt. Pat.", copied, unsigned): listed, never counted. */
  undocumented: number;
  /** Documented entries without any readable day. */
  withoutDate: number;
}

export function dosesFor(vaccine: VaccineId, history: HistoryEntry[]): DosesForVaccine {
  const tracked = TRACKED_ANTIGENS[vaccine];
  const entries = history.filter(
    (entry) => entry.vaccine === vaccine || entry.antigens.some((antigen) => tracked.includes(antigen)),
  );
  const documented = entries.filter((entry) => entry.documented);
  const counted = documented.filter((entry) => readings(entry).length > 0);
  return {
    counted,
    undocumented: entries.length - documented.length,
    withoutDate: documented.length - counted.length,
  };
}

/**
 * Every day that can be the day of the last dose, given the possible readings of each entry.
 * A reading can be the last dose only if every other entry has a reading on or before it.
 */
export function lastDoseReadings(entries: HistoryEntry[]): IsoDate[] {
  const perEntry = entries.map((entry) => readings(entry)).filter((days) => days.length > 0);
  const result = new Set<IsoDate>();
  perEntry.forEach((days, index) => {
    for (const day of days) {
      const feasible = perEntry.every((other, otherIndex) => otherIndex === index || (other[0] ?? day) <= day);
      if (feasible) result.add(day);
    }
  });
  return [...result].sort();
}
