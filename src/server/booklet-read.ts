/**
 * booklet-read.ts: reads ONE photo (booklet spread or card side) with the vision model and maps the
 * transcription to BookletReading. Shared by the server function (booklet.ts) and the bench
 * (eval/booklets.ts), so what is measured is what ships. Warnings are derived here from the fields
 * ([?], confidence "low", alternative readings), never written by the model (D20). Nothing is logged.
 */
import type {
  BookletFieldWarning,
  BookletHeaderWarning,
  BookletLine,
  BookletReading,
  BookletSectionType,
  LlmCallMeta,
} from "@/lib/contracts";
import { callNebiusJson, type TokenUsage } from "./llm";
import { BOOKLET_SYSTEM_PROMPT, BOOKLET_USER_TEXT } from "./booklet-prompt";
import { bookletPageSchema, type BookletPageAnswer, type BookletPageLine } from "./booklet-schema";

export interface BookletImage {
  name: string;
  mimeType: "image/jpeg" | "image/png";
  dataBase64: string;
}

export interface ModelSetting {
  model?: string | undefined;
  extraBody?: Record<string, unknown> | undefined;
}

export interface ReadOptions extends ModelSetting {
  imageIndex?: number;
  check?: ModelSetting | undefined; // second model read in parallel: disagreements become warnings, failover if the first fails
  todayYear?: number; // for the "date in the future" check; default: current year
  deadlineMs?: number; // with a check model: past this, the check reading is used alone, every line flagged
}

const UNREADABLE = "[?]";

// Printed headings in DE / FR / IT; first match wins ("basic" before the antigen words of its subtitle).
const SECTION_PATTERNS: [BookletSectionType, RegExp][] = [
  ["basic", /basis|de base|di base/i],
  ["tbe", /fsme|zecken|tiques|zecche|\btbe\b/i],
  ["mmr", /masern|mumps|röteln|rougeole|oreillons|rubéole|morbillo|orecchioni|rosolia|\bmmr\b|\bror\b/i],
  ["influenza", /grippe|influenza/i],
  ["dtp_polio", /diphth|dipht|difter|tetan|pertus|coquel|pertos|polio/i],
  ["other", /andere|autres|altre/i],
];

export function sectionTypeOf(heading: string | null): BookletSectionType {
  if (!heading) return "unknown";
  return SECTION_PATTERNS.find(([, pattern]) => pattern.test(heading))?.[0] ?? "unknown";
}

const has = (value: string | null | undefined) => Boolean(value?.includes(UNREADABLE));

export function fieldWarningsOf(line: BookletLine): BookletFieldWarning[] {
  const warnings: BookletFieldWarning[] = [];
  const add = (field: BookletFieldWarning["field"], reason: BookletFieldWarning["reason"]) =>
    warnings.push({ field, reason });
  if (has(line.dateRaw) || line.dateReadingsRaw.some(has)) add("date", "unreadable_chars");
  if (line.confidence.date === "low") add("date", "low_confidence");
  if (line.dateReadingsRaw.some((reading) => reading !== line.dateRaw)) add("date", "multiple_readings");
  if (has(line.productRaw) || has(line.label?.brandRaw)) add("product", "unreadable_chars");
  if (line.confidence.product === "low") add("product", "low_confidence");
  if (has(line.lotRaw) || has(line.label?.lotRaw)) add("lot", "unreadable_chars");
  if (line.confidence.lot === "low") add("lot", "low_confidence");
  if (has(line.doseNoteRaw)) add("doseNote", "unreadable_chars");
  return warnings;
}

function toLine(raw: BookletPageLine, index: number, imageIndex: number): BookletLine {
  // A missing date or product is never "high": lowering the confidence keeps the warnings derived from the fields.
  const confidence = {
    ...raw.confidence,
    date: raw.dateRaw === null ? ("low" as const) : raw.confidence.date,
    product: raw.productRaw === null ? ("low" as const) : raw.confidence.product,
  };
  const line: BookletLine = {
    id: `p${imageIndex + 1}-${index + 1}`,
    imageIndex,
    pageNumber: raw.pageNumber,
    sectionHeadingRaw: raw.sectionHeadingRaw,
    sectionType: sectionTypeOf(raw.sectionHeadingRaw),
    rowIndex: raw.rowIndex,
    bbox: null,
    dateRaw: raw.dateRaw,
    dateReadingsRaw: raw.dateReadingsRaw,
    productRaw: raw.productRaw,
    entrySource: raw.entrySource,
    label: raw.label,
    lotRaw: raw.lotRaw ?? raw.label?.lotRaw ?? null,
    doseNoteRaw: raw.doseNoteRaw,
    markedColumnsRaw: raw.markedColumnsRaw,
    stampPresent: raw.stampPresent,
    signaturePresent: raw.signaturePresent,
    struckThrough: raw.struckThrough,
    flags: raw.flags,
    confidence,
    fieldWarnings: [],
    unclearNotes: raw.unclearNotes,
  };
  return { ...line, fieldWarnings: fieldWarningsOf(line) };
}

