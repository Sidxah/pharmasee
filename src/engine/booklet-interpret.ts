/**
 * booklet-interpret.ts: from the server's transcription (BookletReading, one page per call) to the review
 * the booklet screen works on (BookletReview). Pure: no I/O, no clock (today is a parameter).
 *
 * Nothing is guessed. A vaccine, a date or an antigen that is not certain is left empty and the entry
 * needs the pharmacist's confirmation (`needsPharmacistConfirmation`). Only the transcription reasons
 * from the server and the interpretation reasons below are shown as warnings.
 */
import type {
  Antigen,
  BrandMapping,
  BookletFieldWarning,
  BookletHeaderWarning,
  BookletLine,
  BookletReading,
  BookletReview,
  BookletSectionType,
  BookletWarningReason,
  CantonCode,
  DatePrecision,
  InterpretedBookletEntry,
  IsoDate,
  Lang,
  LlmCallMeta,
  PartialIsoDate,
  VaccineId,
} from "@/lib/contracts";
import { centuryOf, type CenturyHints, daysInMonth, MONTHS_PER_YEAR, parseIso, toIso } from "./dates";

const NO_MODEL: LlmCallMeta = { provider: "none", model: null, latencyMs: null, retries: 0, fallbackUsed: true, error: null };

// ───────────────────────────── Dates ─────────────────────────────

function isoDay(day: number, month: number, year: number): IsoDate | null {
  if (month < 1 || month > MONTHS_PER_YEAR || day < 1 || day > daysInMonth(year, month)) return null;
  return toIso(year, month, day);
}

/** A four-digit year written on the label's expiry ("EXP 03/2018"); a two-digit one fixes nothing. */
function expYearOf(raw: string | null | undefined): number | null {
  const match = /(?:^|\D)(\d{4})(?:\D|$)/.exec(raw ?? "");
  return match ? Number(match[1]) : null;
}

/** One printed date -> the day, month or year it stands for ("[?]" and unreadable forms give null). */
export function parseBookletDate(
  raw: string | null,
  todayYear: number,
  hints: CenturyHints = {},
): { iso: PartialIsoDate | null; precision: DatePrecision; centuryConflict?: true } {
  if (raw === null || raw.includes("[?]")) return { iso: null, precision: "unknown" };
  const text = raw.trim();
  const day4 = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(text);
  if (day4) {
    const iso = isoDay(Number(day4[1]), Number(day4[2]), Number(day4[3]));
    return { iso, precision: iso ? "day" : "unknown" };
  }
  const day2 = /^(\d{1,2})[./-](\d{1,2})[./-](\d{2})$/.exec(text);
  if (day2) {
    const { year, conflict } = centuryOf(Number(day2[3]), todayYear, hints);
    const iso = year === null ? null : isoDay(Number(day2[1]), Number(day2[2]), year);
    return conflict ? { iso: null, precision: "unknown", centuryConflict: true } : { iso, precision: iso ? "day" : "unknown" };
  }
  const month = /^(\d{1,2})[./-](\d{4})$/.exec(text);
  if (month) {
    const m = Number(month[1]);
    return m >= 1 && m <= MONTHS_PER_YEAR ? { iso: `${month[2]}-${String(m).padStart(2, "0")}`, precision: "month" } : { iso: null, precision: "unknown" };
  }
  const year = /^(\d{4})$/.exec(text);
  if (year) return { iso: year[1] ?? null, precision: "year" };
  return { iso: null, precision: "unknown" };
}

/** The birth date is used only when it is complete (day, month and four-digit year). */
function birthDateOf(raw: string | null, todayYear: number): IsoDate | null {
  const parsed = parseBookletDate(raw, todayYear);
  return parsed.precision === "day" && parsed.iso !== null && parseIso(parsed.iso) !== null && Number(parsed.iso.slice(0, 4)) <= todayYear
    ? (parsed.iso as IsoDate)
    : null;
}

// ───────────────────────────── Vaccine, antigens, product ─────────────────────────────

/** Generic words only (never a brand, D6/#7): the printed product text decides, the section is the fallback. */
const PRODUCT_RULES: { vaccine: VaccineId; pattern: RegExp; productClass: string | null }[] = [
  { vaccine: "covid19", pattern: /covid/i, productClass: null },
  { vaccine: "influenza", pattern: /grippe|influenza/i, productClass: null },
  { vaccine: "tbe", pattern: /fsme|tbe|zecken|tiques/i, productClass: null },
  { vaccine: "zoster", pattern: /zoster|g[üu]rtel|zona/i, productClass: null },
  { vaccine: "rsv", pattern: /\brsv\b|\bvrs\b/i, productClass: null },
  { vaccine: "meningococcal", pattern: /mening|menb|menacwy/i, productClass: null },
  { vaccine: "pneumococcal", pattern: /pneumo|\bpcv|\bppv/i, productClass: null },
  { vaccine: "dtp_booster", pattern: /tetanus|t[ée]tanos|diphth|\bdtp?a?\b|\btd\b|starrkrampf/i, productClass: null },
];

