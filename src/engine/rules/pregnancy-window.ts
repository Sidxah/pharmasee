/**
 * pregnancy_window: an indication during a window of gestational weeks (and, optionally, for a due
 * date in given months). applies: 1 = pregnant and inside the window, 0 = not pregnant or outside,
 * -1 = pregnancy or week not entered (the card says so; followups.ts asks it last).
 */
import type { PregnancyWindowRule, TemplateRef } from "@/lib/contracts";
import { parseIso } from "../dates";
import type { Tri } from "../conditions";
import { sentence, step, type EngineContext, type RuleOutcome } from "../types";

export interface PregnancyWindowValue {
  week: number | null;
  reason: TemplateRef;
}

export function evaluatePregnancyWindow(rule: PregnancyWindowRule, context: EngineContext): RuleOutcome<PregnancyWindowValue> {
  const { fromWeek, toWeek, dueDateMonths } = rule.params;
  const { situations, pregnancyWeek, expectedDueDate } = context.input;
  const pregnant = situations.pregnant ?? "unknown";
  const reason = sentence(rule.templateKey, { fromWeek, toWeek });
  let applies: Tri;
  if (pregnant === "no") applies = 0;
  else if (pregnant === "unknown" || pregnancyWeek === null) applies = -1;
  else {
    const inWeeks = pregnancyWeek >= fromWeek && (toWeek === null || pregnancyWeek <= toWeek);
    const dueMonth = expectedDueDate ? (parseIso(expectedDueDate)?.m ?? null) : null;
    const inMonths = dueDateMonths === null ? true : dueMonth === null ? null : dueDateMonths.includes(dueMonth);
    applies = !inWeeks || inMonths === false ? 0 : inMonths === null ? -1 : 1;
  }
  const steps =
    pregnancyWeek !== null && pregnant === "yes"
      ? [
          step("read_input", sentence("calc.pregnancy_week", { week: pregnancyWeek })),
          step("compare", reason, { ruleId: rule.id, citation: rule.citations[0] ?? null, result: applies }),
        ]
      : [];
  return { ruleId: rule.id, applies, value: { week: pregnancyWeek, reason }, steps, citations: rule.citations };
}
