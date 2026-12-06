/**
 * Rows added in D34: contraindications valid for every vaccination (D01 p43), general conditions of
 * 20 more cantons (sheet Cantons), OKP indications for zoster and COVID-19 that had a recommendation
 * row but no coverage row. Run on the official knowledge.json. Patients are fictional.
 */
import { describe, expect, it } from "vitest";

import { render } from "@/i18n/answers";
import type { ConsultationResult, PatientInput, VaccineId } from "@/lib/contracts";
import { cardOf as cardIn, input, officialKb, TODAY } from "./__fixtures__/test-kb";
import { evaluate } from "./evaluate";
import { withSituationAnswer } from "./followups";

const run = (overrides: Partial<PatientInput>) => evaluate(input(overrides), officialKb, TODAY);
const cardOf = (result: ConsultationResult, vaccine: VaccineId) => cardIn(result.verdicts, vaccine);
const HEALTHY: PatientInput["situations"] = { pregnant: "no", immunodeficiency: "no", autoimmune_disease: "no" };

describe("contraindications valid for every vaccination", () => {
  it("anaphylaxis after a previous vaccination: doctor, on every card, with the passage of the plan in German and French", () => {
    const result = run({ ageYears: 67, pharmacyCanton: "ZH", situations: { ...HEALTHY, anaphylaxis_prior_vaccine: "yes" } });
    for (const card of result.verdicts) {
      expect(card.permission, card.vaccine).toBe("doctor_needed");
      expect(card.ruleIdsFired).toContain("SAFETY.ANAPHYLAXIS_PRIOR_VACCINE");
    }
    const flu = cardOf(result, "influenza");
    const reason = flu.doctorReasons.find((item) => item.reason.key === "doctor.contraindication_anaphylaxis");
    expect(reason?.citation).toMatchObject({ docId: "D01", page: 43, quoteLang: "de" });
    expect(flu.citations.some((item) => item.docId === "D06" && item.page === 43 && item.quoteLang === "fr")).toBe(true);
  });

  it("severe acute illness: no vaccination in the pharmacy today, sentence says to postpone", () => {
    const result = run({ ageYears: 67, pharmacyCanton: "ZH", requestedVaccines: ["influenza"], situations: { ...HEALTHY, acute_severe_illness: "yes" } });
    const flu = cardOf(result, "influenza");
    expect(flu.permission).toBe("doctor_needed");
    const reason = flu.doctorReasons.find((item) => item.reason.key === "doctor.postpone_acute_severe_illness");
    expect(reason).toBeDefined();
    expect(render(reason!.reason, "de")).toContain("verschieben");
    expect(render(reason!.reason, "fr")).toContain("différer");
  });

  it("not answered: the card is not blocked, and every answer recalls the two checks with the page of the row", () => {
    const result = run({ ageYears: 67, pharmacyCanton: "ZH", requestedVaccines: ["influenza"], situations: HEALTHY });
    expect(cardOf(result, "influenza").permission).toBe("pharmacy_may_vaccinate");
    const reminder = result.generalWarnings.find((item) => item.key === "warning.check_contraindications");
    expect(reminder?.params).toEqual({ title: "Schweizerischer Impfplan 2026", page: 43 });
    for (const lang of ["de", "fr", "en"] as const) expect(render(reminder!, lang)).toContain("43");
  });
});

