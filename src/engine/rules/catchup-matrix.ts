/**
 * catchup_matrix: what to do when the vaccination status is unknown or incomplete.
 * v1 does not read the table row by row: when the row says `referByDefault`, the person is referred
 * to a doctor, with the passage that describes the medical work-up.
 */
import type { CatchupMatrixRule, TemplateRef } from "@/lib/contracts";
import { sentence, type RuleOutcome } from "../types";

export interface CatchupValue {
  referByDefault: boolean;
  reason: TemplateRef;
}

export function evaluateCatchupMatrix(rule: CatchupMatrixRule, statusUnknown: boolean): RuleOutcome<CatchupValue> {
  return {
    ruleId: rule.id,
    applies: statusUnknown ? 1 : 0,
    value: { referByDefault: rule.params.referByDefault, reason: sentence(rule.templateKey) },
    steps: [],
    citations: rule.citations,
  };
}
