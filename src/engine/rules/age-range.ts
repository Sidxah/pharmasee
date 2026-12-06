/**
 * age_range: a recommendation, a coverage or a permission that depends on age only.
 * Sentence parameters: { minAge, maxAge } (maxAge = last year of age included, or null).
 */
import type { AgeRangeRule, RecommendationLevel, TemplateRef } from "@/lib/contracts";
import { ageInBand } from "../conditions";
import { sentence, step, type EngineContext, type RuleOutcome } from "../types";

export interface AgeRangeValue {
  level: RecommendationLevel;
  scope: AgeRangeRule["params"]["scope"];
  /** True when the rule has an age bound, so that a missing age leaves it undecided. */
  needsAge: boolean;
  reason: TemplateRef;
}

export function evaluateAgeRange(rule: AgeRangeRule, context: EngineContext): RuleOutcome<AgeRangeValue> {
  const { minAgeYears, maxAgeYearsExclusive, level, scope } = rule.params;
  const applies = ageInBand(context.age, minAgeYears, maxAgeYearsExclusive);
  const reason = sentence(rule.templateKey, {
    minAge: minAgeYears,
    maxAge: maxAgeYearsExclusive === null ? null : maxAgeYearsExclusive - 1,
  });
  const needsAge = minAgeYears !== null || maxAgeYearsExclusive !== null;
  const steps =
    applies === 1 && needsAge && context.age !== null
      ? [
          step("read_input", sentence("calc.age_on_reference_date", { age: context.age, today: context.today })),
          step("select_rule", reason, { ruleId: rule.id, citation: rule.citations[0] ?? null }),
        ]
      : [];
  return { ruleId: rule.id, applies, value: { level, scope, needsAge, reason }, steps, citations: rule.citations };
}
