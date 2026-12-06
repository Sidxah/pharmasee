/**
 * Interpretation of the server's transcription (one line -> one entry) and the merge of pages.
 * Lines are fictional; a test changes only the transcription it describes.
 */
import { describe, expect, it } from "vitest";

import type { BookletLine, BookletReading, BookletSectionType, BrandMapping, IsoDate } from "@/lib/contracts";
import { interpretLine, interpretReading, mergeReadings, parseBookletDate, unavailableReading } from "./booklet-interpret";

const TODAY = "2026-12-05" as IsoDate;

function line(overrides: Partial<BookletLine> = {}): BookletLine {
  return {
    id: "P1-01",
    imageIndex: 0,
    pageNumber: 1,
    sectionHeadingRaw: "Grippe",
    sectionType: "influenza",
    rowIndex: 0,
    bbox: null,
    dateRaw: "12.10.2025",
    dateReadingsRaw: [],
    productRaw: "Grippe-Impfstoff",
    entrySource: "printed_label",
    label: null,
    lotRaw: null,
    doseNoteRaw: null,
    markedColumnsRaw: [],
    stampPresent: true,
    signaturePresent: true,
    struckThrough: false,
    flags: [],
    confidence: { date: "high", product: "high", lot: "n/a", overall: "high" },
    fieldWarnings: [],
    unclearNotes: [],
    ...overrides,
  };
}

describe("brand table (kb.brandMappings, #52)", () => {
  const brands = [
    { key: "spikevax", matchRaw: ["Spikevax"], labelDescriptorSeen: null, antigens: ["covid19"], productClass: null, isLiveVaccine: null, status: "sourced", citations: [], notes: null },
    { key: "boostrix", matchRaw: ["Boostrix"], labelDescriptorSeen: null, antigens: ["pertussis", "diphtheria", "tetanus"], productClass: null, isLiveVaccine: null, status: "sourced", citations: [], notes: null },
    { key: "boostrix_polio", matchRaw: ["Boostrix Polio"], labelDescriptorSeen: null, antigens: ["diphtheria", "pertussis", "polio", "tetanus"], productClass: null, isLiveVaccine: null, status: "sourced", citations: [], notes: null },
    { key: "mencevax", matchRaw: ["Mencevax"], labelDescriptorSeen: null, antigens: null, productClass: null, isLiveVaccine: null, status: "TO_BE_SOURCED", citations: [], notes: null },
  ] as BrandMapping[];

  it("Spikevax in the flu section is read as COVID-19 and flagged as misplaced", () => {
    const entry = interpretLine(line({ productRaw: "Spikevax® LP.8.1" }), 2026, brands);
    expect(entry).toMatchObject({ vaccine: "covid19", antigens: ["covid19"] });
    expect(entry.warnings).toContainEqual({ field: "section", reason: "misplaced_section" });
    expect(entry.warnings).not.toContainEqual({ field: "product", reason: "unknown_brand" });
    expect(entry.needsPharmacistConfirmation).toBe(true);
  });

  it("the longest spelling wins (Boostrix Polio is not Boostrix)", () => {
    const entry = interpretLine(line({ sectionType: "dtp_polio", productRaw: "Boostrix-Polio" }), 2026, brands);
    expect(entry.antigens).toContain("polio");
  });

  const more = [
    { key: "sm_infanrix_dtpa_ipv", matchRaw: ["Infanrix DTPa-IPV"], labelDescriptorSeen: null, antigens: ["diphtheria", "pertussis", "polio", "tetanus"], productClass: null, isLiveVaccine: null, status: "sourced", citations: [], notes: null },
    { key: "engerix", matchRaw: ["Engerix"], labelDescriptorSeen: null, antigens: ["hepatitis_b"], productClass: null, isLiveVaccine: null, status: "sourced", citations: [], notes: null },
    { key: "sm_prevenar_20", matchRaw: ["Prevenar 20"], labelDescriptorSeen: null, antigens: ["pneumococcal_conjugate"], productClass: "PCV20", isLiveVaccine: null, status: "sourced", citations: [], notes: null },
  ] as BrandMapping[];

  it("a combined product (+Hib) is not read as the shorter product", () => {
    const entry = interpretLine(line({ sectionType: "dtp_polio", productRaw: "Infanrix DTPa-IPV+Hib" }), 2026, [...brands, ...more]);
    expect(entry.antigens).not.toEqual(["diphtheria", "pertussis", "polio", "tetanus"]);
  });

  it("a product outside the eight in the flu section is flagged, not silently blocked", () => {
    const entry = interpretLine(line({ productRaw: "Engerix-B 20" }), 2026, [...brands, ...more]);
    expect(entry).toMatchObject({ vaccine: null, antigens: ["hepatitis_b"] });
    expect(entry.warnings).toContainEqual({ field: "section", reason: "misplaced_section" });
  });

  it("a brand and a generic word naming two vaccines: neither wins", () => {
    const entry = interpretLine(line({ productRaw: "Spikevax Grippe" }), 2026, brands);
    expect(entry).toMatchObject({ vaccine: null, antigens: [] });
    expect(entry.warnings).toContainEqual({ field: "product", reason: "low_confidence" });
  });

  it("the pneumococcal class comes from the brand row or a written valence", () => {
    const fromBrand = interpretLine(line({ sectionType: "other", productRaw: "Prevenar 20" }), 2026, more);
    expect(fromBrand).toMatchObject({ vaccine: "pneumococcal", productClass: "PCV20" });
    expect(interpretLine(line({ sectionType: "other", productRaw: "PCV 20 Pneumokokken" }), 2026, more).productClass).toBe("PCV20");
    expect(interpretLine(line({ sectionType: "other", productRaw: "PCV Pneumokokken" }), 2026, more).productClass).toBeNull();
  });

  it("a brand not yet sourced stays unknown", () => {
    const entry = interpretLine(line({ sectionType: "other", productRaw: "Mencevax" }), 2026, brands);
    expect(entry).toMatchObject({ vaccine: null, antigens: [] });
    expect(entry.warnings).toContainEqual({ field: "product", reason: "unknown_brand" });
  });
});

