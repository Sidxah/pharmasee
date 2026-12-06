/**
 * MOCK booklet reviews (annex B.5): what the booklet screen receives in mock mode.
 *
 * - Entries follow the team's reference transcription of two fictional demo booklets
 *   (docs/case/DATA_MAP.md §6). Name and address left null here (fictional demo data; D20: the real
 *   reader transcribes them for prefill, memory only).
 * - Images are placeholder paths ("/mock/*.svg", drawn by the front end). The booklet photos of the
 *   data pack are never copied into the app.
 * - Brand names appear ONLY in `productRaw` / `label.brandRaw` ("read as written"), never in a sentence.
 * - Crop boxes, stamps and signatures are placeholders when the reference transcription says nothing.
 * - The interpretation below is written by hand. The real one is computed by src/engine/booklet (B5).
 */
import type {
  Antigen,
  BookletFieldWarning,
  BookletFlag,
  BookletLine,
  BookletReading,
  BookletReview,
  BookletSectionType,
  Confidence,
  ConsultationResult,
  DatePrecision,
  HistoryEntry,
  InterpretedBookletEntry,
  LlmCallMeta,
  PartialIsoDate,
  PatientInput,
  VaccineId,
} from "@/lib/contracts";
import { ref } from "@/i18n/answers";
import { mockEvaluateConsultation } from "./consultation";

const NO_MODEL: LlmCallMeta = {
  provider: "none",
  model: null,
  latencyMs: null,
  retries: 0,
  fallbackUsed: false,
  error: null,
};

function confidence(
  overall: Confidence,
  lot: Confidence | "n/a" = "n/a",
): BookletLine["confidence"] {
  return { date: overall, product: overall, lot, overall };
}

interface LineSpec {
  id: string;
  imageIndex: number;
  pageNumber: number;
  heading: string;
  sectionType: BookletSectionType;
  rowIndex: number;
  dateRaw: string;
  productRaw: string;
  extra?: Partial<BookletLine>;
}

function line(spec: LineSpec): BookletLine {
  return {
    id: spec.id,
    imageIndex: spec.imageIndex,
    pageNumber: spec.pageNumber,
    sectionHeadingRaw: spec.heading,
    sectionType: spec.sectionType,
    rowIndex: spec.rowIndex,
    // Placeholder crop: one band per row of the placeholder image.
    bbox: { x: 0.05, y: 0.2 + spec.rowIndex * 0.1, w: 0.9, h: 0.09 },
    dateRaw: spec.dateRaw,
    dateReadingsRaw: [],
    productRaw: spec.productRaw,
    entrySource: "handwritten",
    label: null,
    lotRaw: null,
    doseNoteRaw: null,
    markedColumnsRaw: [],
    stampPresent: true,
    signaturePresent: true,
    struckThrough: false,
    flags: [],
    confidence: confidence("high"),
    fieldWarnings: [],
    unclearNotes: [],
    ...spec.extra,
  };
}

function printedLabel(
  brandRaw: string,
  descriptorRaw: string | null,
  expRaw: string | null = null,
): Pick<BookletLine, "entrySource" | "label"> {
  return { entrySource: "printed_label", label: { brandRaw, descriptorRaw, lotRaw: null, expRaw } };
}

interface EntrySpec {
  antigens: Antigen[];
  vaccine: VaccineId | null;
  productClass: string | null;
  dateIso: PartialIsoDate | null;
  extra?: Partial<InterpretedBookletEntry>;
}

function precisionOf(date: PartialIsoDate | null): DatePrecision {
  if (date === null) return "unknown";
  if (date.length === 10) return "day";
  return date.length === 7 ? "month" : "year";
}

