/** Local question parser (T09): the questions of issue #9, words only, no model. */
import { describe, expect, it } from "vitest";
import { mockKnowledgeBase as kb } from "@/mocks/knowledge";
import { parseLocal } from "./parse-local";

describe("parseLocal", () => {
  it("GSK Q1 in German: coadministration, covered, canton; flu and shingles; 55; no canton", () => {
    const parsed = parseLocal("Patient, 55 Jahre, möchte heute Grippe- und Gürtelrose-Impfung. Zusammen? Bezahlt? In meinem Kanton?", "de", kb);
    expect(parsed.types.map((item) => item.name)).toEqual(["coadministration", "okp_covered", "pharmacy_allowed_in_canton"]);
    expect(parsed.types.map((item) => item.type)).toEqual([10, 6, 3]);
    expect(parsed.vaccines).toEqual(["influenza", "zoster"]);
    expect(parsed.ageYears).toBe(55);
    expect(parsed.canton).toBeNull();
    expect(parsed.parser).toBe("local");
  });

  it("the same question in French gives the same fields", () => {
    const de = parseLocal("Patient, 55 Jahre, möchte heute Grippe- und Gürtelrose-Impfung. Zusammen? Bezahlt? In meinem Kanton?", "de", kb);
    const fr = parseLocal("Patient de 55 ans, grippe et zona aujourd'hui. Ensemble ? Remboursé ? Dans mon canton ?", "fr", kb);
    for (const field of ["types", "vaccines", "ageYears", "canton"] as const) expect(fr[field]).toEqual(de[field]);
  });

  it("Swiss French forms: rappel tétanos, Neuchâtel", () => {
    const parsed = parseLocal("rappel tétanos, 67 ans, Neuchâtel", "fr", kb);
    expect(parsed.vaccines).toEqual(["dtp_booster"]);
    expect(parsed.ageYears).toBe(67);
    expect(parsed.canton).toBe("NE");
    expect(parseLocal("2000 Neuchâtel", "fr", kb).canton).toBe("NE");
  });

  it("a brand question is refused with a template, never answered", () => {
    const parsed = parseLocal("Quel vaccin de marque contre le zona ?", "fr", kb);
    expect(parsed.refusal?.reason).toBe("brand_choice");
    expect(parsed.refusal?.message.key).toBe("refusal.brand_choice");
  });

  it("an out-of-scope vaccine: named, no vaccine of the eight", () => {
    const parsed = parseLocal("Gelbfieber?", "de", kb);
    expect(parsed.outOfScopeVaccineRaw).not.toBeNull();
    expect(parsed.vaccines).toEqual([]);
    expect(parsed.refusal?.reason).toBe("out_of_scope_vaccine");
  });

  it("a question with nothing recognised is low confidence (the facade then asks the server)", () => {
    expect(parseLocal("Was empfehlen Sie?", "de", kb).confidence).toBe("low");
  });
});
