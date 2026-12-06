/**
 * booster_every_n_years: next booster = last dose + N years. N comes from the rule row: a situation
 * modifier (e.g. immunodeficiency), else the band of the age at the last dose, else a fixed interval.
 */
import type { BoosterEveryNYearsRule, Citation, IsoDate, SituationFlag, TemplateRef } from "@/lib/contracts";
import { addYears } from "../dates";
import { sentence, step, type EngineContext, type RuleOutcome, type StepDraft } from "../types";

export interface BoosterValue {
  years: number | null;
  next: IsoDate | null;
  reached: boolean | null;
  /** Why no interval was found: the age at the dose is unknown, or the rule has no band for it. */
  missing: "age_at_dose" | "no_band" | null;
  intervalSentence: TemplateRef | null;
}

/** The citation that states the interval: the passage of the modifier when one applies, else the first. */
function intervalCitation(rule: BoosterEveryNYearsRule, modifierIndex: number | null): Citation | null {
  if (modifierIndex !== null) {
    const fromEnd = rule.params.modifiers.length - modifierIndex;
    const candidate = rule.citations[rule.citations.length - fromEnd];
    if (candidate && rule.citations.length > rule.params.modifiers.length) return candidate;
  }
  return rule.citations[0] ?? null;
}

export function evaluateBooster(
  rule: BoosterEveryNYearsRule,
  context: EngineContext,
  lastDose: IsoDate,
  ageAtDose: number | null,
): RuleOutcome<BoosterValue> {
  const { byAgeAtLastDose, modifiers, intervalYears } = rule.params;
  let years: number | null = null;
  let missing: BoosterValue["missing"] = null;
  let intervalSentence: TemplateRef | null = null;
  let modifierIndex: number | null = null;

  const activeModifiers = modifiers
    .map((modifier, index) => ({ modifier, index }))
    .filter(({ modifier }) => context.input.situations[modifier.if as SituationFlag] === "yes")
    .sort((a, b) => a.modifier.years - b.modifier.years);
  const strongest = activeModifiers[0];

  if (strongest) {
    years = strongest.modifier.years;
    modifierIndex = strongest.index;
    intervalSentence = sentence("calc.interval_modifier", { situation: strongest.modifier.if, years });
  } else if (byAgeAtLastDose.length > 0) {
    if (ageAtDose === null) {
      missing = "age_at_dose";
    } else {
      const band = byAgeAtLastDose.find(
        (item) => ageAtDose >= item.fromAge && (item.toAgeExclusive === null || ageAtDose < item.toAgeExclusive),
      );
      if (!band) {
        missing = "no_band";
      } else {
        years = band.years;
        intervalSentence =
          band.toAgeExclusive === null
            ? sentence("calc.interval_from_age_at_dose", { fromAge: band.fromAge, years })
            : sentence("calc.interval_by_age_at_dose", { fromAge: band.fromAge, toAge: band.toAgeExclusive - 1, years });
      }
    }
  } else if (intervalYears !== null) {
    years = intervalYears;
    intervalSentence = sentence("calc.interval_rule_years", { years });
  } else {
    missing = "no_band";
  }

  const citation = intervalCitation(rule, modifierIndex);
  const steps: StepDraft[] = [];
  let next: IsoDate | null = null;
  let reached: boolean | null = null;
  if (years !== null && intervalSentence !== null) {
    next = addYears(lastDose, years);
    reached = next <= context.today;
    steps.push(
      step("select_rule", intervalSentence, { ruleId: rule.id, citation }),
      step("add_interval", sentence("calc.add_years", { from: lastDose, years, result: next }), {
        ruleId: rule.id,
        inputDate: lastDose,
        outputDate: next,
        isResult: true,
      }),
      step(
        "compare",
        sentence(reached ? "calc.date_reached" : "calc.date_not_reached", { date: next, today: context.today }),
        { result: reached ? 1 : 0 },
      ),
    );
  }

  return {
    ruleId: rule.id,
    applies: years === null ? -1 : 1,
    value: { years, next, reached, missing, intervalSentence },
    steps,
    citations: rule.citations,
  };
}