describe("products the code cannot recognise", () => {
  it("a brand alone in the flu section (Spikevax) is not counted silently as flu", () => {
    const entry = interpretLine(line({ productRaw: "Spikevax LP.8.1" }), 2026);
    expect(entry.warnings).toContainEqual({ field: "product", reason: "unknown_brand" });
    expect(entry.needsPharmacistConfirmation).toBe(true);
    expect(entry).toMatchObject({ vaccine: null, antigens: [] }); // Confirm alone records no flu dose
  });

  it("a product that names its disease is recognised, with no extra warning", () => {
    const entry = interpretLine(line({ productRaw: "Vaxigrip Tetra Grippe 2025/26" }), 2026);
    expect(entry.warnings).toEqual([]);
    expect(entry.vaccine).toBe("influenza");
  });

  it("a line with no product text gets no brand warning", () => {
    expect(interpretLine(line({ productRaw: null }), 2026).warnings).not.toContainEqual({ field: "product", reason: "unknown_brand" });
  });
});

function reading(overrides: Partial<BookletReading> = {}): BookletReading {
  return { ...unavailableReading(["page.png"], null, "ok"), status: "ok", ...overrides };
}

describe("parseBookletDate", () => {
  it("reads a full day, a two-digit year inside the window, a month and a year", () => {
    expect(parseBookletDate("19.11.2016", 2026)).toEqual({ iso: "2016-11-19", precision: "day" });
    expect(parseBookletDate("19.11.16", 2026)).toEqual({ iso: "2016-11-19", precision: "day" });
    expect(parseBookletDate("11/2016", 2026)).toEqual({ iso: "2016-11", precision: "month" });
    expect(parseBookletDate("1977", 2026)).toEqual({ iso: "1977", precision: "year" });
  });

  it("never invents a value: unreadable characters, impossible days and missing dates give null", () => {
    expect(parseBookletDate("19.11.20[?]", 2026).iso).toBeNull();
    expect(parseBookletDate("31.02.2016", 2026).iso).toBeNull();
    expect(parseBookletDate("29.02.2015", 2026).iso).toBeNull();
    expect(parseBookletDate("29.02.2016", 2026).iso).toBe("2016-02-29");
    expect(parseBookletDate(null, 2026).iso).toBeNull();
  });
});