describe("general conditions of the cantons", () => {
  it("SG excludes an autoimmune disease; the same person without it may be vaccinated in the pharmacy", () => {
    const base: Partial<PatientInput> = { ageYears: 70, pharmacyCanton: "SG", requestedVaccines: ["influenza"] };
    const excluded = cardOf(run({ ...base, situations: { ...HEALTHY, autoimmune_disease: "yes" } }), "influenza");
    expect(excluded.permission).toBe("doctor_needed");
    expect(excluded.ruleIdsFired).toContain("PP.SG.GENERAL");
    expect(excluded.citations.some((item) => item.docId === "T01" && item.provenance?.sheet === "Cantons" && item.provenance.row === 17)).toBe(true);
    expect(cardOf(run({ ...base, situations: HEALTHY }), "influenza").permission).toBe("pharmacy_may_vaccinate");
  });

  it("AR: pregnancy only on prescription (medical order), immunodeficiency excluded (doctor)", () => {
    const base: Partial<PatientInput> = { ageYears: 30, pharmacyCanton: "AR", requestedVaccines: ["influenza"] };
    expect(cardOf(run({ ...base, situations: { ...HEALTHY, pregnant: "yes" } }), "influenza").permission).toBe("medical_order_needed");
    expect(cardOf(run({ ...base, situations: { ...HEALTHY, immunodeficiency: "yes" } }), "influenza").permission).toBe("doctor_needed");
  });

  it("a canton whose text was not checked by the table author (AI) excludes pregnancy, as VD", () => {
    const card = cardOf(run({ ageYears: 30, pharmacyCanton: "AI", requestedVaccines: ["tbe"], situations: { ...HEALTHY, pregnant: "yes", lives_or_stays_in_tbe_risk_area: "yes" } }), "tbe");
    expect(card.permission).toBe("doctor_needed");
    expect(card.ruleIdsFired).toContain("PP.AI.GENERAL");
  });

  it("a canton that states no exclusion (BS) has no general row: an autoimmune disease does not block", () => {
    expect(officialKb.rules.some((rule) => rule.id === "PP.BS.GENERAL")).toBe(false);
    const card = cardOf(run({ ageYears: 70, pharmacyCanton: "BS", requestedVaccines: ["influenza"], situations: { ...HEALTHY, autoimmune_disease: "yes" } }), "influenza");
    expect(card.permission).toBe("pharmacy_may_vaccinate");
  });

  it("every general row quotes the whole cell of its canton", () => {
    const rows = officialKb.rules.filter((rule) => rule.type === "pharmacy_permission");
    expect(rows).toHaveLength(23);
    for (const rule of rows) {
      if (rule.type !== "pharmacy_permission") continue;
      expect(rule.citations[0]?.quote, rule.id).toBe(officialKb.cantons[rule.params.canton]?.generalConditions);
    }
  });
});

describe("OKP indications that had no coverage row", () => {
  it("zoster at 55 under an immunosuppressive treatment: indication matched, so the medical order applies", () => {
    const card = cardOf(
      run({ ageYears: 55, pharmacyCanton: "BS", requestedVaccines: ["zoster"], hasVaccinationRecord: "yes", situations: { ...HEALTHY, immunosuppressive_therapy: "yes" } }),
      "zoster",
    );
    expect(card.ruleIdsFired).toContain("ZOS.OKP.RISK_IMMUNOSUPPRESSIVE_THERAPY_50");
    expect(card.ruleIdsFired).toContain("MO.IMMUNODEFICIENCY");
    expect(card.permission).toBe("medical_order_needed");
  });

  it("COVID-19 at 40 with a chronic lung disease is an OKP indication", () => {
    const card = cardOf(
      run({ ageYears: 40, pharmacyCanton: "BS", requestedVaccines: ["covid19"], hasVaccinationRecord: "yes", situations: { ...HEALTHY, chronic_lung_disease: "yes" } }),
      "covid19",
    );
    expect(card.ruleIdsFired).toContain("COV.OKP.RISK.CHRONIC_LUNG_DISEASE");
    expect(card.insuranceCoverage.status).toBe("covered");
  });
});

describe("the question that names two facts", () => {
  it("'no' to 'immunodeficiency or immunosuppressive treatment?' answers both: zoster at 55 is not indicated, not 'information missing'", () => {
    const open = run({ ageYears: 55, pharmacyCanton: "ZH", requestedVaccines: ["zoster"], hasVaccinationRecord: "yes" });
    const question = open.followUps.find((item) => item.field === "immunodeficiency");
    expect(question?.affectsVaccines).toEqual(["zoster"]);
    const answered = run({
      ageYears: 55,
      pharmacyCanton: "ZH",
      requestedVaccines: ["zoster"],
      hasVaccinationRecord: "yes",
      situations: withSituationAnswer({}, "immunodeficiency", "no"),
    });
    expect(answered.input.situations).toMatchObject({ immunodeficiency: "no", immunosuppressive_therapy: "no" });
    expect(cardOf(answered, "zoster").status).toBe("not_indicated");
  });

  it("'yes' sets the asked fact only, and an answer already given for the second fact is kept", () => {
    expect(withSituationAnswer({}, "immunodeficiency", "yes")).toEqual({ immunodeficiency: "yes" });
    expect(withSituationAnswer({ immunosuppressive_therapy: "yes" }, "immunodeficiency", "no")).toEqual({
      immunodeficiency: "no",
      immunosuppressive_therapy: "yes",
    });
  });
});
