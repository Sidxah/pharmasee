/**
 * coadministration: may the requested vaccines be given on the same day?
 * Sentence parameters: { vaccines } = the requested vaccine ids, comma-separated.
 */
import type { CoadministrationRule, TemplateRef, VaccineId } from "@/lib/contracts";
import { sentence, type RuleOutcome } from "../types";

export interface CoadministrationValue {
  sameDayAllowed: boolean;
  differentSites: boolean;
  minSpacingDays: number | null;
  reason: TemplateRef;
}

export function evaluateCoadministration(
  rule: CoadministrationRule,
  requested: VaccineId[],
): RuleOutcome<CoadministrationValue> {
  const covered = rule.params.vaccines;
  const applies = covered.includes("*") || requested.every((vaccine) => covered.includes(vaccine));
  return {
    ruleId: rule.id,
    applies: applies ? 1 : 0,
    value: {
      sameDayAllowed: rule.params.sameDayAllowed,
      differentSites: rule.params.differentSites,
      minSpacingDays: rule.params.minSpacingDays,
      reason: sentence(rule.templateKey, { vaccines: requested.join(",") }),
    },
    steps: [],
    citations: rule.citations,
  };
}