describe("century of a two-digit year (#7 amendment b)", () => {
  const label = (expRaw: string) => ({ brandRaw: null, descriptorRaw: null, lotRaw: null, expRaw });

  it("the birth year places the year: a dose cannot predate birth", () => {
    expect(parseBookletDate("16.6.92", 2026, { birthYear: 1959 }).iso).toBe("1992-06-16");
    expect(parseBookletDate("16.6.30", 2026, { birthYear: 1925 }).iso).toBe("1930-06-16"); // none in the window: the birth year decides
    // A misread birth year (1995 for 1959) never removes the only candidate: the dose stays.
    expect(parseBookletDate("16.6.92", 2026, { birthYear: 1995 }).iso).toBe("1992-06-16");
    expect(parseBookletDate("16.6.30", 2026).iso).toBeNull(); // no birth year: 1930 is before the window, 2030 after today
  });

  it("the label's expiry year decides when the birth year leaves two centuries open", () => {
    expect(parseBookletDate("16.6.20", 2026, { birthYear: 1915, expYear: 1922 }).iso).toBe("1920-06-16");
    expect(parseBookletDate("16.6.20", 2026, { birthYear: 1915 }).iso).toBe("2020-06-16"); // the window, the birth year does not remove it
  });

  it("expiry and birth year pointing to different centuries: no date, century_conflict", () => {
    const entry = interpretLine(line({ dateRaw: "16.6.92", label: label("EXP 06/1994") }), 2026, [], 1995);
    expect(entry.dateIso).toBeNull();
    expect(entry.warnings).toContainEqual({ field: "date", reason: "century_conflict" });
    expect(entry.needsPharmacistConfirmation).toBe(true);
  });

  it("interpretReading passes the booklet's birth year to every line", () => {
    const reading = { ...unavailableReading([], null), status: "ok" as const, lines: [line({ dateRaw: "3.5.30" })] };
    reading.header = { ...reading.header, birthDateRaw: "01.02.1925" };
    expect(interpretReading(reading, TODAY).entries[0]?.dateIso).toBe("1930-05-03"); // 1930 before the window, 2030 after today
  });
});

describe("interpretLine", () => {
  it("a clear influenza line needs no confirmation", () => {
    const entry = interpretLine(line(), 2026);
    expect(entry.vaccine).toBe("influenza");
    expect(entry.antigens).toEqual(["influenza"]);
    expect(entry.dateIso).toBe("2025-10-12");
    expect(entry.needsPharmacistConfirmation).toBe(false);
    expect(entry.confirmation).toBe("pending");
  });

  it("the printed product decides; a different section is a misplaced entry that needs confirmation", () => {
    const entry = interpretLine(line({ sectionType: "influenza", productRaw: "COVID-19 Impfstoff" }), 2026);
    expect(entry.vaccine).toBe("covid19");
    expect(entry.warnings).toContainEqual({ field: "section", reason: "misplaced_section" });
    expect(entry.needsPharmacistConfirmation).toBe(true);
  });

  it("two readings of one date: no date is chosen, both are kept, the pharmacist confirms", () => {
    const entry = interpretLine(line({ dateRaw: "19.11.16", dateReadingsRaw: ["19.11.16", "19.01.16"] }), 2026);
    expect(entry.dateIso).toBeNull();
    expect(entry.dateAlternatives).toEqual(["2016-11-19", "2016-01-19"]);
    expect(entry.warnings).toContainEqual({ field: "date", reason: "multiple_readings" });
    expect(entry.needsPharmacistConfirmation).toBe(true);
  });

  it("a copied entry counts as a dose, with a warning (#7 amendment c)", () => {
    const entry = interpretLine(line({ productRaw: "rappel Tétanos (recopié)", sectionType: "dtp_polio", doseNoteRaw: "(recopié)" }), 2026);
    expect(entry.vaccine).toBe("dtp_booster");
    expect(entry.documented).toBe(true);
    expect(entry.needsPharmacistConfirmation).toBe(true);
    expect(entry.warnings).toContainEqual({ field: "section", reason: "copied_or_no_stamp" });
  });

  it("an unknown product in an unknown section has no vaccine and needs confirmation", () => {
    const entry = interpretLine(line({ sectionType: "unknown", productRaw: "Mystery", sectionHeadingRaw: null }), 2026);
    expect(entry.vaccine).toBeNull();
    expect(entry.warnings).toContainEqual({ field: "section", reason: "unknown_section" });
    expect(entry.needsPharmacistConfirmation).toBe(true);
  });

  it("a PPV23 line is polysaccharide, a PCV20 line conjugate, with no claim beyond the printed product", () => {
    const ppv = interpretLine(line({ sectionType: "other", productRaw: "PPV23", sectionHeadingRaw: "Pneumokokken" }), 2026);
    expect(ppv.vaccine).toBe("pneumococcal");
    expect(ppv.antigens).toEqual(["pneumococcal_polysaccharide"]);
    const pcv = interpretLine(line({ sectionType: "other", productRaw: "PCV20", sectionHeadingRaw: "Pneumokokken" }), 2026);
    expect(pcv.antigens).toEqual(["pneumococcal_conjugate"]);
    const plain = interpretLine(line({ sectionType: "other", productRaw: "Pneumokokken", sectionHeadingRaw: "Pneumokokken" }), 2026);
    expect(plain.antigens).toEqual([]);
    expect(plain.needsPharmacistConfirmation).toBe(true);
  });
});

