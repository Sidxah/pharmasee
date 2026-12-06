/** refer_to_doctor: a contraindication, a postponement or a specialist case when one condition holds. */
import type { ReferToDoctorRule, TemplateRef } from "@/lib/contracts";
import { anyOf } from "../conditions";
import { sentence, type EngineContext, type RuleOutcome } from "../types";

export interface ReferToDoctorValue {
  effect: ReferToDoctorRule["params"]["effect"];
  reason: TemplateRef;
}

export function evaluateReferToDoctor(rule: ReferToDoctorRule, context: EngineContext): RuleOutcome<ReferToDoctorValue> {
  return {
    ruleId: rule.id,
    applies: anyOf(rule.params.whenAny, context.facts).result,
    value: { effect: rule.params.effect, reason: sentence(rule.templateKey) },
    steps: [],
    citations: rule.citations,
  };
}
