/**
 * dose_count: a series of N doses on a schedule counted from dose 1, e.g. zoster 0 and 2 months
 * (D01 p15), TBE 0, 1 and 6-12 months (D01 p22). A schedule entry [a, b] is a window of a to b months.
 * applies: 1 = series complete, 0 = a dose is missing, -1 = no dose date is known.
 */
import type { DoseCountRule, IsoDate } from "@/lib/contracts";
import { addMonths } from "../dates";
import { sentence, step, type EngineContext, type RuleOutcome, type StepDraft } from "../types";

export interface DoseCountValue {
  doses: number;
  given: number;
  /** Number of the next dose (1-based), null when the series is complete. */
  nextDose: number | null;
  /** First day of the next dose's window (null when complete or no dose yet). */
  nextEarliest: IsoDate | null;
  /** Last day of the window, null when the source gives no upper bound. */
  nextLatest: IsoDate | null;
}

export function evaluateDoseCount(rule: DoseCountRule, context: EngineContext, doseDates: IsoDate[]): RuleOutcome<DoseCountValue> {
  const { doses, scheduleMonths } = rule.params;
  const sorted = [...doseDates].sort();
  const given = sorted.length;
  const first = sorted[0];
  const complete = given >= doses;
  const nextDose = complete ? null : given + 1;
  const base: DoseCountValue = { doses, given, nextDose, nextEarliest: null, nextLatest: null };
  const ruleStep = step("select_rule", sentence(rule.templateKey), { ruleId: rule.id, citation: rule.citations[0] ?? null });
  const countStep = step("read_input", sentence("calc.series_doses_given", { given, doses }), { result: complete ? 1 : 0 });

  if (first === undefined) {
    return { ruleId: rule.id, applies: -1, value: base, steps: [ruleStep, countStep], citations: rule.citations };
  }
  if (complete) {
    return { ruleId: rule.id, applies: 1, value: base, steps: [ruleStep, countStep], citations: rule.citations };
  }

  const slot = scheduleMonths[given];
  if (slot === undefined) {
    // The row lists fewer schedule entries than doses: nothing to compute, never a guess.
    return { ruleId: rule.id, applies: -1, value: base, steps: [ruleStep, countStep], citations: rule.citations };
  }
  const [fromMonths, toMonths] = Array.isArray(slot) ? slot : [slot, null];
  const nextEarliest = addMonths(first, fromMonths);
  const nextLatest = toMonths === null ? null : addMonths(first, toMonths);
  const steps: StepDraft[] = [
    ruleStep,
    countStep,
    step(
      "add_interval",
      toMonths === null
        ? sentence("calc.series_next_dose", { dose: given + 1, from: first, months: fromMonths, result: nextEarliest })
        : sentence("calc.series_next_window", { dose: given + 1, from: first, fromMonths, toMonths, start: nextEarliest, end: nextLatest ?? "" }),
      { ruleId: rule.id, inputDate: first, outputDate: nextEarliest, isResult: true },
    ),
  ];
  return { ruleId: rule.id, applies: 0, value: { ...base, nextEarliest, nextLatest }, steps, citations: rule.citations };
}