describe("interpretReading", () => {
  it("reads the birth date only when it is complete", () => {
    expect(interpretReading(reading({ header: { ...reading().header, birthDateRaw: "02.08.1959" } }), TODAY).birthDate).toBe("1959-08-02");
    expect(interpretReading(reading({ header: { ...reading().header, birthDateRaw: "08.59" } }), TODAY).birthDate).toBeNull();
  });
});

describe("mergeReadings", () => {
  it("merges pages: ids stay unique, image indexes follow the photo, a page that failed makes the booklet partial", () => {
    const page1 = reading({ images: ["a.jpg"], lines: [line({ id: "B-1", imageIndex: 0 })], sectionsSeen: [{ pageNumber: 1, sectionType: "influenza", rows: 1 }] });
    const page2 = reading({ images: ["b.jpg"], lines: [line({ id: "B-1", imageIndex: 0 })], status: "error", model: { ...reading().model, error: "http_error", fallbackUsed: true } });
    const merged = mergeReadings([page1, page2]);
    expect(merged.status).toBe("partial");
    expect(merged.images).toEqual(["a.jpg", "b.jpg"]);
    expect(merged.lines.map((item) => [item.id, item.imageIndex])).toEqual([
      ["B-1", 0],
      ["B-1-p2", 1],
    ]);
    expect(merged.model.error).toBe("http_error");
  });

  it("a section seen on any page is not reported as not photographed", () => {
    const merged = mergeReadings([
      reading({ sectionsSeen: [{ pageNumber: 1, sectionType: "tbe", rows: 1 }], sectionsNotPhotographed: ["tbe", "mmr"] }),
      reading({ sectionsNotPhotographed: ["mmr"] }),
    ]);
    expect(merged.sectionsNotPhotographed).toEqual(["mmr", "dtp_polio", "influenza", "other"]);
  });

  it("a booklet table no photo shows is not photographed (B2: no TBE page); a card has no such tables", () => {
    const seen = (...types: BookletSectionType[]) => types.map((sectionType) => ({ pageNumber: 1, sectionType, rows: 1 }));
    const booklet = mergeReadings([reading({ sectionsSeen: seen("dtp_polio", "influenza") }), reading({ sectionsSeen: seen("other") })]);
    expect(booklet.sectionsNotPhotographed).toEqual(["tbe"]);
    const card = mergeReadings([reading({ sectionsSeen: seen("basic", "other") })]);
    expect(card.sectionsNotPhotographed).toEqual([]);
  });

  it("no page readable: the review has no entries", () => {
    const merged = mergeReadings([unavailableReading(["x.jpg"], "timeout", "timeout")]);
    expect(merged.status).toBe("error");
    expect(interpretReading(merged, TODAY).entries).toEqual([]);
  });
});
