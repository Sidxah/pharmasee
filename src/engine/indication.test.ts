/**
 * Unknown facts must give "information missing", never "not indicated" (PR #37, fix 1 and fix 2).
 * Rows are built inside the test (testRule) or read from the knowledge base; a test only changes
 * the patient or removes schedule rows, never a quote.
 */
import { describe, expect, it } from "vitest";

import type { ExposureRule, PregnancyWindowRule, RiskGroupRule, Rule, RuleType, VaccineId } from "@/lib/contracts";
import { dose, input, kb, kbWith, ruleById, testRule, TODAY } from "./__fixtures__/test-kb";
import { buildContext } from "./evaluate";
import { evaluateStatus } from "./recommendation";

const SCHEDULE_TYPES: RuleType[] = ["dose_count", "interval", "booster_every_n_years", "product_transition", "seasonal_window"];

const tbeExposure = testRule<ExposureRule>({
  id: "TEST.TBE.EXPOSURE",
  type: "exposure",
  vaccine: "tbe",
  params: { exposure: "lives_or_stays_in_tbe_risk_area", excludedCantons: ["TI"], minAgeYears: null, lookbackYears: null },
});

const rsvPregnancy = testRule<PregnancyWindowRule>({
  id: "TEST.RSV.PREGNANCY",
  type: "pregnancy_window",
  vaccine: "rsv",
  params: { fromWeek: 24, idealUntilWeek: null, toWeek: 36, scope: "every_pregnancy", dueDateMonths: null },
});

const immunoRisk = testRule<RiskGroupRule>({
  id: "TEST.ZOSTER.IMMUNO",
  type: "risk_group",
  vaccine: "zoster",
  params: {
    tiers: [
      {
        minAgeYears: null,
        maxAgeYearsExclusive: null,
        anyOf: [{ fact: "immunodeficiency", op: "==", value: "yes" }],
        level: "risk_group",
        referToDoctor: false,
      },
    ],
  },
});

const kbTest = kbWith([tbeExposure, rsvPregnancy, immunoRisk]);

/** The knowledge base without the schedule rows of one vaccine: an indicated vaccine with no schedule. */
function withoutSchedule(vaccine: VaccineId): typeof kb {
  const rules: Rule[] = kbTest.rules.filter((rule) => !(rule.vaccine === vaccine && SCHEDULE_TYPES.includes(rule.type)));
  return { ...kbTest, rules };
}

/** Every fact of the risk rows of one vaccine answered "no" (the healthy answer). */
function allRiskNo(id: string, type: "risk_group") {
  const rule = ruleById(id, type);
  return Object.fromEntries(rule.params.tiers.flatMap((tier) => (tier.anyOf === "all" ? [] : tier.anyOf.map((item) => [item.fact, "no"]))));
}

function statusOf(vaccine: VaccineId, overrides: Parameters<typeof input>[0], knowledge = kbTest) {
  return evaluateStatus(vaccine, buildContext(input(overrides), knowledge, TODAY)).status;
}

describe("indication: unknown facts are information missing", () => {
  it("TBE, age 40, residence unknown, no exposure answer: information missing, not not_indicated", () => {
    expect(statusOf("tbe", { ageYears: 40 })).toBe("information_missing");
  });

  it("TBE, residence TI (excluded), exposure unknown: information missing", () => {
    expect(statusOf("tbe", { ageYears: 40, residenceCanton: "TI" })).toBe("information_missing");
  });

  it("RSV, age 30, pregnancy unknown: information missing", () => {
    expect(statusOf("rsv", { ageYears: 30, situations: allRiskNo("RSV.REC.RISK", "risk_group") })).toBe("information_missing");
  });

  it("risk_group at unknown (immunodeficiency not entered): information missing", () => {
    expect(statusOf("zoster", { ageYears: 40 })).toBe("information_missing");
  });

  it("fix 2: an indicated vaccine with no schedule row never shows up_to_date from one entry", () => {
    const oneEntry = input({
      ageYears: 70,
      situations: { immunodeficiency: "yes" },
      hasVaccinationRecord: "yes",
      history: [dose("zoster", "2025-03-01", { antigens: ["zoster"] })],
    });
    expect(evaluateStatus("zoster", buildContext(oneEntry, withoutSchedule("zoster"), TODAY)).status).toBe("information_missing");
  });

  it("every indication rule answered 0: not_indicated stays", () => {
    expect(statusOf("tbe", { ageYears: 40, residenceCanton: "TI", situations: { lives_or_stays_in_tbe_risk_area: "no" } })).toBe(
      "not_indicated",
    );
    expect(statusOf("zoster", { ageYears: 40, situations: allRiskNo("ZOS.REC.RISK_IMMUNODEFICIENCY", "risk_group") }, kb)).toBe("not_indicated");
  });
});
