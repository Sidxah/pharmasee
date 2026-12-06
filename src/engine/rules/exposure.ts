/**
 * exposure: an indication that depends on where the person lives or stays (e.g. TBE: everyone living
 * or staying in a risk area, all cantons but the excluded ones, D01 p22, D02 p14).
 * applies: 1 = resident of a canton that is not excluded, or the exposure was answered "yes";
 * 0 = answered "no" (or under the minimum age); -1 = not known yet (a follow-up question settles it).
 */
import type { ExposureRule, TemplateRef } from "@/lib/contracts";
import { ageInBand, triAnd, type Tri } from "../conditions";
import { sentence, step, type EngineContext, type RuleOutcome } from "../types";

export interface ExposureValue {
  /** How the exposure was established: by the canton of residence or by the answer to the question. */
  by: "residence" | "answer" | null;
  reason: TemplateRef;
}

export function evaluateExposure(rule: ExposureRule, context: EngineContext): RuleOutcome<ExposureValue> {
  const { exposure, excludedCantons, minAgeYears } = rule.params;
  const residence = context.input.residenceCanton;
  const answer = context.input.situations[exposure] ?? "unknown";
  let exposed: Tri;
  let by: ExposureValue["by"] = null;
  if (answer === "yes") {
    exposed = 1;
    by = "answer";
  } else if (residence !== null && !excludedCantons.includes(residence)) {
    exposed = 1;
    by = "residence";
  } else if (answer === "no") {
    exposed = 0;
  } else {
    exposed = -1;
  }
  const applies = triAnd([exposed, ageInBand(context.age, minAgeYears, null)]);
  const reason = sentence(rule.templateKey, { situations: exposure });
  const steps =
    applies === 1
      ? [
          by === "residence" && residence !== null
            ? step("read_input", sentence("calc.residence_in_area", { canton: residence }))
            : step("read_input", sentence("calc.exposure_answered", { situation: exposure })),
          step("select_rule", reason, { ruleId: rule.id, citation: rule.citations[0] ?? null }),
        ]
      : [];
  return { ruleId: rule.id, applies, value: { by, reason }, steps, citations: rule.citations };
}
