/**
 * Rule types the narrow engine (B3) does not evaluate yet. A vaccine whose recommendation depends on
 * one of them gets "information missing" with a place to check, never a guessed status.
 */
import type { Rule, RuleType } from "@/lib/contracts";
import type { RuleOutcome } from "../types";

/** Every rule type has an evaluator since T11; the list stays so a new type can be parked here first. */
export const NOT_ENCODED_TYPES: readonly RuleType[] = [];

export function isNotEncoded(rule: Rule): boolean {
  return NOT_ENCODED_TYPES.includes(rule.type);
}

export function evaluateNotEncoded(rule: Rule): RuleOutcome<null> {
  return { ruleId: rule.id, applies: -1, value: null, steps: [], citations: rule.citations };
}
