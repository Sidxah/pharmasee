/**
 * insurance_coverage: one OKP indication (or exclusion) from the reference document.
 * The rule applies when every condition of `whenAll` holds.
 */
import type { Citation, InsuranceCoverageRule, TemplateRef } from "@/lib/contracts";
import { allOf } from "../conditions";
import { sentence, type EngineContext, type RuleOutcome } from "../types";

export interface InsuranceCoverageValue {
  setting: InsuranceCoverageRule["params"]["setting"];
  slCheckRequired: boolean;
  limitations: Citation[];
  effectiveFrom: string | null;
  reason: TemplateRef;
}

export function evaluateInsuranceCoverage(
  rule: InsuranceCoverageRule,
  context: EngineContext,
): RuleOutcome<InsuranceCoverageValue> {
  const summary = allOf(rule.params.whenAll, context.facts);
  return {
    ruleId: rule.id,
    applies: summary.result,
    value: {
      setting: rule.params.setting,
      slCheckRequired: rule.params.slCheckRequired,
      limitations: rule.params.limitations,
      effectiveFrom: rule.validFrom,
      reason: sentence(rule.templateKey),
    },
    steps: [],
    citations: rule.citations,
  };
}
