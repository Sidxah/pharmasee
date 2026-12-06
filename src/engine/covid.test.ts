/**
 * COVID-19 rule rows (T16), read from knowledge.json. Expected answers: the demo card of CASE.md
 * (booklet B2: last dose 03.11.2025 + 6 months -> due, D01 p30), in DE and FR. Patients are fictional.
 */
import { describe, expect, it } from "vitest";

import { render } from "@/i18n/answers";
import type { PatientInput } from "@/lib/contracts";
import { cardOf, dose, input, kb, officialKb, TODAY } from "./__fixtures__/test-kb";
import { evaluate } from "./evaluate";

const run = (overrides: Partial<PatientInput>) => evaluate(input(overrides), kb, TODAY);
const covid = (date: string) => dose("covid19", date, { antigens: ["covid19"] });

describe("COVID-19 rows in knowledge.json", () => {
  it("are official rows, validated by the pipeline", () => {
    const rows = officialKb.rules.filter((rule) => rule.vaccine === "covid19");
    expect(rows.map((rule) => rule.type)).toEqual(expect.arrayContaining(["age_range", "risk_group", "interval", "insurance_coverage"]));
    expect(rows.every((rule) => rule.reviewStatus !== "proposed")).toBe(true);
  });

  it("demo card: 67, last dose 03.11.2025 -> 6 months = 03.05.2026, due, cited D01 p30", () => {
    const card = cardOf(run({ ageYears: 67, pharmacyCanton: "NE", hasVaccinationRecord: "yes", history: [covid("2025-11-03")] }).verdicts, "covid19");
    expect(card.status).toBe("due");
    expect(card.calculation.some((item) => item.outputDate === "2026-05-03")).toBe(true);
    expect(card.citations.some((item) => item.docId === "D01" && item.page === 30)).toBe(true);
    expect(card.insuranceCoverage.status).not.toBe("unknown");
    for (const lang of ["de", "fr"] as const) {
      expect(card.calculation.map((item) => render(item.text, lang)).join(" ")).toContain("03.05.2026");
    }
  });

  it("a dose two months ago is not yet due", () => {
    const card = cardOf(run({ ageYears: 67, pharmacyCanton: "NE", hasVaccinationRecord: "yes", history: [covid("2026-10-05")] }).verdicts, "covid19");
    expect(card.status).toBe("not_yet_due");
    expect(card.nextDoseDate).toBe("2027-04-05");
  });

  it("healthy 40-year-old: not indicated", () => {
    const situations = { chronic_heart_disease: "no", chronic_lung_disease: "no", immunodeficiency: "no", immunosuppressive_therapy: "no", pregnant: "no", diabetes: "no", chronic_kidney_disease: "no", chronic_liver_disease: "no", obesity_bmi_ge_35: "no", trisomy_21: "no", cancer_active_treatment: "no", transplant_sot: "no", transplant_hsct: "no" } as const;
    const card = cardOf(run({ ageYears: 40, pharmacyCanton: "ZH", hasVaccinationRecord: "yes", situations }).verdicts, "covid19");
    expect(card.status).toBe("not_indicated");
  });

  it("40 with chronic lung disease, no dose recorded: due (risk group from 16, D01 p29)", () => {
    const card = cardOf(run({ ageYears: 40, pharmacyCanton: "ZH", hasVaccinationRecord: "yes", situations: { chronic_lung_disease: "yes" } }).verdicts, "covid19");
    expect(card.status).toBe("due");
  });
});
