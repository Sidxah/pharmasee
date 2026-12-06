/**
 * Meningococcal rule rows (T19), read from knowledge.json. Expected answers: CASE.md acceptance
 * test 6 (MenB catch-up until the 20th birthday), in DE and FR. Patients are fictional.
 */
import { describe, expect, it } from "vitest";

import { render } from "@/i18n/answers";
import type { PatientInput } from "@/lib/contracts";
import { cardOf, dose, input, kb, officialKb, TODAY } from "./__fixtures__/test-kb";
import { evaluate } from "./evaluate";

const run = (overrides: Partial<PatientInput>) => evaluate(input(overrides), kb, TODAY);
const menB = (date: string) => dose("meningococcal", date, { antigens: ["meningococcal_b"] });

describe("meningococcal rows in knowledge.json", () => {
  it("are official rows, validated by the pipeline", () => {
    const rows = officialKb.rules.filter((rule) => rule.vaccine === "meningococcal");
    expect(rows.map((rule) => rule.type)).toEqual(expect.arrayContaining(["age_range", "dose_count", "insurance_coverage"]));
    expect(rows.every((rule) => rule.reviewStatus !== "proposed")).toBe(true);
  });

  it("CASE test 6: VD, 19, MenB dose 1 on 12.09.2026 -> dose 2 due since 12.10.2026; VD not on the list -> doctor", () => {
    const card = cardOf(
      run({ ageYears: null, birthDate: "2007-09-30", pharmacyCanton: "VD", residenceCanton: "VD", hasVaccinationRecord: "yes", history: [menB("2026-09-12")] }).verdicts,
      "meningococcal",
    );
    expect(card.status).toBe("due");
    expect(card.permission).toBe("doctor_needed");
    expect(card.calculation.some((item) => item.outputDate === "2026-10-12")).toBe(true);
    for (const lang of ["de", "fr"] as const) {
      expect(card.calculation.map((item) => render(item.text, lang)).join(" ")).toContain("12.10.2026");
    }
    expect(card.citations.some((item) => item.docId === "D01" && item.page === 19)).toBe(true);
    const reasons = (lang: "de" | "fr") => card.reasons.map((item) => render(item, lang)).join(" ");
    expect(reasons("de")).toContain("20. Geburtstag");
    expect(reasons("fr")).toContain("20e anniversaire");
  });

  it("21-year-old without a risk factor: catch-up ended at the 20th birthday, not indicated", () => {
    const card = cardOf(
      run({ ageYears: 21, pharmacyCanton: "ZH", hasVaccinationRecord: "yes", situations: { asplenia: "no", complement_deficiency: "no" } }).verdicts,
      "meningococcal",
    );
    expect(card.status).toBe("not_indicated");
  });

  it("40 with asplenia: risk group -> sent to the doctor", () => {
    const card = cardOf(run({ ageYears: 40, pharmacyCanton: "ZH", hasVaccinationRecord: "yes", situations: { asplenia: "yes" } }).verdicts, "meningococcal");
    expect(card.status).toBe("due");
    expect(["doctor_needed", "medical_order_needed"]).toContain(card.permission);
  });
});
