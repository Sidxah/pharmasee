/**
 * seasonal_window: a vaccination repeated every season. The season starts on the last yearly
 * "preferredStart" mark on or before today. A documented dose on or after that day counts for the
 * current season. A dose earlier in the same calendar year is not classified: the source gives a
 * preferred period, not a rule for early doses, so the pharmacist is asked.
 */
import type { IsoDate, SeasonalWindowRule, TemplateRef } from "@/lib/contracts";
import { addYears, lastYearlyMark } from "../dates";
import { sentence, type EngineContext, type RuleOutcome } from "../types";

export interface SeasonalWindowValue {
  seasonStart: IsoDate | null;
  nextSeasonStart: IsoDate | null;
  /** True when the source gives no end date for the preferred period. */
  openEnded: boolean;
  dosesPerSeason: number;
  ruleSentence: TemplateRef;
}

export type SeasonDoseClass = "in_season" | "before_window_same_year" | "earlier_season";

export function evaluateSeasonalWindow(rule: SeasonalWindowRule, context: EngineContext): RuleOutcome<SeasonalWindowValue> {
  const seasonStart = lastYearlyMark(rule.params.preferredStart, context.today);
  const openEnded = !/^\d{2}-\d{2}$/.test(rule.params.preferredEnd) && rule.params.hardEnd === null;
  return {
    ruleId: rule.id,
    applies: seasonStart === null ? -1 : 1,
    value: {
      seasonStart,
      nextSeasonStart: seasonStart === null ? null : addYears(seasonStart, 1),
      openEnded,
      dosesPerSeason: rule.params.dosesPerSeason,
      ruleSentence: sentence(rule.templateKey),
    },
    steps: [],
    citations: rule.citations,
  };
}

/** Where a dose falls relative to the start of the current season. */
export function classifySeasonDose(dose: IsoDate, seasonStart: IsoDate): SeasonDoseClass {
  if (dose >= seasonStart) return "in_season";
  return dose.slice(0, 4) === seasonStart.slice(0, 4) ? "before_window_same_year" : "earlier_season";
}
