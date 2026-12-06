/**
 * Pneumococcal rule rows (T15), read from knowledge.json. Expected answers: CASE.md acceptance
 * test 4 and the demo "wow moment" (NE doctor needed, both passages; ZH pharmacy may vaccinate).
 * Patients are fictional.
 */
import { describe, expect, it } from "vitest";

import { render } from "@/i18n/answers";
import type { PatientInput } from "@/lib/contracts";
import { cardOf, dose, input, kb, officialKb, TODAY } from "./__fixtures__/test-kb";
import { evaluate } from "./evaluate";

const run = (overrides: Partial<PatientInput>) => evaluate(input(overrides), kb, TODAY);
const senior = (overrides: Partial<PatientInput> = {}) => run({ ageYears: 67, pharmacyCanton: "NE", hasVaccinationRecord: "yes", ...overrides });
const pneumo = (date: string, productClass: string) =>
  dose("pneumococcal", date, { antigens: [productClass.startsWith("PPV") ? "pneumococcal_polysaccharide" : "pneumococcal_conjugate"], productClass });

describe("pneumococcal rows in knowledge.json", () => {
  it("are official rows", () => {
    const types = officialKb.rules.filter((rule) => rule.vaccine === "pneumococcal").map((rule) => rule.type);
    expect(types).toEqual(expect.arrayContaining(["product_transition", "insurance_coverage"]));
  });

  it("CASE test 4: 67, no PCV recorded -> one conjugate dose recommended; NE -> doctor needed, both passages", () => {
    const card = cardOf(senior().verdicts, "pneumococcal");
    expect(card.status).toBe("due");
    expect(card.permission).toBe("doctor_needed");
    const impacting = card.conflicts.filter((item) => item.impactsThisPatient);
    expect(impacting.length).toBeGreaterThan(0);
    const docs = impacting.flatMap((item) => item.conflict.values.map((value) => value.citation?.docId ?? null));
    expect(docs).toEqual(expect.arrayContaining(["T01", "D04"]));
    expect(card.citations.some((item) => item.docId === "D01" && item.page === 16)).toBe(true);
    for (const lang of ["de", "fr"] as const) expect(card.reasons.map((item) => render(item, lang)).join(" ")).toMatch(/PCV/);
  });

  it("demo: the same patient in ZH -> pharmacy may vaccinate (Rules row 207)", () => {
    expect(cardOf(senior({ pharmacyCanton: "ZH" }).verdicts, "pneumococcal").permission).toBe("pharmacy_may_vaccinate");
  });

  it("PCV13 only, at least 1 year ago -> due; less than 1 year -> not yet due with the date", () => {
    expect(cardOf(senior({ history: [pneumo("2025-03-01", "PCV13")] }).verdicts, "pneumococcal").status).toBe("due");
    const recent = cardOf(senior({ history: [pneumo("2026-06-01", "PCV13")] }).verdicts, "pneumococcal");
    expect(recent.status).toBe("not_yet_due");
    expect(recent.nextDoseDate).toBe("2027-06-01");
  });

  it("PCV20 already given -> nothing more; PPV23 only -> a conjugate dose", () => {
    expect(cardOf(senior({ history: [pneumo("2024-01-10", "PCV20")] }).verdicts, "pneumococcal").status).toBe("up_to_date");
    expect(cardOf(senior({ history: [pneumo("2019-05-01", "PPV23")] }).verdicts, "pneumococcal").status).toBe("due");
  });

  it("under 65 without a risk row -> not indicated", () => {
    expect(cardOf(run({ ageYears: 50, pharmacyCanton: "ZH", hasVaccinationRecord: "yes" }).verdicts, "pneumococcal").status).toBe("not_indicated");
  });

  it("OKP from 65 on the 2027 rules, conjugate vaccine only (D02 p10)", () => {
    const card = cardOf(senior({ pharmacyCanton: "ZH" }).verdicts, "pneumococcal");
    expect(card.insuranceCoverage.status).toBe("covered");
    expect(card.insuranceCoverage.citations.map((item) => item.docId)).toContain("D02");
  });
});
