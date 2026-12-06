/**
 * pharmacy_permission: general conditions of a canton, read as situations in which the pharmacy
 * does not vaccinate (or only with a prescription).
 * Sentence parameters: { canton, situation }.
 */
import type { PharmacyPermissionRule, SituationFlag, TemplateRef } from "@/lib/contracts";
import type { Tri } from "../conditions";
import { sentence, type EngineContext, type RuleOutcome } from "../types";

export interface PharmacyPermissionValue {
  /** Situations entered as "yes" that the canton excludes. */
  excluded: { situation: SituationFlag; unlessPrescribed: boolean; reason: TemplateRef }[];
  assumedByTableAuthor: boolean;
}

export function evaluatePharmacyPermission(
  rule: PharmacyPermissionRule,
  context: EngineContext,
): RuleOutcome<PharmacyPermissionValue> {
  const { canton, excludedSituations, unlessPrescribed, assumedByTableAuthor } = rule.params;
  const excluded: PharmacyPermissionValue["excluded"] = [];
  let unknown = false;
  if (canton === context.input.pharmacyCanton) {
    for (const situation of excludedSituations) {
      const answer = context.input.situations[situation] ?? "unknown";
      if (answer === "unknown") unknown = true;
      if (answer !== "yes") continue;
      const prescribed = unlessPrescribed.includes(situation);
      excluded.push({
        situation,
        unlessPrescribed: prescribed,
        reason: prescribed
          ? sentence("doctor.canton_excluded_unless_prescribed", { canton, situation })
          : sentence(rule.templateKey, { canton, situation }),
      });
    }
  }
  const applies: Tri = excluded.length > 0 ? 1 : unknown ? -1 : 0;
  return { ruleId: rule.id, applies, value: { excluded, assumedByTableAuthor }, steps: [], citations: rule.citations };
}
