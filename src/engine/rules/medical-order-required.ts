/**
 * medical_order_required: the OKP pays a vaccination in the pharmacy only on medical order when one
 * of the listed situations holds, unless a written exception applies.
 */
import type { MedicalOrderRequiredRule, TemplateRef } from "@/lib/contracts";
import { allOf, anyOf, type Tri } from "../conditions";
import { sentence, type EngineContext, type RuleOutcome } from "../types";

export interface MedicalOrderValue {
  trigger: MedicalOrderRequiredRule["params"]["trigger"];
  reason: TemplateRef;
}

export function evaluateMedicalOrder(
  rule: MedicalOrderRequiredRule,
  context: EngineContext,
): RuleOutcome<MedicalOrderValue> {
  let applies: Tri = anyOf(rule.params.whenAny, context.facts).result;
  if (applies !== 0) {
    for (const exception of rule.params.exceptions) {
      const holds = allOf(exception.whenAll, context.facts).result;
      if (holds === 1) applies = 0;
      // An exception that cannot be checked does not lift the requirement: the stricter answer stands.
    }
  }
  return {
    ruleId: rule.id,
    applies,
    value: { trigger: rule.params.trigger, reason: sentence(rule.templateKey) },
    steps: [],
    citations: rule.citations,
  };
}