function entry(bookletLine: BookletLine, spec: EntrySpec): InterpretedBookletEntry {
  return {
    line: bookletLine,
    antigens: spec.antigens,
    vaccine: spec.vaccine,
    productClass: spec.productClass,
    dateIso: spec.dateIso,
    datePrecision: precisionOf(spec.dateIso),
    dateAlternatives: [],
    doseNumber: null,
    documented: true,
    needsPharmacistConfirmation: false,
    warnings: [],
    confirmation: "pending",
    correction: null,
    issues: [],
    ...spec.extra,
  };
}

const TWO_DIGIT_YEAR: BookletFlag[] = ["two_digit_year"];

// Warnings of the flagged demo lines, derived the way the server will derive them (D20).
const B1_12_WARNINGS: BookletFieldWarning[] = [
  { field: "date", reason: "low_confidence" },
  { field: "date", reason: "multiple_readings" },
];
const B2_01_LINE_WARNINGS: BookletFieldWarning[] = [
  { field: "date", reason: "low_confidence" },
  { field: "product", reason: "low_confidence" },
];

// ───────────────────────────── Demo booklet B1 (German form, canton ZH) ─────────────────────────────

const B1_DTP = {
  imageIndex: 0,
  pageNumber: 2,
  heading: "DTP + Polio",
  sectionType: "dtp_polio",
} as const;
const B1_MMR = { imageIndex: 1, pageNumber: 3, heading: "MMR", sectionType: "mmr" } as const;
const B1_TBE = { imageIndex: 1, pageNumber: 4, heading: "FSME", sectionType: "tbe" } as const;
const B1_OTHER = { imageIndex: 2, pageNumber: 5, heading: "Andere", sectionType: "other" } as const;

