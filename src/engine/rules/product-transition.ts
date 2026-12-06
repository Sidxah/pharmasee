/**
 * product_transition: which product class comes next given the classes already given, e.g.
 * pneumococcal from 65 (D01 p16, D02 p10-11). The prior key is "none" without a dose, else the class
 * of the last dose, written "<class>_only" when every dose has that class. Classes come from the row.
 * applies: 1 = a next class is listed, 0 = nothing more, -1 = the class of a dose was not read
 * or no transition row matches (never a guess).
 */
import type { HistoryEntry, IsoDate, ProductTransitionRule } from "@/lib/contracts";
import { addDuration } from "../dates";
import { readings } from "../uncertain";
import { sentence, step, type EngineContext, type RuleOutcome, type StepDraft } from "../types";

export interface ProductTransitionValue {
  prior: string | null;
  next: string[];
  /** First day the next class may be given (null = no interval in the row or no prior dose). */
  earliest: IsoDate | null;
}

const NONE = "none";

function priorKeys(doses: HistoryEntry[]): string[] | null {
  if (doses.length === 0) return [NONE];
  const sorted = [...doses].sort((a, b) => (readings(a).at(-1) ?? "").localeCompare(readings(b).at(-1) ?? ""));
  const classes = sorted.map((entry) => entry.productClass);
  if (classes.some((item) => item === null)) return null;
  const last = classes[classes.length - 1] as string;
  const keys = [last];
  if (classes.every((item) => item === last)) keys.unshift(`${last}_only`);
  return keys;
}

/**
 * `reading` picks the day of an unclear date that counts for the interval: the latest (default) or
 * the earliest possible day. The caller compares both and asks the pharmacist when they disagree.
 */
export function evaluateProductTransition(
  rule: ProductTransitionRule,
  context: EngineContext,
  doses: HistoryEntry[],
  reading: "earliest" | "latest" = "latest",
): RuleOutcome<ProductTransitionValue> {
  const keys = priorKeys(doses);
  const unknown = (prior: string | null): RuleOutcome<ProductTransitionValue> => ({
    ruleId: rule.id,
    applies: -1,
    value: { prior, next: [], earliest: null },
    steps: [step("read_input", sentence("calc.prior_product_unknown"), { result: -1 })],
    citations: rule.citations,
  });
  if (keys === null) return unknown(null);
  const transition = keys.map((key) => rule.params.transitions.find((item) => item.prior === key)).find((item) => item !== undefined);
  if (!transition) return unknown(keys[0] ?? null);

  const days = doses.flatMap((entry) => readings(entry)).sort();
  const lastDay = (reading === "latest" ? days.at(-1) : days[0]) ?? null;
  const earliest = transition.minInterval !== null && lastDay !== null ? addDuration(lastDay, transition.minInterval) : null;
  const steps: StepDraft[] = [
    step("read_input", sentence("calc.prior_product", { product: transition.prior })),
    step("select_rule", sentence("calc.next_product", { classes: transition.next.join(",") }), {
      ruleId: rule.id,
      citation: rule.citations[0] ?? null,
      result: transition.next.length > 0 ? 1 : 0,
    }),
  ];
  if (earliest !== null && lastDay !== null && transition.next.length > 0) {
    const { years = 0, months = 0, weeks = 0, days = 0 } = transition.minInterval ?? {};
    steps.push(
      step("add_interval", sentence("calc.add_duration", { from: lastDay, years, months, weeks, days, result: earliest }), {
        ruleId: rule.id,
        inputDate: lastDay,
        outputDate: earliest,
        isResult: true,
      }),
    );
  }
  return {
    ruleId: rule.id,
    applies: transition.next.length > 0 ? 1 : 0,
    value: { prior: transition.prior, next: transition.next, earliest },
    steps,
    citations: rule.citations,
  };
}
