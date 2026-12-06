/**
 * One test per rule evaluator. The rule rows are the real rows of the narrow fixture
 * (quotes checked by the pipeline validator); a test only changes the patient, never a quote.
 */
import { describe, expect, it } from "vitest";

import { input, kb, ruleById, TODAY } from "../__fixtures__/test-kb";
import { buildContext } from "../evaluate";
import { evaluateAgeRange } from "./age-range";
import { evaluateBooster } from "./booster-every-n-years";
import { evaluateCatchupMatrix } from "./catchup-matrix";
import { evaluateCoadministration } from "./coadministration";
import { evaluateInsuranceCoverage } from "./insurance-coverage";
import { evaluateMedicalOrder } from "./medical-order-required";
import { evaluateNotEncoded, isNotEncoded } from "./not-encoded";
import { evaluatePharmacyPermission } from "./pharmacy-permission";
import { evaluateReferToDoctor } from "./refer-to-doctor";
import { evaluateRiskGroup } from "./risk-group";
import { classifySeasonDose, evaluateSeasonalWindow } from "./seasonal-window";

const context = (overrides: Parameters<typeof input>[0] = {}, today = TODAY) => buildContext(input(overrides), kb, today);

describe("rule evaluators", () => {
  it("age_range: applies from the minimum age, undecided without an age", () => {
    const rule = ruleById("FLU.REC.AGE65", "age_range");
    const minAge = rule.params.minAgeYears ?? 0;
    expect(evaluateAgeRange(rule, context({ ageYears: minAge })).applies).toBe(1);
    expect(evaluateAgeRange(rule, context({ ageYears: minAge - 1 })).applies).toBe(0);
    expect(evaluateAgeRange(rule, context()).applies).toBe(-1);
    const outcome = evaluateAgeRange(rule, context({ ageYears: minAge }));
    expect(outcome.value.reason).toEqual({ key: rule.templateKey, params: { minAge, maxAge: null } });
    expect(outcome.steps.at(-1)?.citation).toEqual(rule.citations[0]);
  });

  it("risk_group: cites the passage of the condition that matched", () => {
    const rule = ruleById("FLU.REC.RISK_COMPLICATIONS", "risk_group");
    expect(evaluateRiskGroup(rule, context({ situations: { diabetes: "no" } })).applies).toBe(-1);
    const allNo = Object.fromEntries(
      rule.params.tiers.flatMap((tier) => (tier.anyOf === "all" ? [] : tier.anyOf.map((item) => [item.fact, "no"]))),
    );
    expect(evaluateRiskGroup(rule, context({ situations: allNo })).applies).toBe(0);
    const outcome = evaluateRiskGroup(rule, context({ situations: { chronic_lung_disease: "yes" } }));
    expect(outcome.applies).toBe(1);
    expect(outcome.value.matched).toEqual(["chronic_lung_disease"]);
    expect(outcome.citations).toHaveLength(2);
    expect(outcome.citations[1]?.quote).toContain("Lungenerkrankung");
  });

  it("seasonal_window: the season starts on the last yearly mark", () => {
    const rule = ruleById("FLU.SEASON", "seasonal_window");
    const outcome = evaluateSeasonalWindow(rule, context());
    const start = `2026-${rule.params.preferredStart}`;
    expect(outcome.value.seasonStart).toBe(start);
    expect(outcome.value.nextSeasonStart).toBe(`2027-${rule.params.preferredStart}`);
    expect(outcome.value.openEnded).toBe(true);
    expect(classifySeasonDose(start, start)).toBe("in_season");
    expect(classifySeasonDose("2026-09-30", start)).toBe("before_window_same_year");
    expect(classifySeasonDose("2025-11-03", start)).toBe("earlier_season");
    expect(evaluateSeasonalWindow(rule, context({}, "2026-09-01")).value.seasonStart).toBe(`2025-${rule.params.preferredStart}`);
  });

  it("booster_every_n_years: the interval comes from the age at the last dose, or from a modifier", () => {
    const rule = ruleById("DTP.BOOST.AGE_AT_DOSE", "booster_every_n_years");
    for (const band of rule.params.byAgeAtLastDose) {
      const outcome = evaluateBooster(rule, context(), "2004-09-07", band.fromAge);
      expect(outcome.value.years).toBe(band.years);
      expect(outcome.value.next).toBe(`${2004 + band.years}-09-07`);
    }
    const youngest = Math.min(...rule.params.byAgeAtLastDose.map((band) => band.fromAge));
    expect(evaluateBooster(rule, context(), "2004-09-07", youngest - 1).value.missing).toBe("no_band");
    expect(evaluateBooster(rule, context(), "2004-09-07", null).value.missing).toBe("age_at_dose");

    const modifier = rule.params.modifiers[0];
    if (!modifier) throw new Error("the fixture rule has no modifier");
    const modified = evaluateBooster(rule, context({ situations: { [modifier.if]: "yes" } }), "2004-09-07", 45);
    expect(modified.value.years).toBe(modifier.years);
    expect(modified.steps[0]?.citation?.quote).toContain("Immundefizienz");
    expect(evaluateBooster(rule, context({}, "2024-09-06"), "2004-09-07", 45).value.reached).toBe(false);
    expect(evaluateBooster(rule, context({}, "2024-09-07"), "2004-09-07", 45).value.reached).toBe(true);
  });

  it("insurance_coverage: applies when every condition holds", () => {
    const byAge = ruleById("FLU.OKP.AGE65", "insurance_coverage");
    expect(evaluateInsuranceCoverage(byAge, context({ ageYears: 67 })).applies).toBe(1);
    expect(evaluateInsuranceCoverage(byAge, context({ ageYears: 55 })).applies).toBe(0);
    expect(evaluateInsuranceCoverage(byAge, context()).applies).toBe(-1);
    const excluded = ruleById("OKP.NO_OCCUPATIONAL_TRAVEL", "insurance_coverage");
    expect(evaluateInsuranceCoverage(excluded, context({ indication: "travel" })).applies).toBe(1);
    expect(evaluateInsuranceCoverage(excluded, context()).applies).toBe(0);
    expect(evaluateInsuranceCoverage(excluded, context()).value.setting).toBe("not_covered");
  });

  it("medical_order_required: fires on a listed situation, and a written exception lifts it", () => {
    const rule = ruleById("MO.PREGNANCY", "medical_order_required");
    expect(evaluateMedicalOrder(rule, context({ situations: { pregnant: "yes" } })).applies).toBe(1);
    expect(evaluateMedicalOrder(rule, context({ situations: { pregnant: "no" } })).applies).toBe(0);
    expect(evaluateMedicalOrder(rule, context()).applies).toBe(-1);
    const citation = rule.citations[0];
    if (!citation) throw new Error("no citation");
    const withException = {
      ...rule,
      params: { ...rule.params, exceptions: [{ whenAll: [{ fact: "ageYears" as const, op: ">=" as const, value: 0 }], citation }] },
    };
    expect(evaluateMedicalOrder(withException, context({ ageYears: 30, situations: { pregnant: "yes" } })).applies).toBe(0);
    // An exception that cannot be checked does not lift the requirement.
    expect(evaluateMedicalOrder(withException, context({ situations: { pregnant: "yes" } })).applies).toBe(1);
  });

  it("pharmacy_permission: canton exclusions, with or without 'unless prescribed'", () => {
    const zurich = ruleById("PP.ZH.GENERAL", "pharmacy_permission");
    const pregnant = evaluatePharmacyPermission(zurich, context({ pharmacyCanton: "ZH", situations: { pregnant: "yes" } }));
    expect(pregnant.applies).toBe(1);
    expect(pregnant.value.excluded.map((item) => [item.situation, item.unlessPrescribed])).toEqual([["pregnant", true]]);
    const autoimmune = evaluatePharmacyPermission(zurich, context({ pharmacyCanton: "ZH", situations: { autoimmune_disease: "yes" } }));
    expect(autoimmune.value.excluded[0]?.unlessPrescribed).toBe(false);
    expect(autoimmune.value.excluded[0]?.reason.key).toBe(zurich.templateKey);
    // Another canton: the row does not apply.
    expect(evaluatePharmacyPermission(zurich, context({ pharmacyCanton: "NE", situations: { pregnant: "yes" } })).applies).toBe(0);
    expect(evaluatePharmacyPermission(zurich, context({ pharmacyCanton: "ZH" })).applies).toBe(-1);
  });

  it("coadministration: a row for every vaccine answers any pair", () => {
    const rule = ruleById("COADMIN.GENERAL", "coadministration");
    const outcome = evaluateCoadministration(rule, ["influenza", "dtp_booster"]);
    expect(outcome.applies).toBe(1);
    expect(outcome.value.sameDayAllowed).toBe(true);
    expect(outcome.value.reason.params).toEqual({ vaccines: "influenza,dtp_booster" });
    const narrowRule = { ...rule, params: { ...rule.params, vaccines: ["influenza" as const, "covid19" as const] } };
    expect(evaluateCoadministration(narrowRule, ["influenza", "zoster"]).applies).toBe(0);
  });

  it("catchup_matrix: unknown status is referred, with the passage", () => {
    const rule = ruleById("DTP.CATCHUP.UNKNOWN_STATUS", "catchup_matrix");
    expect(evaluateCatchupMatrix(rule, true).applies).toBe(1);
    expect(evaluateCatchupMatrix(rule, true).value.referByDefault).toBe(true);
    expect(evaluateCatchupMatrix(rule, false).applies).toBe(0);
  });

  it("refer_to_doctor: fires when one condition holds", () => {
    const source = ruleById("MO.PREGNANCY", "medical_order_required");
    const rule = {
      ...source,
      type: "refer_to_doctor" as const,
      layer: "safety" as const,
      params: { whenAny: source.params.whenAny, effect: "refer" as const },
    };
    expect(evaluateReferToDoctor(rule, context({ situations: { pregnant: "yes" } })).applies).toBe(1);
    expect(evaluateReferToDoctor(rule, context({ situations: { pregnant: "no" } })).applies).toBe(0);
  });

  it("every rule type has an evaluator (T11); a type parked as not encoded never produces a verdict", () => {
    const source = ruleById("FLU.SEASON", "seasonal_window");
    const interval = {
      ...source,
      type: "interval" as const,
      params: { sinceEvents: ["last_dose_same_vaccine" as const], priorProductClasses: [], minInterval: {}, exceptionInterval: null },
    };
    expect(isNotEncoded(interval)).toBe(false);
    expect(isNotEncoded(source)).toBe(false);
    expect(evaluateNotEncoded(interval).applies).toBe(-1);
  });
});
