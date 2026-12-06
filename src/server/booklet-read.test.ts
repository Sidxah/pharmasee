import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BookletLine } from "@/lib/contracts";
import { checkDate, mergeReadings, readBookletImage, sectionTypeOf } from "./booklet-read";

const image = { name: "page.jpg", mimeType: "image/jpeg" as const, dataBase64: "AAAA" };

const line = (over: Record<string, unknown> = {}) => ({
  sectionHeadingRaw: "Frühsommer-Meningoenzephalitis (FSME)",
  rowIndex: 0,
  dateRaw: "19/11.16",
  productRaw: "FSME Immun",
  entrySource: "handwritten",
  confidence: { date: "high", product: "high", lot: "n/a", overall: "high" },
  ...over,
});

const page = (over: Record<string, unknown> = {}) => ({
  formLanguage: "de",
  coverage: "complete",
  photoQuality: "good",
  header: {
    nameRaw: null,
    addressRaw: null,
    birthDateRaw: "14.03.1992",
    sexRaw: null,
    postcodeRaw: "80[?]3",
    allergiesRaw: null,
    remarksRaw: null,
  },
  headerConfidence: { birthDate: "high", postcode: "low" },
  sections: [
    { headingRaw: "Frühsommer-Meningoenzephalitis (FSME)", pageNumber: 4, rows: 1 },
    { headingRaw: "Grippe (Influenza)", pageNumber: 6, rows: 0 },
  ],
  lines: [line()],
  ...over,
});

const answer = (body: unknown) =>
  new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(body) } }] }), { status: 200 });

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  vi.stubEnv("NEBIUS_API_KEY", "test-key");
  vi.stubEnv("NEBIUS_MODEL", "test-model");
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("sectionTypeOf", () => {
  it.each([
    ["Diphtherie · Tetanus · Pertussis · Poliomyelitis", "dtp_polio"],
    ["Rougeole · Oreillons · Rubéole", "mmr"],
    ["Encefalite da zecche (FSME)", "tbe"],
    ["Grippe (Influenza)", "influenza"],
    ["Basisimpfungen (Stand 2019)", "basic"],
    ["Vaccinations de base", "basic"],
    ["Altre vaccinazioni", "other"],
    ["Reiseimpfungen", "unknown"],
    [null, "unknown"],
  ])("%s -> %s", (heading, type) => expect(sectionTypeOf(heading)).toBe(type));
});

describe("readBookletImage", () => {
  it("derives warnings from the fields, never from the model", async () => {
    fetchMock.mockResolvedValueOnce(
      answer(
        page({
          lines: [
            line({ dateReadingsRaw: ["19/11.16", "19/1.16"], confidence: { date: "low", product: "high", lot: "n/a", overall: "low" } }),
            line({ rowIndex: 1, dateRaw: null, productRaw: "Encepur", lotRaw: "3097[?]1D" }),
          ],
        }),
      ),
    );
    const { reading } = await readBookletImage(image);
    expect(reading.status).toBe("ok");
    expect(reading.lines[0]!.fieldWarnings).toEqual([
      { field: "date", reason: "low_confidence" },
      { field: "date", reason: "multiple_readings" },
    ]);
    // no date written -> confidence lowered, so the warning follows from the field
    expect(reading.lines[1]!.confidence.date).toBe("low");
    expect(reading.lines[1]!.fieldWarnings).toEqual([
      { field: "date", reason: "low_confidence" },
      { field: "lot", reason: "unreadable_chars" },
    ]);
    expect(reading.headerWarnings).toEqual([
      { field: "postcode", reason: "unreadable_chars" },
      { field: "postcode", reason: "low_confidence" },
    ]);
    expect(reading.sectionsEmpty).toEqual(["influenza"]);
    expect(reading.lines[0]!.sectionType).toBe("tbe");
  });

  it("keeps the label lot and a partial page honest", async () => {
    fetchMock.mockResolvedValueOnce(
      answer(
        page({
          coverage: "partial",
          lines: [line({ entrySource: "printed_label", label: { brandRaw: "Encepur N", descriptorRaw: null, lotRaw: "309741D", expRaw: "10.2021" } })],
        }),
      ),
    );
    const { reading } = await readBookletImage(image);
    expect(reading.status).toBe("partial");
    expect(reading.lines[0]!.lotRaw).toBe("309741D");
  });

  it("rejects an answer with an unknown key and falls back with no lines", async () => {
    fetchMock.mockImplementation(async () => answer(page({ diagnosis: "due" })));
    const { reading } = await readBookletImage(image);
    expect(reading).toMatchObject({ status: "error", lines: [], model: { fallbackUsed: true, error: "invalid_json" } });
    expect(fetchMock).toHaveBeenCalledTimes(2); // first answer + one repair
  });

  it("returns status timeout with no lines when the model does not answer", async () => {
    fetchMock.mockImplementation(() => Promise.reject(new DOMException("timed out", "TimeoutError")));
    const { reading } = await readBookletImage(image);
    expect(reading).toMatchObject({ status: "timeout", lines: [], header: { nameRaw: null, birthDateRaw: null } });
  });
});