const b1Entries: InterpretedBookletEntry[] = [
  entry(line({ ...B1_DTP, id: "B1-06", rowIndex: 0, dateRaw: "03.10.2006", productRaw: "dT" }), {
    antigens: ["diphtheria", "tetanus"],
    vaccine: "dtp_booster",
    productClass: "dT",
    dateIso: "2006-10-03",
  }),
  entry(
    line({
      ...B1_DTP,
      id: "B1-07",
      rowIndex: 1,
      dateRaw: "22.05.2017",
      productRaw: "Boostrix® dTpa",
      extra: printedLabel("Boostrix®", "dTpa", "11.2018"),
    }),
    {
      antigens: ["diphtheria", "tetanus", "pertussis"],
      vaccine: "dtp_booster",
      productClass: "dTpa",
      dateIso: "2017-05-22",
    },
  ),
  entry(
    line({
      ...B1_MMR,
      id: "B1-08",
      rowIndex: 0,
      dateRaw: "28.5.93",
      productRaw: "MMR-[??]",
      extra: {
        flags: TWO_DIGIT_YEAR,
        confidence: confidence("medium"),
        fieldWarnings: [{ field: "product", reason: "unreadable_chars" }],
        unclearNotes: ["product name partly unreadable"],
      },
    }),
    {
      antigens: ["measles", "mumps", "rubella"],
      vaccine: null,
      productClass: "MMR",
      dateIso: "1993-05-28",
      extra: { warnings: [{ field: "product", reason: "unreadable_chars" }] },
    },
  ),
  entry(
    line({
      ...B1_TBE,
      id: "B1-10",
      rowIndex: 0,
      dateRaw: "3.4.15",
      productRaw: "FSME-Immun® 0,5 ml Erwachsene",
      extra: { ...printedLabel("FSME-Immun® 0,5 ml Erwachsene", null), flags: TWO_DIGIT_YEAR },
    }),
    { antigens: ["tbe"], vaccine: "tbe", productClass: "TBE", dateIso: "2015-04-03" },
  ),
  entry(
    line({
      ...B1_TBE,
      id: "B1-11",
      rowIndex: 1,
      dateRaw: "08.05.2015",
      productRaw: "FSME-Immun® 0,5 ml Erwachsene",
      extra: printedLabel("FSME-Immun® 0,5 ml Erwachsene", null),
    }),
    { antigens: ["tbe"], vaccine: "tbe", productClass: "TBE", dateIso: "2015-05-08" },
  ),
  entry(
    line({
      ...B1_TBE,
      id: "B1-12",
      rowIndex: 2,
      dateRaw: "19/11.16",
      productRaw: "FSME Immun",
      extra: {
        dateReadingsRaw: ["19.11.16", "19.01.16"],
        flags: ["ambiguous_date", "no_lot", "two_digit_year", "faint_or_missing_separator"],
        confidence: { date: "low", product: "medium", lot: "n/a", overall: "low" },
        fieldWarnings: B1_12_WARNINGS,
        unclearNotes: ["month reads as 11 or 1"],
      },
    }),
    {
      antigens: ["tbe"],
      vaccine: "tbe",
      productClass: "TBE",
      dateIso: null,
      extra: {
        dateAlternatives: ["2016-01-19", "2016-11-19"],
        needsPharmacistConfirmation: true,
        warnings: B1_12_WARNINGS,
        issues: [ref("booklet.ambiguous_date", { a: "2016-01-19", b: "2016-11-19" })],
      },
    },
  ),
  entry(
    line({
      ...B1_OTHER,
      id: "B1-13",
      rowIndex: 0,
      dateRaw: "14.6.2004",
      productRaw: "Engerix®-B 20",
      extra: printedLabel("Engerix®-B 20", "Hepatitis B"),
    }),
    { antigens: ["hepatitis_b"], vaccine: null, productClass: "HBV", dateIso: "2004-06-14" },
  ),
  entry(
    line({
      ...B1_OTHER,
      id: "B1-15",
      rowIndex: 1,
      dateRaw: "12.06.21",
      productRaw: "Comirnaty",
      extra: { lotRaw: "FE2083", flags: TWO_DIGIT_YEAR, confidence: confidence("high", "high") },
    }),
    { antigens: ["covid19"], vaccine: "covid19", productClass: null, dateIso: "2021-06-12" },
  ),
  entry(
    line({
      ...B1_OTHER,
      id: "B1-16",
      rowIndex: 2,
      dateRaw: "10.07.21",
      productRaw: "Comirnaty",
      extra: {
        lotRaw: "FF0680",
        flags: TWO_DIGIT_YEAR,
        confidence: { date: "high", product: "high", lot: "medium", overall: "medium" },
        unclearNotes: ["lot: letter O or digit 0"],
      },
    }),
    { antigens: ["covid19"], vaccine: "covid19", productClass: null, dateIso: "2021-07-10" },
  ),
];

// ───────────────────────────── Demo booklet B2 (French form, canton NE) ─────────────────────────────

const B2_DTP = {
  imageIndex: 0,
  pageNumber: 2,
  heading: "DTP-Polio",
  sectionType: "dtp_polio",
} as const;
const B2_FLU = {
  imageIndex: 1,
  pageNumber: 3,
  heading: "Grippe",
  sectionType: "influenza",
} as const;
const B2_OTHER = { imageIndex: 1, pageNumber: 4, heading: "Autres", sectionType: "other" } as const;