const SECTION_VACCINE: Partial<Record<BookletSectionType, VaccineId>> = {
  influenza: "influenza",
  tbe: "tbe",
  dtp_polio: "dtp_booster",
};

function productText(line: BookletLine): string {
  return [line.productRaw, line.label?.brandRaw, line.label?.descriptorRaw, line.doseNoteRaw].filter(Boolean).join(" ");
}

function vaccineFromProduct(text: string): VaccineId | null {
  const hit = PRODUCT_RULES.find((rule) => rule.pattern.test(text));
  return hit ? hit.vaccine : null;
}

/** Antigens of a vaccine, from the printed product when it names one (e.g. PPV23 is polysaccharide). */
function antigensOf(vaccine: VaccineId, text: string): Antigen[] {
  switch (vaccine) {
    case "influenza":
      return ["influenza"];
    case "covid19":
      return ["covid19"];
    case "tbe":
      return ["tbe"];
    case "zoster":
      return ["zoster"];
    case "rsv":
      return ["rsv"];
    case "dtp_booster":
      return ["tetanus", "diphtheria"];
    case "pneumococcal":
      if (/ppv/i.test(text)) return ["pneumococcal_polysaccharide"];
      if (/pcv/i.test(text)) return ["pneumococcal_conjugate"];
      return [];
    case "meningococcal":
      if (/menb/i.test(text)) return ["meningococcal_b"];
      if (/acwy/i.test(text)) return ["meningococcal_acwy"];
      return [];
  }
}

/** Lower case, no accents, no ® or punctuation, single spaces, padded: whole words can be searched. */
function words(text: string): string {
  const plain = text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  // "+" stays a word of its own: "Infanrix DTPa-IPV+Hib" must not be read as "Infanrix DTPa-IPV"
  return ` ${plain.replace(/\+/g, " + ").replace(/[^a-z0-9+]+/g, " ").trim()} `;
}

/** The sourced brand row (kb.brandMappings, #52) whose spelling appears in the product text; the longest spelling wins. */
function brandOf(text: string, brands: BrandMapping[]): BrandMapping | null {
  const haystack = words(text);
  let best: { brand: BrandMapping; length: number } | null = null;
  for (const brand of brands) {
    if (brand.status !== "sourced" || !brand.antigens || brand.antigens.length === 0) continue;
    for (const spelling of brand.matchRaw) {
      const needle = words(spelling);
      const found = haystack.includes(needle) && !haystack.includes(`${needle}+ `); // a longer combined product follows
      if (needle.trim() !== "" && found && (!best || needle.length > best.length)) best = { brand, length: needle.length };
    }
  }
  return best?.brand ?? null;
}

/** Which of the eight vaccines a set of antigens counts for (null: outside the eight, e.g. HPV or MMR). */
function vaccineOfAntigens(antigens: Antigen[]): VaccineId | null {
  const has = (...list: Antigen[]) => list.some((antigen) => antigens.includes(antigen));
  if (has("covid19")) return "covid19";
  if (has("influenza")) return "influenza";
  if (has("tbe")) return "tbe";
  if (has("zoster")) return "zoster";
  if (has("rsv")) return "rsv";
  if (has("pneumococcal_conjugate", "pneumococcal_polysaccharide")) return "pneumococcal";
  if (has("meningococcal_acwy", "meningococcal_b", "meningococcal_c")) return "meningococcal";
  if (has("tetanus", "diphtheria")) return "dtp_booster";
  return null;
}

/** A class code of the brand table written in the text ("PCV 20" -> "PCV20"); the codes come from the data, never from here. */
function pneumococcalClass(text: string, brands: BrandMapping[]): string | null {
  const compact = text.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const classes = [...new Set(brands.map((brand) => brand.productClass).filter((item): item is string => item !== null))];
  return classes.find((code) => compact.includes(code)) ?? null;
}

// ───────────────────────────── Lines ─────────────────────────────

