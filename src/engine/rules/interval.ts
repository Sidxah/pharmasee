/**
 * interval: the next dose is allowed once a minimum time has passed since an event
 * (e.g. COVID-19: 6 months since the last dose, D01 p30). The interval comes from the rule row.
 * applies: 1 = the earliest date is reached today, 0 = not yet, -1 = no event date is known.
 */
import type { IntervalRule, IsoDate } from "@/lib/contracts";
import { addDuration } from "../dates";
import { sentence, step, type EngineContext, type RuleOutcome, type StepDraft } from "../types";

export interface IntervalValue {
  /** First day the next dose may be given (null without an event date). */
  earliest: IsoDate | null;
}

export function evaluateInterval(rule: IntervalRule, context: EngineContext, lastEvent: IsoDate | null): RuleOutcome<IntervalValue> {
  if (lastEvent === null) return { ruleId: rule.id, applies: -1, value: { earliest: null }, steps: [], citations: rule.citations };
  const { years = 0, months = 0, weeks = 0, days = 0 } = rule.params.minInterval;
  const earliest = addDuration(lastEvent, rule.params.minInterval);
  const reached = earliest <= context.today;
  const steps: StepDraft[] = [
    step("select_rule", sentence(rule.templateKey), { ruleId: rule.id, citation: rule.citations[0] ?? null }),
    step("add_interval", sentence("calc.add_duration", { from: lastEvent, years, months, weeks, days, result: earliest }), {
      ruleId: rule.id,
      inputDate: lastEvent,
      outputDate: earliest,
      isResult: true,
    }),
    step("compare", sentence(reached ? "calc.date_reached" : "calc.date_not_reached", { date: earliest, today: context.today }), {
      result: reached ? 1 : 0,
    }),
  ];
  return { ruleId: rule.id, applies: reached ? 1 : 0, value: { earliest }, steps, citations: rule.citations };
}
