import type { BookletHeaderWarning, BookletReview, InterpretedBookletEntry } from "@/lib/contracts";

/** Presentation/data-entry only. Clinical interpretation stays in the facade. */
export function updateEntry(review: BookletReview, id: string, patch: Pick<InterpretedBookletEntry, "confirmation" | "correction">): BookletReview {
  return { ...review, entries: review.entries.map((entry) => entry.line.id === id ? { ...entry, ...patch } : entry) };
}

export function pendingEntries(review: BookletReview): InterpretedBookletEntry[] {
  return review.entries.filter((entry) => entry.needsPharmacistConfirmation && entry.confirmation === "pending");
}

/** Why the birth date read from the booklet needs a look (it sets the age of every card). Empty when none was read. */
export function birthDateDoubts(review: BookletReview): BookletHeaderWarning[] {
  return review.birthDate === null ? [] : review.reading.headerWarnings.filter((warning) => warning.field === "birthDate");
}

/** The pharmacist confirmed or retyped the birth date: its warnings are resolved (the raw reading is kept). */
export function confirmBirthDate(review: BookletReview): BookletReview {
  return { ...review, reading: { ...review.reading, headerWarnings: review.reading.headerWarnings.filter((warning) => warning.field !== "birthDate") } };
}

/** What still waits for the pharmacist: the pending lines, plus a doubtful birth date. */
export function pendingCount(review: BookletReview): number {
  return pendingEntries(review).length + (birthDateDoubts(review).length > 0 ? 1 : 0);
}

/** "Confirm all": the same as pressing Confirm on every line still waiting and on the birth date; a correction already made is kept. */
export function confirmAllPending(review: BookletReview): BookletReview {
  return confirmBirthDate({ ...review, entries: review.entries.map((entry) => entry.needsPharmacistConfirmation && entry.confirmation === "pending" ? { ...entry, confirmation: "confirmed" } : entry) });
}

export function confirmHighConfidence(review: BookletReview): BookletReview {
  return { ...review, entries: review.entries.map((entry) => entry.line.confidence.overall === "high" && !entry.needsPharmacistConfirmation && entry.confirmation === "pending" && entry.dateAlternatives.length === 0 ? { ...entry, confirmation: "confirmed" } : entry) };
}

export function orderedEntries(entries: InterpretedBookletEntry[]): InterpretedBookletEntry[] {
  const priority = (entry: InterpretedBookletEntry) => entry.line.confidence.overall === "low" ? 0 : entry.needsPharmacistConfirmation && entry.confirmation === "pending" ? 1 : 2;
  return [...entries].sort((a, b) => priority(a) - priority(b));
}

export function isOther(entry: InterpretedBookletEntry): boolean {
  const value = entry.correction ?? entry;
  return value.vaccine === null && value.antigens.length > 0 && !value.antigens.every((a) => a === "other");
}