function headerWarningsOf(answer: BookletPageAnswer): BookletHeaderWarning[] {
  const warnings: BookletHeaderWarning[] = [];
  for (const [field, value, confidence] of [
    ["birthDate", answer.header.birthDateRaw, answer.headerConfidence.birthDate],
    ["postcode", answer.header.postcodeRaw, answer.headerConfidence.postcode],
  ] as const) {
    if (has(value)) warnings.push({ field, reason: "unreadable_chars" });
    if (value !== null && confidence === "low") warnings.push({ field, reason: "low_confidence" });
  }
  return warnings;
}

const EMPTY_HEADER: BookletReading["header"] = {
  nameRaw: null,
  addressRaw: null,
  birthDateRaw: null,
  sexRaw: null,
  postcodeRaw: null,
  allergiesRaw: null,
  remarksRaw: null,
};

export function toBookletReading(answer: BookletPageAnswer, image: string, meta: LlmCallMeta, imageIndex = 0): BookletReading {
  // Robustness bench (05.12): on a rotated photo both models misread the same date; a poor photo is never trusted silently.
  const lines = answer.lines.map((raw, index) => {
    const line = toLine(raw, index, imageIndex);
    return answer.photoQuality === "poor" ? lowered(line, ["date"]) : line;
  });
  const sectionsSeen = answer.sections.map((section) => ({
    pageNumber: section.pageNumber,
    sectionType: sectionTypeOf(section.headingRaw),
    rows: section.rows,
  }));
  const withLines = new Set(lines.map((line) => line.sectionType));
  const sectionsEmpty = [
    ...new Set(sectionsSeen.filter((s) => s.rows === 0 && !withLines.has(s.sectionType)).map((s) => s.sectionType)),
  ];
  return {
    bookletId: image,
    status: answer.coverage === "partial" ? "partial" : "ok",
    images: [image],
    formLanguage: answer.formLanguage,
    header: answer.header,
    headerWarnings: headerWarningsOf(answer),
    cantonInferred: null, // postcode -> canton is decided in the browser (T07)
    sectionsSeen,
    sectionsEmpty,
    sectionsNotPhotographed: [], // only known once every photo of the booklet is read (client)
    lines,
    model: meta,
  };
}

export function fallbackReading(image: string, meta: LlmCallMeta): BookletReading {
  return {
    bookletId: image,
    status: meta.error === "timeout" ? "timeout" : "error",
    images: [image],
    formLanguage: "unknown",
    header: EMPTY_HEADER,
    headerWarnings: [],
    cantonInferred: null,
    sectionsSeen: [],
    sectionsEmpty: [],
    sectionsNotPhotographed: [],
    lines: [],
    model: meta,
  };
}

// ─── zero silent errors: code checks and the double read (phase 4) ───

/** Numbers of a raw date, month words kept as text: "12. MRZ. 2024" -> ["12", "MRZ", "2024"]. */
const dateParts = (raw: string) => raw.split(/[^0-9A-Za-zÀ-ÿ]+/).filter(Boolean);
/** Canonical raw date, leading zeros dropped and month words kept: "03.11.2025" = "3.11.2025", "12. MRZ. 2024" != "12. APR. 2024". */
const dateKey = (raw: string | null) =>
  dateParts(raw ?? "").map((p) => (/^\d+$/.test(p) ? String(Number(p)) : p.toLowerCase())).join(".");

/** Code checks on one transcription: impossible day or month, a 4-digit year in the future -> low confidence. */
export function checkDate(line: BookletLine, todayYear: number): BookletLine {
  const parts = line.dateRaw ? dateParts(line.dateRaw).filter((p) => /^\d+$/.test(p)) : [];
  const [d, m] = parts.length === 3 ? parts.map(Number) : [];
  const impossible =
    (d !== undefined && (d < 1 || d > 31)) ||
    (m !== undefined && (m < 1 || m > 12)) ||
    parts.some((p) => p.length === 4 && Number(p) > todayYear);
  if (!impossible || line.confidence.date === "low") return line;
  const next = { ...line, confidence: { ...line.confidence, date: "low" as const } };
  return { ...next, fieldWarnings: fieldWarningsOf(next) };
}

