/**
 * coverage.ts: the OKP coverage layer, independent of the canton permission.
 * Rules are those in force on `coverageDate` (the pharmacy rules start on a later day than "today").
 */
import type { InsuranceCoverage, VaccineId, VerdictStatus } from "@/lib/contracts";
import { ref } from "@/i18n/answers";
import { evaluateInsuranceCoverage } from "./rules/insurance-coverage";
import { rulesOf, uniqueCitations, type EngineContext } from "./types";

export interface CoverageResult {
  coverage: InsuranceCoverage;
  /** True when an OKP indication matched: only then can a medical order be the condition of payment. */
  indicationMatched: boolean;
  ruleIds: string[];
}

function unknown(context: EngineContext, key: "coverage.unknown" | "coverage.no_dose_due"): CoverageResult {
  return {
    coverage: {
      status: "unknown",
      evaluatedAt: context.coverageDate,
      effectiveFrom: null,
      slCheckRequired: false,
      reason: ref(key, {}),
      citations: [],
    },
    indicationMatched: false,
    ruleIds: [],
  };
}

export function evaluateCoverage(vaccine: VaccineId, status: VerdictStatus, context: EngineContext): CoverageResult {
  if (status === "up_to_date") return unknown(context, "coverage.no_dose_due");
  if (status === "information_missing") return unknown(context, "coverage.unknown");

  const outcomes = rulesOf(context.kb, vaccine, "insurance_coverage", context.coverageDate).map((rule) =>
    evaluateInsuranceCoverage(rule, context),
  );
  if (outcomes.length === 0) return unknown(context, "coverage.unknown");

  const excluded = outcomes.find((item) => item.value.setting === "not_covered" && item.applies === 1);
  if (excluded) {
    return {
      coverage: {
        status: "not_covered",
        evaluatedAt: context.coverageDate,
        effectiveFrom: excluded.value.effectiveFrom,
        slCheckRequired: false,
        reason: excluded.value.reason,
        citations: excluded.citations,
      },
      indicationMatched: false,
      ruleIds: [excluded.ruleId],
    };
  }

  const matched = outcomes.filter((item) => item.value.setting !== "not_covered" && item.applies === 1);
  const first = matched[0];
  if (!first) {
    return {
      coverage: {
        status: "not_covered",
        evaluatedAt: context.coverageDate,
        effectiveFrom: null,
        slCheckRequired: false,
        reason: ref("coverage.no_indication_matched", {}),
        citations: [],
      },
      indicationMatched: false,
      ruleIds: [],
    };
  }
  const withoutOrder = matched.some((item) => item.value.setting === "pharmacy_without_order");
  return {
    coverage: {
      status: withoutOrder ? "covered" : "covered_with_medical_order",
      evaluatedAt: context.coverageDate,
      effectiveFrom: first.value.effectiveFrom,
      slCheckRequired: matched.some((item) => item.value.slCheckRequired),
      reason: withoutOrder ? first.value.reason : ref("coverage.covered_with_medical_order", {}),
      citations: uniqueCitations(matched.flatMap((item) => [...item.citations, ...item.value.limitations])),
    },
    indicationMatched: true,
    ruleIds: matched.map((item) => item.ruleId),
  };
}