const COPIED = /recopi|lt\.? ?pat|\(pat/i;

function uniqueWarnings(list: BookletFieldWarning[]): BookletFieldWarning[] {
  const seen = new Set<string>();
  return list.filter((item) => {
    const key = `${item.field}:${item.reason}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function interpretLine(line: BookletLine, todayYear: number, brands: BrandMapping[] = [], birthYear: number | null = null): InterpretedBookletEntry {
  const text = productText(line);
  const sectionVaccine = SECTION_VACCINE[line.sectionType] ?? null;
  const named = [line.productRaw, line.label?.brandRaw, line.label?.descriptorRaw].filter(Boolean).join(" ").trim();
  // The brand table first (Swissmedic list, #52), then generic words ("Grippe", "zona", "dTpa").
  const brand = brandOf(named, brands);
  const fromWords = vaccineFromProduct(text);
  const fromBrand = brand ? vaccineOfAntigens(brand.antigens ?? []) : null;
  // The brand and the generic words name two different vaccines ("Grippe" next to a COVID brand): neither wins.
  const contradiction = brand !== null && fromWords !== null && fromWords !== fromBrand;
  const fromProduct = brand ? fromBrand : fromWords;
  // A product neither in the table nor named by a generic word gets no vaccine at all (not the section's):
  // Confirm cannot validate a guess, the pharmacist corrects it (D27).
  const unknownProduct = !brand && fromProduct === null && named !== "";
  const vaccine = contradiction ? null : brand ? fromProduct : unknownProduct ? null : (fromProduct ?? sectionVaccine);
  const warnings: BookletFieldWarning[] = [...line.fieldWarnings];

  if (contradiction) warnings.push({ field: "product", reason: "low_confidence" });
  // A known product of another vaccine (or outside the eight: Engerix in the flu section) in a vaccine's section
  if ((brand || fromProduct) && !contradiction && sectionVaccine && fromProduct !== sectionVaccine) {
    warnings.push({ field: "section", reason: "misplaced_section" });
  }
  if (vaccine === null && line.sectionType === "unknown") warnings.push({ field: "section", reason: "unknown_section" });
  if (unknownProduct) warnings.push({ field: "product", reason: "unknown_brand" });

  const copied = line.flags.includes("copied_entry") || line.flags.includes("no_stamp") || COPIED.test(line.doseNoteRaw ?? "");
  if (copied) warnings.push({ field: "section", reason: "copied_or_no_stamp" });

  // Several readings of the date: both are kept, and the pharmacist chooses.
  const readings = line.dateReadingsRaw.length > 1 ? line.dateReadingsRaw : [line.dateRaw];
  const hints = { expYear: expYearOf(line.label?.expRaw), birthYear };
  const parsed = readings.map((raw) => parseBookletDate(raw, todayYear, hints));
  if (parsed.some((item) => item.centuryConflict)) warnings.push({ field: "date", reason: "century_conflict" });
  const dateAlternatives = parsed.map((item) => item.iso).filter((iso): iso is IsoDate => iso !== null && parseIso(iso) !== null);
  const ambiguous = line.dateReadingsRaw.length > 1;
  const single = parsed[0] ?? { iso: null, precision: "unknown" as DatePrecision };
  const dateIso = ambiguous ? null : single.iso;
  if (ambiguous) warnings.push({ field: "date", reason: "multiple_readings" });

  const dose = /(\d)/.exec(line.doseNoteRaw ?? "");
  const doseNumber = dose ? Number(dose[1]) : null;
  // Copied, patient-reported or unstamped entries count, with the warning above (#7 amendment c, D29).
  const documented = true;
  const antigens = contradiction ? [] : brand ? [...(brand.antigens ?? [])] : vaccine ? antigensOf(vaccine, text) : [];
  // Class codes of the pneumococcal product-transition rule (PCV13, PCV15, PCV20, PCV21, PPV23); a bare "PCV" is unknown.
  const productClass = contradiction ? null : (brand?.productClass ?? (vaccine === "pneumococcal" ? pneumococcalClass(text, brands) : null));

  const finalWarnings = uniqueWarnings(warnings);
  return {
    line,
    antigens,
    vaccine,
    productClass,
    dateIso,
    datePrecision: ambiguous ? (parsed[0]?.precision ?? "unknown") : single.precision,
    dateAlternatives,
    doseNumber,
    documented,
    needsPharmacistConfirmation: finalWarnings.length > 0 || vaccine === null || dateIso === null || antigens.length === 0,
    warnings: finalWarnings,
    confirmation: "pending",
    correction: null,
    issues: [],
  };
}

// ───────────────────────────── Reading -> review ─────────────────────────────

export function interpretReading(reading: BookletReading, today: IsoDate, brands: BrandMapping[] = []): BookletReview {
  const todayYear = Number(today.slice(0, 4));
  const birthDate = birthDateOf(reading.header.birthDateRaw, todayYear);
  const birthYear = birthDate ? Number(birthDate.slice(0, 4)) : null;
  return {
    reading,
    entries: reading.lines.map((line) => interpretLine(line, todayYear, brands, birthYear)),
    birthDate,
  };
}

/** A reading with no lines and a reason: the screen shows "information missing" and manual entry. */
export function unavailableReading(images: string[], error: LlmCallMeta["error"], status: BookletReading["status"] = "error"): BookletReading {
  return {
    bookletId: "upload",
    status,
    images,
    formLanguage: "unknown",
    header: { nameRaw: null, addressRaw: null, birthDateRaw: null, sexRaw: null, postcodeRaw: null, allergiesRaw: null, remarksRaw: null },
    headerWarnings: [],
    cantonInferred: null,
    sectionsSeen: [],
    sectionsEmpty: [],
    sectionsNotPhotographed: [],
    lines: [],
    model: { ...NO_MODEL, fallbackUsed: true, error },
  };
}

/** Booklet tables that hold doses of the eight vaccines (MMR holds none of them). */
const BOOKLET_TABLES: BookletSectionType[] = ["dtp_polio", "tbe", "influenza", "other"];

/** The reading of one booklet from its pages (one call per photo). Header: the first value found. */
export function mergeReadings(readings: BookletReading[]): BookletReading {
  if (readings.length === 0) return unavailableReading([], null);
  const first = readings[0] as BookletReading;
  const usable = readings.filter((item) => item.status === "ok" || item.status === "partial");
  const status: BookletReading["status"] =
    usable.length === 0 ? "error" : usable.length === readings.length && readings.every((item) => item.status === "ok") ? "ok" : "partial";

  const used = new Set<string>();
  const lines: BookletLine[] = readings.flatMap((reading, page) =>
    reading.lines.map((line) => {
      const id = used.has(line.id) ? `${line.id}-p${page + 1}` : line.id;
      used.add(id);
      return { ...line, id, imageIndex: page };
    }),
  );

  const seen = readings.flatMap((reading) => reading.sectionsSeen);
  const seenTypes = new Set([...seen.map((item) => item.sectionType), ...lines.map((line) => line.sectionType)]);
  // A booklet has one table per vaccine group (a card has only "basic" and "other" grids): a table that
  // no photo shows was not photographed, which is not "empty" (#56).
  const isBooklet = [...seenTypes].some((type) => type === "dtp_polio" || type === "tbe" || type === "influenza" || type === "mmr");
  const missingTables = isBooklet ? BOOKLET_TABLES.filter((type) => !seenTypes.has(type)) : [];
  const header = { ...first.header };
  for (const reading of readings.slice(1)) {
    const fields = reading.header;
    header.nameRaw ??= fields.nameRaw;
    header.addressRaw ??= fields.addressRaw;
    header.birthDateRaw ??= fields.birthDateRaw;
    header.sexRaw ??= fields.sexRaw;
    header.postcodeRaw ??= fields.postcodeRaw;
    header.allergiesRaw ??= fields.allergiesRaw;
    header.remarksRaw ??= fields.remarksRaw;
  }
  const headerWarnings: BookletHeaderWarning[] = readings.flatMap((reading) => reading.headerWarnings);
  const notPhotographed = [...new Set([...readings.flatMap((reading) => reading.sectionsNotPhotographed), ...missingTables])].filter((type) => !seenTypes.has(type));
  const errorModel = readings.find((item) => item.model.error !== null)?.model.error ?? null;

  return {
    bookletId: first.bookletId,
    status,
    images: readings.flatMap((reading) => reading.images),
    formLanguage: (readings.find((item) => item.formLanguage !== "unknown")?.formLanguage ?? "unknown") as Lang | "unknown",
    header,
    headerWarnings,
    cantonInferred: (readings.find((item) => item.cantonInferred !== null)?.cantonInferred ?? null) as CantonCode | null,
    sectionsSeen: seen,
    sectionsEmpty: [...new Set(readings.flatMap((reading) => reading.sectionsEmpty))].filter((type) => !seenTypes.has(type)),
    sectionsNotPhotographed: notPhotographed,
    lines,
    model: { ...first.model, fallbackUsed: readings.some((item) => item.model.fallbackUsed), error: errorModel },
  };
}