const b2Entries: InterpretedBookletEntry[] = [
  entry(
    line({
      ...B2_DTP,
      id: "B2-01",
      rowIndex: 0,
      dateRaw: "1977",
      productRaw: "rappel Tétanos (recopié)",
      extra: {
        doseNoteRaw: "(recopié)",
        stampPresent: false,
        flags: ["year_only", "no_stamp", "copied_entry"],
        confidence: confidence("low"),
        fieldWarnings: B2_01_LINE_WARNINGS,
      },
    }),
    {
      antigens: ["tetanus"],
      vaccine: "dtp_booster",
      productClass: null,
      dateIso: "1977",
      extra: {
        documented: true, // copied entries count, with their warning (#7 amendment (c), D29)
        needsPharmacistConfirmation: true,
        warnings: [...B2_01_LINE_WARNINGS, { field: "doseNote", reason: "copied_or_no_stamp" }],
        issues: [ref("booklet.copied_or_reported_entry", {})],
      },
    },
  ),
  entry(
    line({
      ...B2_DTP,
      id: "B2-02",
      rowIndex: 1,
      dateRaw: "14.5.84",
      productRaw: "Td",
      extra: { flags: TWO_DIGIT_YEAR },
    }),
    {
      antigens: ["tetanus", "diphtheria"],
      vaccine: "dtp_booster",
      productClass: "dT",
      dateIso: "1984-05-14",
    },
  ),
  entry(
    line({
      ...B2_DTP,
      id: "B2-03",
      rowIndex: 2,
      dateRaw: "07.09.2004",
      productRaw: "Td-pur®",
      extra: printedLabel("Td-pur®", "Diphtérie-Tétanos"),
    }),
    {
      antigens: ["tetanus", "diphtheria"],
      vaccine: "dtp_booster",
      productClass: "dT",
      dateIso: "2004-09-07",
    },
  ),
  entry(
    line({
      ...B2_FLU,
      id: "B2-04",
      rowIndex: 0,
      dateRaw: "21.10.2024",
      productRaw: "Vaxigrip Tetra®",
      extra: printedLabel("Vaxigrip Tetra®", "Grippe 2024/25"),
    }),
    { antigens: ["influenza"], vaccine: "influenza", productClass: null, dateIso: "2024-10-21" },
  ),
  entry(
    line({
      ...B2_FLU,
      id: "B2-05",
      rowIndex: 1,
      dateRaw: "03.11.2025",
      productRaw: "Vaxigrip®",
      extra: printedLabel("Vaxigrip®", "Grippe 2025/26"),
    }),
    { antigens: ["influenza"], vaccine: "influenza", productClass: null, dateIso: "2025-11-03" },
  ),
  entry(
    line({
      ...B2_FLU,
      id: "B2-06",
      rowIndex: 2,
      dateRaw: "03.11.2025",
      productRaw: "Spikevax LP.8.1",
      extra: {
        lotRaw: "3008471",
        flags: ["misplaced_section"],
        confidence: { date: "high", product: "medium", lot: "medium", overall: "medium" },
        unclearNotes: ["written in the influenza section"],
      },
    }),
    {
      antigens: ["covid19"],
      vaccine: "covid19",
      productClass: null,
      dateIso: "2025-11-03",
      extra: {
        needsPharmacistConfirmation: true,
        warnings: [{ field: "section", reason: "misplaced_section" }],
        issues: [ref("booklet.misplaced_section", { vaccine: "covid19" })],
      },
    },
  ),
  entry(
    line({
      ...B2_OTHER,
      id: "B2-07",
      rowIndex: 0,
      dateRaw: "15.10.2026",
      productRaw: "Shingrix®",
      extra: { ...printedLabel("Shingrix®", "Zona"), doseNoteRaw: "1re dose" },
    }),
    {
      antigens: ["zoster"],
      vaccine: "zoster",
      productClass: "adjuvanted_subunit_zoster",
      dateIso: "2026-10-15",
      extra: { doseNumber: 1 },
    },
  ),
];

// ───────────────────────────── Reviews ─────────────────────────────

function sectionsSeen(entries: InterpretedBookletEntry[]): BookletReading["sectionsSeen"] {
  const seen: BookletReading["sectionsSeen"] = [];
  for (const item of entries) {
    const found = seen.find(
      (section) =>
        section.pageNumber === item.line.pageNumber &&
        section.sectionType === item.line.sectionType,
    );
    if (found) found.rows += 1;
    else
      seen.push({ pageNumber: item.line.pageNumber, sectionType: item.line.sectionType, rows: 1 });
  }
  return seen;
}

