/**
 * RSV rule rows (T18), read from knowledge.json. Expected answers: CASE.md acceptance test 7, in DE
 * and FR. Patients are fictional.
 */
import { describe, expect, it } from "vitest";

import { render } from "@/i18n/answers";
import type { PatientInput } from "@/lib/contracts";
import { cardOf, dose, input, kb, officialKb, TODAY } from "./__fixtures__/test-kb";
import { evaluate } from "./evaluate";

const run = (overrides: Partial<PatientInput>) => evaluate(input(overrides), kb, TODAY);

describe("RSV rows in knowledge.json", () => {
  it("are official rows, validated by the pipeline", () => {
    const rows = officialKb.rules.filter((rule) => rule.vaccine === "rsv");
    expect(rows.map((rule) => rule.type)).toEqual(expect.arrayContaining(["age_range", "risk_group", "pregnancy_window", "insurance_coverage"]));
    expect(rows.every((rule) => rule.reviewStatus !== "proposed")).toBe(true);
  });

  it("CASE test 7: BE, 78 -> recommended single dose (D05 p6), BE allows, not OKP-covered (D02 p21)", () => {
    const card = cardOf(run({ ageYears: 78, pharmacyCanton: "BE", residenceCanton: "BE", hasVaccinationRecord: "yes" }).verdicts, "rsv");
    expect(card.status).toBe("due");
    expect(card.permission).toBe("pharmacy_may_vaccinate");
    expect(card.insuranceCoverage.status).toBe("not_covered");
    expect(card.citations.some((item) => item.docId === "D05" && item.page === 6)).toBe(true);
    for (const lang of ["de", "fr"] as const) expect(render(card.insuranceCoverage.reason, lang).length).toBeGreaterThan(0);
  });

  it("78 with one RSV dose already: single dose recorded, nothing more", () => {
    const card = cardOf(run({ ageYears: 78, pharmacyCanton: "BE", hasVaccinationRecord: "yes", history: [dose("rsv", "2025-10-20", { antigens: ["rsv"] })] }).verdicts, "rsv");
    expect(card.status).toBe("up_to_date");
  });

  it("70 with chronic heart disease: risk group 65-74 -> due", () => {
    const card = cardOf(run({ ageYears: 70, pharmacyCanton: "BE", hasVaccinationRecord: "yes", situations: { chronic_heart_disease: "yes" } }).verdicts, "rsv");
    expect(card.status).toBe("due");
  });

  it("70 without any risk condition: not indicated", () => {
    const situations = { chronic_heart_disease: "no", chronic_lung_disease: "no", copd: "no", asthma_severe: "no", pregnant: "no" } as const;
    const card = cardOf(run({ ageYears: 70, pharmacyCanton: "BE", hasVaccinationRecord: "yes", situations }).verdicts, "rsv");
    expect(card.status).toBe("not_indicated");
  });

  it("40 with chronic lung disease (very high risk band): never pharmacy alone", () => {
    const card = cardOf(run({ ageYears: 40, pharmacyCanton: "BE", hasVaccinationRecord: "yes", situations: { chronic_lung_disease: "yes" } }).verdicts, "rsv");
    expect(card.status).toBe("due");
    expect(["doctor_needed", "medical_order_needed"]).toContain(card.permission);
  });
});