describe("double read and date checks", () => {
  const meta = { provider: "nebius" as const, model: "m", latencyMs: 1, retries: 0 as const, fallbackUsed: false, error: null };
  const reading = async (lines: Record<string, unknown>[], model = "m") => {
    fetchMock.mockResolvedValueOnce(answer(page({ lines })));
    return (await readBookletImage(image, { model })).reading;
  };

  it("flags a date the two models read differently and keeps both readings", async () => {
    const a = await reading([line({ dateRaw: "19.1.16" })]);
    const b = await reading([line({ dateRaw: "19.11.16" })]);
    const merged = mergeReadings(a, b);
    expect(merged.lines[0]!.dateReadingsRaw).toEqual(["19.1.16", "19.11.16"]);
    expect(merged.lines[0]!.fieldWarnings.map((w) => w.reason)).toEqual(["low_confidence", "multiple_readings"]);
  });

  it("does not flag the same date written with or without leading zeros", async () => {
    const a = await reading([line({ dateRaw: "03.11.2025" })]);
    const b = await reading([line({ dateRaw: "3.11.2025" })]);
    expect(mergeReadings(a, b).lines[0]!.fieldWarnings).toEqual([]);
  });

  it("keeps and flags a row seen by one model only, from either side", async () => {
    const a = await reading([line(), line({ rowIndex: 1, dateRaw: "20.05.2008", productRaw: "Encepur" })]);
    const b = await reading([line(), line({ rowIndex: 2, dateRaw: "06.03.2000", productRaw: "Encepur" })]);
    const merged = mergeReadings(a, b);
    expect(merged.lines).toHaveLength(3);
    expect(merged.lines.slice(1).every((l) => l.fieldWarnings.some((w) => w.field === "date"))).toBe(true);
  });

  it("flags a month written in words that the two models read differently", async () => {
    const a = await reading([line({ dateRaw: "12. MRZ. 2024" })]);
    const b = await reading([line({ dateRaw: "12. APR. 2024" })]);
    expect(mergeReadings(a, b).lines[0]!.fieldWarnings).toContainEqual({ field: "date", reason: "multiple_readings" });
  });

  it("flags two products that share their first letters", async () => {
    const a = await reading([line({ productRaw: "Boostrix" })]);
    const b = await reading([line({ productRaw: "Boostrix Polio" })]);
    expect(mergeReadings(a, b).lines[0]!.fieldWarnings).toContainEqual({ field: "product", reason: "low_confidence" });
  });

  it("flags a date the check model alone is unsure of", async () => {
    const a = await reading([line()]);
    const b = await reading([line({ confidence: { date: "low", product: "high", lot: "n/a", overall: "low" } })]);
    expect(mergeReadings(a, b).lines[0]!.fieldWarnings).toContainEqual({ field: "date", reason: "low_confidence" });
  });

  it("flags a birth date or postcode read by one model only", async () => {
    const a = await reading([line()]);
    const b = { ...a, header: { ...a.header, birthDateRaw: null } };
    expect(mergeReadings(a, b).headerWarnings).toContainEqual({ field: "birthDate", reason: "low_confidence" });
    const failed = { ...a, lines: [], model: { ...meta, fallbackUsed: true, error: "timeout" as const } };
    const fallback = mergeReadings(failed, a).headerWarnings;
    expect(fallback).toContainEqual({ field: "birthDate", reason: "low_confidence" });
    expect(fallback).toContainEqual({ field: "postcode", reason: "low_confidence" });
  });

  it("falls back to the check model when the first one failed", async () => {
    const ok = await reading([line()]);
    const failed = { ...ok, lines: [], model: { ...meta, fallbackUsed: true, error: "timeout" as const } };
    const merged = mergeReadings(failed, ok);
    expect(merged.model.fallbackUsed).toBe(false);
    expect(merged.lines[0]!.fieldWarnings).toContainEqual({ field: "date", reason: "low_confidence" }); // not cross-checked
  });

  it("lowers the confidence of an impossible or future date", () => {
    const base = { ...(line() as never as BookletLine), fieldWarnings: [], dateReadingsRaw: [], label: null, lotRaw: null, doseNoteRaw: null };
    expect(checkDate({ ...base, dateRaw: "32.01.2020" }, 2026).fieldWarnings).toContainEqual({ field: "date", reason: "low_confidence" });
    expect(checkDate({ ...base, dateRaw: "12.13.2020" }, 2026).fieldWarnings).toContainEqual({ field: "date", reason: "low_confidence" });
    expect(checkDate({ ...base, dateRaw: "01.01.2031" }, 2026).fieldWarnings).toContainEqual({ field: "date", reason: "low_confidence" });
    expect(checkDate({ ...base, dateRaw: "12. MRZ. 2024" }, 2026).fieldWarnings).toEqual([]);
  });
});

describe("deadline of the double read", () => {
  it("uses the check reading alone, every line flagged, when the first model is too slow", async () => {
    fetchMock.mockImplementation(async (_url: string, init: { body: string }) => {
      const model = JSON.parse(init.body).model;
      if (model === "slow") await new Promise((r) => setTimeout(r, 200));
      return answer(page({ lines: [line()] }));
    });
    const { reading } = await readBookletImage(image, { model: "slow", check: { model: "fast" }, deadlineMs: 50 });
    expect(reading.model.model).toBe("fast");
    expect(reading.lines[0]!.fieldWarnings).toContainEqual({ field: "date", reason: "low_confidence" });
  });
});

describe("deadline with one model", () => {
  it("returns a timeout reading at the deadline instead of waiting for a retry", async () => {
    fetchMock.mockImplementation(() => new Promise(() => undefined)); // never answers
    const { reading, calls } = await readBookletImage(image, { deadlineMs: 50 });
    expect(reading).toMatchObject({ status: "timeout", lines: [] });
    expect(calls).toEqual(["late"]);
  });
});

describe("poor photo", () => {
  it("flags every date of a photo the model calls poor (rotated, blurred, too small)", async () => {
    fetchMock.mockResolvedValueOnce(answer(page({ photoQuality: "poor" })));
    const { reading } = await readBookletImage(image);
    expect(reading.lines[0]!.fieldWarnings).toContainEqual({ field: "date", reason: "low_confidence" });
  });
});