const mockBookletB1: BookletReview = {
  reading: {
    bookletId: "B1",
    status: "ok",
    images: ["/mock/booklet-b1-p2.svg", "/mock/booklet-b1-p4.svg", "/mock/booklet-b1-p5.svg"],
    formLanguage: "de",
    header: {
      nameRaw: null,
      addressRaw: null,
      birthDateRaw: "14.03.1992",
      sexRaw: null,
      postcodeRaw: "8003",
      allergiesRaw: null,
      remarksRaw: null,
    },
    headerWarnings: [],
    cantonInferred: "ZH",
    sectionsSeen: [
      ...sectionsSeen(b1Entries),
      { pageNumber: 6, sectionType: "influenza", rows: 0 },
    ],
    sectionsEmpty: ["influenza"],
    sectionsNotPhotographed: [],
    lines: b1Entries.map((item) => item.line),
    model: NO_MODEL,
  },
  entries: b1Entries,
  birthDate: "1992-03-14",
};

const mockBookletB2: BookletReview = {
  reading: {
    bookletId: "B2",
    status: "ok",
    images: ["/mock/booklet-b2-p2.svg", "/mock/booklet-b2-p4.svg"],
    formLanguage: "fr",
    header: {
      nameRaw: null,
      addressRaw: null,
      birthDateRaw: "02.08.1959",
      sexRaw: null,
      postcodeRaw: "2000",
      allergiesRaw: null,
      remarksRaw: null,
    },
    headerWarnings: [],
    cantonInferred: "NE",
    sectionsSeen: sectionsSeen(b2Entries),
    sectionsEmpty: [],
    sectionsNotPhotographed: ["mmr", "tbe"],
    lines: b2Entries.map((item) => item.line),
    model: NO_MODEL,
  },
  entries: b2Entries,
  birthDate: "1959-08-02",
};

/** A fresh copy each time: the review screen edits entries in place. */
export function mockDemoBooklets(): BookletReview[] {
  return structuredClone([mockBookletB1, mockBookletB2]);
}

/**
 * Mock of `readBooklet`: nothing is read and nothing leaves the device.
 * With at least one file it returns the French demo booklet (the demo flow); with none, an error
 * reading so that the screen shows "information missing" and manual entry.
 */
export function mockReadBooklet(files: File[]): Promise<BookletReview> {
  if (files.length === 0) {
    return Promise.resolve({
      reading: {
        bookletId: "upload",
        status: "error",
        images: [],
        formLanguage: "unknown",
        header: {
          nameRaw: null,
          addressRaw: null,
          birthDateRaw: null,
          sexRaw: null,
          postcodeRaw: null,
          allergiesRaw: null,
          remarksRaw: null,
        },
        headerWarnings: [],
        cantonInferred: null,
        sectionsSeen: [],
        sectionsEmpty: [],
        sectionsNotPhotographed: [],
        lines: [],
        model: { ...NO_MODEL, fallbackUsed: true },
      },
      entries: [],
      birthDate: null,
    });
  }
  return Promise.resolve(structuredClone(mockBookletB2));
}

/** Review entries -> history entries (the pharmacist's correction wins over the reading). */
export function mockHistoryFromReview(review: BookletReview): HistoryEntry[] {
  return review.entries
    .filter((item) => item.confirmation !== "unreadable")
    .map((item) => {
      const corrected = item.correction;
      const date = corrected ? corrected.dateIso : item.dateIso;
      const settled = corrected !== null || item.confirmation === "confirmed";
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
        confirmedByPharmacist: settled,
        documented: item.documented,
      };
    });
}

/** Mock of `evaluateBooklet`: the booklet fills the input, then the mock consultation answers. */
export function mockEvaluateBooklet(
  review: BookletReview,
  input: PatientInput,
): ConsultationResult {
  return mockEvaluateConsultation({
    ...input,
    birthDate: input.birthDate ?? review.birthDate,
    pharmacyCanton: input.pharmacyCanton ?? review.reading.cantonInferred,
    hasVaccinationRecord: "yes",
    history: mockHistoryFromReview(review),
    fromBookletId: review.reading.bookletId,
  });
}
