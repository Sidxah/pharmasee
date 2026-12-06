/**
 * booklet.ts: a reviewed booklet becomes the vaccination history of the input.
 * Precedence: the pharmacist's correction wins over the reading. Entries marked unreadable are left
 * out. Nothing is interpreted here: antigens and dates come from the review as confirmed on screen.
 */
import type {
  BookletReview,
  BookletSectionType,
  ConsultationResult,
  DatePrecision,
  HistoryEntry,
  IsoDate,
  KnowledgeBase,
  PartialIsoDate,
  PatientInput,
  VaccineId,
  VaccineVerdict,
} from "@/lib/contracts";
import { ref } from "@/i18n/answers";
import { addYears, isIsoDay, partialBounds } from "./dates";

function precisionOf(date: PartialIsoDate | null): DatePrecision {
  if (date === null) return "unknown";
  if (/^\d{4}-\d{2}-\d{2}$/.test(date)) return "day";
  if (/^\d{4}-\d{2}$/.test(date)) return "month";
  return /^\d{4}$/.test(date) ? "year" : "unknown";
}

export function historyFromReview(review: BookletReview): HistoryEntry[] {
  return review.entries
    .filter((item) => item.confirmation !== "unreadable")
    .map((item) => {
      const corrected = item.correction;
      const date = corrected ? corrected.dateIso : item.dateIso;
      return {
        id: item.line.id,
        antigens: corrected ? corrected.antigens : item.antigens,
        vaccine: corrected ? corrected.vaccine : item.vaccine,
        productClass: item.productClass,
        date,
        datePrecision: precisionOf(date),
        dateAlternatives: date === null ? item.dateAlternatives : [],
        doseNumber: item.doseNumber,
        source: "booklet",
        bookletLineId: item.line.id,
        confirmedByPharmacist: corrected !== null || item.confirmation === "confirmed",
        documented: item.documented,
      };
    });
}

/** The national minimum age of Art. 12a KLV (row N-min-age of the cantonal table, "16 years ..."); null if absent. */
export function adultAgeOf(kb: KnowledgeBase): number | null {
  const text = kb.nationalRules.find((rule) => rule.id === "N-min-age")?.ruleText ?? "";
  const match = /(\d+)\s*(?:years|Jahre|ans)/.exec(text);
  return match ? Number(match[1]) : null;
}

/**
 * A childhood dose (pack README: real cards hold childhood vaccinations to "read but not count for adult
 * recommendations"): every possible day of the entry falls before the birthday of `adultAge`. The dT
 * booster is the exception: its next date follows from a dose given at 11-15 years (D01 p14, CASE test 6).
 */
function isChildhoodDose(entry: HistoryEntry, adultFrom: IsoDate): boolean {
  // By antigen too: the dT card counts every tetanus or diphtheria dose, whatever product carried it.
  if (entry.vaccine === "dtp_booster" || entry.antigens.some((antigen) => antigen === "tetanus" || antigen === "diphtheria")) return false;
  const days = entry.date !== null ? [entry.date] : entry.dateAlternatives;
  const latest = days.map((day) => (isIsoDay(day) ? day : (partialBounds(day)?.latest ?? null)));
  return latest.length > 0 && latest.every((day) => day !== null && day < adultFrom);
}

/**
 * The input of a booklet consultation: birth date and canton from the booklet unless already entered.
 * The canton is inferred from the patient's postcode, so it is the residence canton too (TBE risk area).
 */
export function inputFromBooklet(review: BookletReview, input: PatientInput, adultAge: number | null = null): PatientInput {
  const birthDate = input.birthDate ?? review.birthDate;
  const adultFrom = birthDate && adultAge !== null ? addYears(birthDate, adultAge) : null;
  const history = historyFromReview(review).map((entry) =>
    adultFrom && entry.documented && isChildhoodDose(entry, adultFrom) ? { ...entry, documented: false } : entry,
  );
  return {
    ...input,
    birthDate,
    pharmacyCanton: input.pharmacyCanton ?? review.reading.cantonInferred,
    residenceCanton: input.residenceCanton ?? review.reading.cantonInferred,
    hasVaccinationRecord: "yes",
    history,
    fromBookletId: review.reading.bookletId,
  };
}

/** Booklet sections that hold the doses of the eight vaccines ("other": the vaccines without a table of their own). */
const SECTION_VACCINES: Partial<Record<BookletSectionType, VaccineId[]>> = {
  tbe: ["tbe"],
  influenza: ["influenza"],
  dtp_polio: ["dtp_booster"],
  other: ["covid19", "zoster", "pneumococcal", "meningococcal", "rsv"],
};

/**
 * A section that was not photographed is "not shown", not "empty": when no dose of its vaccine was
 * read anywhere else in the booklet, the card says "information missing" instead of computing a
 * schedule from zero doses. A card the rules leave without indication (not_indicated) stays as is.
 */
export function withUnphotographedSections(result: ConsultationResult, review: BookletReview): ConsultationResult {
  const missing = new Set(
    review.reading.sectionsNotPhotographed.flatMap((section) => SECTION_VACCINES[section] ?? []),
  );
  if (missing.size === 0) return result;
  const history = historyFromReview(review);
  const verdicts = result.verdicts.map((card): VaccineVerdict => {
    if (!missing.has(card.vaccine) || card.status === "not_indicated") return card;
    if (history.some((entry) => entry.vaccine === card.vaccine)) return card;
    const tbe = card.vaccine === "tbe";
    return {
      ...card,
      status: "information_missing",
      nextDoseDate: null,
      nextDoseDateAlternatives: [],
      reasons: [ref(tbe ? "reason.tbe_section_not_photographed" : "reason.booklet_section_not_photographed", {}), ...card.reasons],
      whereToCheck: ref(tbe ? "check.tbe_status_and_exposure" : "check.booklet_section_not_photographed", {}),
    };
  });
  return { ...result, verdicts };
}