/** Whole product text: "Boostrix" vs "Boostrix Polio" or "Prevenar 13" vs "Prevenar 20" is a disagreement. */
const brandKey = (line: BookletLine) =>
  (line.label?.brandRaw ?? line.productRaw ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
const lotOf = (line: BookletLine) => (line.lotRaw ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/O/g, "0");
const columnsKey = (line: BookletLine) =>
  line.markedColumnsRaw.map((c) => c.toLowerCase().replace(/[^a-zà-ÿ]/g, "").slice(0, 5)).sort().join("|");

/** How well two transcriptions of the same photo describe the same row (0 = not the same row). */
function sameRow(a: BookletLine, b: BookletLine): number {
  if (a.sectionType !== b.sectionType) return 0;
  const date = dateKey(a.dateRaw) !== "" && dateKey(a.dateRaw) === dateKey(b.dateRaw) ? 2 : 0; // an unreadable date pairs with nothing
  const brand = brandKey(a) !== "" && brandKey(a).slice(0, 5) === brandKey(b).slice(0, 5) ? 1 : 0; // pairing tolerates a misread ending
  const row = a.rowIndex === b.rowIndex ? 1 : 0;
  // same date, or same product in the same row; same product alone would hide a row one model missed
  return date > 0 || (brand > 0 && row > 0) ? date + brand + row : 0;
}

const lowered = (line: BookletLine, fields: ("date" | "product" | "lot")[]): BookletLine => {
  const confidence = { ...line.confidence };
  for (const field of fields) confidence[field] = "low";
  const next = { ...line, confidence };
  return { ...next, fieldWarnings: fieldWarningsOf(next) };
};

/** A header field the other model did not cross-check (it read nothing there, or did not answer). */
const unchecked = (field: "birthDate" | "postcode") => ({ field, reason: "low_confidence" as const });

/** Read by one model only although two were asked: nothing was cross-checked, so every line and the header are flagged. */
const alone = (reading: BookletReading): BookletReading => ({
  ...reading,
  headerWarnings: [
    ...reading.headerWarnings,
    ...(reading.header.birthDateRaw ? [unchecked("birthDate")] : []),
    ...(reading.header.postcodeRaw ? [unchecked("postcode")] : []),
  ],
  lines: reading.lines.map((line) => lowered(line, ["date", "product"])),
});

/**
 * Double read: the primary reading is kept; every field the check model reads differently gets a
 * warning (the other date goes into dateReadingsRaw), a row seen by one model only is kept and flagged.
 */
export function mergeReadings(primary: BookletReading, check: BookletReading): BookletReading {
  if (primary.model.fallbackUsed) return check.model.fallbackUsed ? primary : alone(check);
  if (check.model.fallbackUsed) return alone(primary);
  const pairs: [number, number, number][] = [];
  primary.lines.forEach((a, i) => check.lines.forEach((b, j) => {
    const score = sameRow(a, b);
    if (score > 0) pairs.push([score, i, j]);
  }));
  pairs.sort((x, y) => y[0] - x[0]);
  const partner = new Map<number, number>();
  const used = new Set<number>();
  for (const [, i, j] of pairs) if (!partner.has(i) && !used.has(j)) (partner.set(i, j), used.add(j));

  const lines = primary.lines.map((a, i) => {
    const j = partner.get(i);
    if (j === undefined) return lowered(a, ["date", "product"]);
    const b = check.lines[j]!;
    const fields: ("date" | "product" | "lot")[] = [];
    let next = a;
    if (b.confidence.date === "low") fields.push("date"); // the check model was unsure (or called the photo poor)
    if (dateKey(a.dateRaw) !== dateKey(b.dateRaw)) {
      if (!fields.includes("date")) fields.push("date");
      const readings = [a.dateRaw, ...a.dateReadingsRaw, b.dateRaw, ...b.dateReadingsRaw].filter((r): r is string => Boolean(r));
      next = { ...next, dateReadingsRaw: [...new Set(readings)] };
    }
    if (brandKey(a) !== brandKey(b) || columnsKey(a) !== columnsKey(b)) fields.push("product");
    if (lotOf(a) !== lotOf(b)) fields.push("lot");
    return fields.length ? lowered(next, fields) : next;
  });
  const extra = check.lines
    .filter((_, j) => !used.has(j))
    .map((b, k) => lowered({ ...b, id: `${b.id}-check${k + 1}` }, ["date", "product"]));

  const headerWarnings = [...primary.headerWarnings];
  const differs = (x: string | null, y: string | null) => (x ?? "").replace(/\D/g, "") !== (y ?? "").replace(/\D/g, "");
  const { birthDateRaw: b1, postcodeRaw: p1 } = primary.header;
  const { birthDateRaw: b2, postcodeRaw: p2 } = check.header;
  if (b1 && b2 && dateKey(b1) !== dateKey(b2)) headerWarnings.push({ field: "birthDate", reason: "multiple_readings" });
  else if (Boolean(b1) !== Boolean(b2)) headerWarnings.push(unchecked("birthDate"));
  if (p1 && p2 && differs(p1, p2)) headerWarnings.push({ field: "postcode", reason: "multiple_readings" });
  else if (Boolean(p1) !== Boolean(p2)) headerWarnings.push(unchecked("postcode"));

  return {
    ...primary,
    status: primary.status === "partial" || check.status === "partial" ? "partial" : primary.status,
    headerWarnings,
    lines: [...lines, ...extra],
  };
}

async function readOnce(image: BookletImage, setting: ModelSetting, imageIndex: number) {
  const result = await callNebiusJson({
    system: BOOKLET_SYSTEM_PROMPT,
    content: [
      { type: "text", text: BOOKLET_USER_TEXT },
      { type: "image_url", image_url: { url: `data:${image.mimeType};base64,${image.dataBase64}` } },
    ],
    schema: bookletPageSchema,
    maxTokens: 12_000,
    model: setting.model,
    extraBody: setting.extraBody,
  });
  const reading = result.ok
    ? toBookletReading(result.data, image.name, result.meta, imageIndex)
    : fallbackReading(image.name, result.meta);
  return { reading, usage: result.usage };
}

/** Applies the code checks to every line of a reading. */
export function withDateChecks(reading: BookletReading, todayYear: number): BookletReading {
  return { ...reading, lines: reading.lines.map((line) => checkDate(line, todayYear)) };
}


/** What happened to each model call of one photo: ok, past the deadline, or its fallback error. */
export type CallOutcome = "ok" | "late" | NonNullable<LlmCallMeta["error"]>;
const callOf = (reading: BookletReading): CallOutcome => (reading.model.fallbackUsed ? (reading.model.error ?? "http_error") : "ok");

export interface ReadResult {
  reading: BookletReading;
  usage: TokenUsage | null;
  checkUsage: TokenUsage | null;
  calls: CallOutcome[]; // [primary] or [primary, check]
}

export async function readBookletImage(
  image: BookletImage,
  options: ReadOptions = {},
): Promise<ReadResult> {
  const imageIndex = options.imageIndex ?? 0;
  const todayYear = options.todayYear ?? new Date().getFullYear();
  // One deadline per photo, one model or two: the screen's wait is computed from it (src/lib/booklet-client.ts).
  // shortcut: a late call is not aborted (callNebiusJson takes no signal); its answer is just ignored
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<null>((resolve) => (timer = setTimeout(() => resolve(null), options.deadlineMs ?? 20_000)));
  const failed = (name: string): BookletReading =>
    fallbackReading(name, { provider: "nebius", model: null, latencyMs: null, retries: 0, fallbackUsed: true, error: "timeout" });
  if (!options.check) {
    const only = await Promise.race([readOnce(image, options, imageIndex), deadline]);
    clearTimeout(timer);
    if (!only) return { reading: failed(image.name), usage: null, checkUsage: null, calls: ["late"] };
    return { reading: withDateChecks(only.reading, todayYear), usage: only.usage, checkUsage: null, calls: [callOf(only.reading)] };
  }
  const firstCall = readOnce(image, options, imageIndex);
  const secondCall = readOnce(image, options.check, imageIndex);
  const [first, second] = await Promise.all([Promise.race([firstCall, deadline]), Promise.race([secondCall, deadline])]);
  clearTimeout(timer);
  const merged = mergeReadings(first?.reading ?? failed(image.name), second?.reading ?? failed(image.name));
  return {
    reading: withDateChecks(merged, todayYear),
    usage: first?.usage ?? null, // a call past the deadline is still billed: its tokens are unknown here
    checkUsage: second?.usage ?? null,
    calls: [first ? callOf(first.reading) : "late", second ? callOf(second.reading) : "late"],
  };
}
