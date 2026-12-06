/**
 * booklet-schema.ts: the strict gate for what the vision model returns for ONE photo (a booklet spread
 * or one side of an official card). An answer with an unknown key or a wrong type never reaches the
 * app (callNebiusJson re-asks once, then falls back). The server maps it to BookletReading
 * (booklet-read.ts); warnings are derived by code, never written by the model (D20).
 */
import { z } from "zod";
import type { BookletFlag } from "@/lib/contracts";

const confidence = z.enum(["high", "medium", "low"]);
const text = z.string().nullable();
// Format drift seen on Kimi-K3 (05.12): page numbers as "3", notes as null or one string. Accepted; keys stay strict.
const pageNumber = z.preprocess(
  (v) => (typeof v === "string" && /^\d+$/.test(v.trim()) ? Number(v) : v === "" ? null : v),
  z.number().int().nullable(),
);
const strings = z.preprocess((v) => (v === null || v === undefined ? [] : typeof v === "string" ? [v] : v), z.array(z.string()));

// Visual flags the model may raise; "misplaced_section" is an interpretation (browser), not a transcription.
const MODEL_FLAGS = [
  "two_digit_year",
  "year_only",
  "faint_or_missing_separator",
  "ambiguous_date",
  "cursive",
  "blurred",
  "obscured_by_stamp",
  "no_stamp",
  "no_signature",
  "patient_reported",
  "copied_entry",
  "no_lot",
  "truncated_text",
] as const satisfies readonly BookletFlag[];

const lineSchema = z
  .object({
    sectionHeadingRaw: text,
    pageNumber: pageNumber.default(null),
    rowIndex: z.number().int().min(0),
    dateRaw: text,
    dateReadingsRaw: strings,
    productRaw: text,
    entrySource: z.enum(["printed_label", "handwritten", "mixed"]),
    label: z
      .object({ brandRaw: text, descriptorRaw: text, lotRaw: text, expRaw: text })
      .strict()
      .nullable()
      .default(null),
    lotRaw: text.default(null),
    doseNoteRaw: text.default(null),
    markedColumnsRaw: strings,
    stampPresent: z.boolean().nullable().default(null),
    signaturePresent: z.boolean().nullable().default(null),
    struckThrough: z.boolean().default(false),
    flags: z.array(z.enum(MODEL_FLAGS)).default([]),
    confidence: z
      .object({ date: confidence, product: confidence, lot: z.enum(["high", "medium", "low", "n/a"]), overall: confidence })
      .strict(),
    unclearNotes: strings,
  })
  .strict();

export const bookletPageSchema = z
  .object({
    formLanguage: z.enum(["de", "fr", "it", "unknown"]),
    coverage: z.enum(["complete", "partial"]), // partial: some rows on the photo could not be read at all
    photoQuality: z.enum(["good", "poor"]), // poor: rotated, tilted, blurred, too small or cut off -> every date is confirmed
    header: z
      .object({
        nameRaw: text,
        addressRaw: text,
        birthDateRaw: text,
        sexRaw: text,
        postcodeRaw: text,
        allergiesRaw: text,
        remarksRaw: text,
      })
      .strict(),
    headerConfidence: z
      .object({ birthDate: z.enum(["high", "medium", "low", "n/a"]), postcode: z.enum(["high", "medium", "low", "n/a"]) })
      .strict(),
    sections: z
      .array(z.object({ headingRaw: z.string(), pageNumber, rows: z.number().int().min(0) }).strict())
      .default([]),
    lines: z.array(lineSchema),
  })
  .strict();

export type BookletPageAnswer = z.infer<typeof bookletPageSchema>;
export type BookletPageLine = BookletPageAnswer["lines"][number];
