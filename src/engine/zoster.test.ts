/**
 * Zoster rule rows (T14), read from knowledge.json. Expected answers: CASE.md acceptance tests 1
 * (zoster part), 3 and 11, in DE and FR. Patients are fictional.
 */
import { describe, expect, it } from "vitest";

import { render } from "@/i18n/answers";
import type { PatientInput } from "@/lib/contracts";
import { cardOf, dose, input, kb, officialKb, TODAY } from "./__fixtures__/test-kb";
import { evaluate } from "./evaluate";

const run = (overrides: Partial<PatientInput>) => evaluate(input(overrides), kb, TODAY);
const zoster = (date: string) => dose("zoster", date, { antigens: ["zoster"], productClass: "adjuvanted_subunit_zoster" });

describe("zoster rows in knowledge.json", () => {
  it("are official rows, validated by the pipeline", () => {
    const rows = officialKb.rules.filter((rule) => rule.vaccine === "zoster");
    expect(rows.map((rule) => rule.type)).toEqual(expect.arrayContaining(["age_range", "risk_group", "dose_count", "insurance_coverage"]));
    expect(rows.every((rule) => rule.reviewStatus !== "proposed")).toBe(true);
  });

  it("CASE test 3: dose 1 on 15.10.2026 -> dose 2 on 15.12.2026, not yet due; NE allows from 65", () => {
    const result = run({ ageYears: 67, pharmacyCanton: "NE", hasVaccinationRecord: "yes", history: [zoster("2026-10-15")] });
    const card = cardOf(result.verdicts, "zoster");
    expect(card.status).toBe("not_yet_due");
    expect(card.nextDoseDate).toBe("2026-12-15");
    expect(card.permission).toBe("pharmacy_may_vaccinate");
    const shown = card.calculation.find((item) => item.isResult);
    expect(shown?.outputDate).toBe("2026-12-15");
    for (const lang of ["de", "fr"] as const) {
      expect(card.reasons.map((item) => render(item, lang)).join(" ")).toContain("15.12.2026");
    }
    expect(card.citations.some((item) => item.docId === "D01" && item.page === 15)).toBe(true);
  });

  it("CASE test 1: 55, immunocompetent -> not recommended before 65", () => {
    const card = cardOf(run({ ageYears: 55, pharmacyCanton: "ZH", situations: { immunodeficiency: "no", immunosuppressive_therapy: "no" } }).verdicts, "zoster");
    expect(card.status).toBe("not_indicated");
  });

  it("CASE test 1: 55 with immunodeficiency -> recommended, never 'pharmacy may vaccinate' (medical order, D03 p3)", () => {
    const card = cardOf(run({ ageYears: 55, pharmacyCanton: "ZH", hasVaccinationRecord: "yes", situations: { immunodeficiency: "yes" } }).verdicts, "zoster");
    expect(card.status).toBe("due");
    expect(["medical_order_needed", "doctor_needed"]).toContain(card.permission);
  });

  it("unknown immunodeficiency at 55 is undefined: the question is asked for zoster (T04)", () => {
    const result = run({ ageYears: 55, pharmacyCanton: "ZH", requestedVaccines: ["zoster"] });
    const question = result.followUps.find((item) => item.field === "immunodeficiency");
    expect(question?.affectsVaccines).toContain("zoster");
  });

  it("CASE test 11: 66, immunocompetent, NE -> recommended and allowed (Rules 101)", () => {
    const card = cardOf(run({ ageYears: 66, pharmacyCanton: "NE", hasVaccinationRecord: "yes", situations: { immunodeficiency: "no" } }).verdicts, "zoster");
    expect(card.status).toBe("due");
    expect(card.permission).toBe("pharmacy_may_vaccinate");
  });

  it("CASE test 11 changed fact: 55 in NE -> not allowed in the pharmacy (NE minimum age 65)", () => {
    const card = cardOf(run({ ageYears: 55, pharmacyCanton: "NE", hasVaccinationRecord: "yes", situations: { immunodeficiency: "yes" } }).verdicts, "zoster");
    expect(card.permission).not.toBe("pharmacy_may_vaccinate");
  });

  it("OKP from 65 with the adjuvanted subunit vaccine on 01.01.2027 rules (D02 p19)", () => {
    const card = cardOf(run({ ageYears: 67, pharmacyCanton: "NE", hasVaccinationRecord: "yes", situations: { immunodeficiency: "no" } }).verdicts, "zoster");
    expect(card.insuranceCoverage.status).toBe("covered");
    expect(card.insuranceCoverage.citations.map((item) => item.docId)).toContain("D02");
  });
});
