/**
 * recommendation.ts: the "status" layer of a card (due, up to date, booster due, information
 * missing, not indicated). It only reads rule rows of the "recommendation" layer.
 *
 * 1. Indication: age_range and risk_group rows say whether the vaccination is recommended at all.
 *    A vaccine without such rows (e.g. a booster for everyone) is indicated by its schedule alone.
 *    exposure (where the person lives or stays) and pregnancy_window rows are indications too.
 * 2. Schedule: seasonal_window (one dose per season), product_transition (next product class),
 *    dose_count (a series, then booster_every_n_years if a row exists), interval (minimum time since
 *    the last dose) or booster_every_n_years (last dose + N years).
 * 3. Anything the rows do not cover gives "information missing" and a place to check.
 */
import type { Citation, HistoryEntry, IsoDate, Rule, TemplateRef, VaccineId, VerdictStatus } from "@/lib/contracts";
import { ref } from "@/i18n/answers";
import { addDays, addYears, ageOn, isIsoDay } from "./dates";
import { dosesFor, lastDoseReadings } from "./history";
import { evaluateAgeRange } from "./rules/age-range";
import { evaluateBooster, type BoosterValue } from "./rules/booster-every-n-years";
import { evaluateCatchupMatrix } from "./rules/catchup-matrix";
import { isNotEncoded } from "./rules/not-encoded";
import { evaluateRiskGroup } from "./rules/risk-group";
import { evaluateDoseCount } from "./rules/dose-count";
import { evaluateExposure } from "./rules/exposure";
import { evaluateInterval } from "./rules/interval";
import { evaluatePregnancyWindow } from "./rules/pregnancy-window";
import { evaluateProductTransition } from "./rules/product-transition";
import { ageInBand } from "./conditions";
import { classifySeasonDose, evaluateSeasonalWindow, type SeasonDoseClass } from "./rules/seasonal-window";
import { isActive, rulesOf, sentence, step, type EngineContext, type RuleOutcome, type StepDraft } from "./types";
import { evaluateReadings, readings } from "./uncertain";

export interface StatusResult {
  status: VerdictStatus;
  reasons: TemplateRef[];
  steps: StepDraft[];
  citations: Citation[];
  ruleIdsFired: string[];
  nextDoseDate: IsoDate | null;
  nextDoseDateAlternatives: IsoDate[];
  whereToCheck: TemplateRef | null;
  /** True when no recommendation row is encoded for this vaccine (the status is a placeholder). */
  ruleMissing?: boolean;
  /** Set when the rows send the person to a doctor whatever the canton (e.g. unknown status). */
  referToDoctor: { reason: TemplateRef; citation: Citation | null } | null;
}

function result(status: VerdictStatus, reasons: TemplateRef[], extra: Partial<StatusResult> = {}): StatusResult {
  return {
    status,
    reasons,
    steps: [],
    citations: [],
    ruleIdsFired: [],
    nextDoseDate: null,
    nextDoseDateAlternatives: [],
    whereToCheck: null,
    referToDoctor: null,
    ...extra,
  };
}

function notEncoded(): StatusResult {
  return result("information_missing", [ref("reason.no_rule_encoded", {})], {
    whereToCheck: ref("check.official_documents", {}),
    ruleMissing: true,
  });
}

/** Extra reason lines about entries that were read but not counted. */
function ignoredEntryReasons(undocumented: number, withoutDate: number): TemplateRef[] {
  const reasons: TemplateRef[] = [];
  if (undocumented > 0) reasons.push(ref("reason.childhood_entries_ignored", { count: undocumented }));
  if (withoutDate > 0) reasons.push(ref("reason.entries_without_date_ignored", { count: withoutDate }));
  return reasons;
}

// ───────────────────────────── Indication ─────────────────────────────

interface Indication {
  /** "none" = the vaccine has no indication rows: the schedule alone decides. */
  state: "indicated" | "not_indicated" | "information_missing" | "age_missing" | "none";
  reason: TemplateRef | null;
  /** Lines added to a "not indicated" card (e.g. pregnancy not entered). */
  extraReasons?: TemplateRef[];
  steps: StepDraft[];
  citations: Citation[];
  ruleIds: string[];
  /** A matched risk tier says "refer to the doctor" (e.g. RSV 18-64 at very high risk, D05 p6). */
  referToDoctor?: { reason: TemplateRef; citation: Citation | null } | null;
}

function evaluateIndication(vaccine: VaccineId, context: EngineContext): Indication {
  const ageRules = rulesOf(context.kb, vaccine, "age_range", context.today)
    .filter((rule) => rule.layer === "recommendation" && rule.params.scope === "recommendation")
    .map((rule) => evaluateAgeRange(rule, context));
  const riskRules = rulesOf(context.kb, vaccine, "risk_group", context.today)
    .filter((rule) => rule.layer === "recommendation")
    .map((rule) => evaluateRiskGroup(rule, context));
  const exposureRules = rulesOf(context.kb, vaccine, "exposure", context.today)
    .filter((rule) => rule.layer === "recommendation")
    .map((rule) => evaluateExposure(rule, context));
  const pregnancyRules = rulesOf(context.kb, vaccine, "pregnancy_window", context.today)
    .filter((rule) => rule.layer === "recommendation")
    .map((rule) => evaluatePregnancyWindow(rule, context));
  if (ageRules.length === 0 && riskRules.length === 0 && exposureRules.length === 0 && pregnancyRules.length === 0) {
    return { state: "none", reason: null, steps: [], citations: [], ruleIds: [] };
  }

  const positiveAge = ageRules.filter((item) => item.value.level !== "not_recommended");
  const matchedAge = positiveAge.find((item) => item.applies === 1);
  const matchedRisk = riskRules.filter((item) => item.applies === 1);
  const matchedOther = [...exposureRules, ...pregnancyRules].filter((item) => item.applies === 1);
  const matched: RuleOutcome<{ reason: TemplateRef }>[] = [...(matchedAge ? [matchedAge] : []), ...matchedRisk, ...matchedOther];
  const first = matched[0];
  if (first) {
    const referring = matchedRisk.find((item) => item.value.referToDoctor);
    return {
      state: "indicated",
      referToDoctor: referring ? { reason: referring.value.reason, citation: referring.citations[0] ?? null } : null,
      reason: first.value.reason,
      steps: matched.flatMap((item) => item.steps),
      citations: matched.flatMap((item) => item.citations),
      ruleIds: matched.map((item) => item.ruleId),
    };
  }

  const ageUndecided = context.age === null && positiveAge.some((item) => item.value.needsAge);
  if (ageUndecided) return { state: "age_missing", reason: null, steps: [], citations: [], ruleIds: [] };

  // Pregnancy not entered: the card says so instead of a silent "no" (followups.ts asks it last).
  const pregnancyOpen = pregnancyRules.some((item) => item.applies === -1);
  // An unknown fact may still turn the answer into "indicated": "not indicated" needs every indication rule at 0.
  const unknownFact = [...positiveAge, ...riskRules, ...exposureRules, ...pregnancyRules].some((item) => item.applies === -1);
  if (unknownFact) {
    return {
      state: "information_missing",
      reason: ref("reason.indication_facts_missing", {}),
      extraReasons: pregnancyOpen ? [ref("reason.pregnancy_not_entered", {})] : [],
      steps: [],
      citations: [],
      ruleIds: [],
    };
  }

  // No recommendation applies to the entered facts. A "may be considered" row supplies the sentence.
  const optional = ageRules.find((item) => item.value.level === "not_recommended" && item.applies === 1);
  return {
    state: "not_indicated",
    reason: optional ? optional.value.reason : ref("reason.not_indicated_from_inputs", {}),
    extraReasons: pregnancyOpen ? [ref("reason.pregnancy_not_entered", {})] : [],
    steps: [],
    citations: optional ? optional.citations : [],
    ruleIds: optional ? [optional.ruleId] : [],
  };
}

// ───────────────────────────── Seasonal schedule ─────────────────────────────

function seasonalStatus(vaccine: VaccineId, context: EngineContext, indication: Indication): StatusResult {
  const rule = rulesOf(context.kb, vaccine, "seasonal_window", context.today)[0];
  if (!rule) return notEncoded();
  const window = evaluateSeasonalWindow(rule, context);
  const seasonStart = window.value.seasonStart;
  const nextSeasonStart = window.value.nextSeasonStart;
  if (seasonStart === null || nextSeasonStart === null) return notEncoded();

  const doses = dosesFor(vaccine, context.input.history);
  const lastReadings = lastDoseReadings(doses.counted);
  const ruleCitation = rule.citations[0] ?? null;
  const base = {
    citations: [...indication.citations, ...rule.citations],
    ruleIdsFired: [...indication.ruleIds, rule.id],
  };
  const extraReasons = [
    ...(indication.reason ? [indication.reason] : []),
    ...(window.value.openEnded ? [ref("reason.seasonal_window_open_end", { start: seasonStart })] : []),
    ...ignoredEntryReasons(doses.undocumented, doses.withoutDate),
  ];
  const ruleStep = step("select_rule", window.value.ruleSentence, { ruleId: rule.id, citation: ruleCitation });
  const seasonStep = step("lookup", ref("calc.season_start", { start: seasonStart }), {
    ruleId: rule.id,
    outputDate: seasonStart,
  });

  if (lastReadings.length === 0) {
    return result("due", [ref("reason.due_no_dose_this_season", {}), ...extraReasons], {
      ...base,
      steps: [
        ...indication.steps,
        step("read_input", ref("calc.no_documented_dose", {}), { result: 0 }),
        ruleStep,
        seasonStep,
        step("conclude", ref("calc.no_dose_recorded_this_season", {}), { isResult: true }),
      ],
    });
  }

  const outcome = evaluateReadings<SeasonDoseClass>(
    lastReadings,
    (day) => classifySeasonDose(day, seasonStart),
    (a, b) => a === b,
  );
  const first = outcome.outcomes[0];
  const last = outcome.outcomes[outcome.outcomes.length - 1];
  if (!first || !last) return notEncoded();

  if (!outcome.agreed) {
    return result("information_missing", [ref("reason.confirm_date", { a: first.reading, b: last.reading }), ...extraReasons], {
      ...base,
      whereToCheck: ref("check.confirm_booklet_date", {}),
      steps: [
        ...indication.steps,
        step("read_input", ref("calc.ambiguous_date", { a: first.reading, b: last.reading }), { result: -1 }),
        ruleStep,
        seasonStep,
        step("conclude", ref("calc.readings_disagree", { today: context.today }), { isResult: true, result: -1 }),
      ],
    });
  }

  const lastDose = last.reading;
  const readStep = step("read_input", ref("calc.last_documented_dose", { vaccine, date: lastDose }), {
    inputDate: lastDose,
  });
  const steps = [...indication.steps, readStep, ruleStep, seasonStep];
  if (first.value === "in_season") {
    return result("up_to_date", [ref("reason.dose_this_season", { date: lastDose, next: nextSeasonStart }), ...extraReasons], {
      ...base,
      nextDoseDate: nextSeasonStart,
      steps: [
        ...steps,
        step("conclude", ref("calc.dose_in_season", { date: lastDose, start: seasonStart }), { isResult: true }),
      ],
    });
  }
  if (first.value === "before_window_same_year") {
    return result(
      "information_missing",
      [ref("reason.season_dose_before_window", { date: lastDose, start: seasonStart }), ...extraReasons],
      {
        ...base,
        whereToCheck: ref("check.confirm_season_with_patient", {}),
        steps: [
          ...steps,
          step("conclude", ref("calc.dose_before_window", { date: lastDose, start: seasonStart }), { isResult: true }),
        ],
      },
    );
  }
  return result("due", [ref("reason.flu_yearly_no_dose_this_season", { lastDose }), ...extraReasons], {
    ...base,
    steps: [...steps, step("conclude", ref("calc.no_dose_this_season", { lastDose }), { isResult: true })],
  });
}

// ───────────────────────────── Booster schedule ─────────────────────────────

/** Possible ages at a dose: exact with a birth date, else the two bounds given by the age in years. */
function agesAtDose(context: EngineContext, dose: IsoDate): number[] {
  const { birthDate, ageYears } = context.input;
  if (isIsoDay(birthDate)) return [ageOn(birthDate, dose)];
  if (ageYears === null) return [];
  const latestBirth = addYears(context.today, -ageYears);
  const earliestBirth = addDays(addYears(context.today, -(ageYears + 1)), 1);
  return [...new Set([ageOn(latestBirth, dose), ageOn(earliestBirth, dose)])].sort((a, b) => a - b);
}

function ageCitation(context: EngineContext): Citation | null {
  return context.kb.glossary.find((entry) => entry.id === "age.completed_years")?.citation ?? null;
}

function boosterStatus(vaccine: VaccineId, context: EngineContext, indication: Indication): StatusResult {
  const rule = rulesOf(context.kb, vaccine, "booster_every_n_years", context.today)[0];
  if (!rule) return notEncoded();
  const doses = dosesFor(vaccine, context.input.history);
  const lastReadings = lastDoseReadings(doses.counted);
  const extraReasons = ignoredEntryReasons(doses.undocumented, doses.withoutDate);
  const base = { citations: [...indication.citations, ...rule.citations], ruleIdsFired: [...indication.ruleIds, rule.id] };

  if (lastReadings.length === 0) return noDocumentedDose(vaccine, context, extraReasons);

  interface Branch {
    reading: IsoDate;
    ages: number[];
    outcomes: RuleOutcome<BoosterValue>[];
  }
  const branches: Branch[] = lastReadings.map((reading) => {
    const ages = agesAtDose(context, reading);
    const outcomes =
      ages.length === 0
        ? [evaluateBooster(rule, context, reading, null)]
        : ages.map((age) => evaluateBooster(rule, context, reading, age));
    return { reading, ages, outcomes };
  });
  const all = branches.flatMap((branch) => branch.outcomes.map((outcome) => ({ branch, outcome })));
  const firstBranch = branches[0];
  const lastBranch = branches[branches.length - 1];
  const firstOutcome = all[0]?.outcome;
  if (!firstBranch || !lastBranch || !firstOutcome) return notEncoded();

  const missing = all.find((item) => item.outcome.value.missing !== null);
  if (missing) {
    const age = missing.branch.ages[0];
    const reason =
      missing.outcome.value.missing === "age_at_dose" || age === undefined
        ? context.age === null
          ? ref("reason.age_missing", {})
          : ref("reason.birth_date_needed", {})
        : ref("reason.no_interval_for_age_at_dose", { age });
    return result("information_missing", [reason, ...extraReasons], {
      ...base,
      whereToCheck:
        missing.outcome.value.missing === "no_band" ? ref("check.official_documents", {}) : ref("check.answer_follow_ups", {}),
      steps: [
        step("read_input", ref("calc.last_documented_dose", { vaccine, date: missing.branch.reading }), {
          inputDate: missing.branch.reading,
        }),
      ],
    });
  }

  const nextDates = [...new Set(all.map((item) => item.outcome.value.next).filter(isIsoDay))].sort();
  const reachedValues = new Set(all.map((item) => item.outcome.value.reached));
  const firstNext = nextDates[0];
  const lastNext = nextDates[nextDates.length - 1];
  if (!firstNext || !lastNext) return notEncoded();

  // One reading, one interval: the plain five-line calculation.
  if (nextDates.length === 1 && branches.length === 1) {
    const reached = firstOutcome.value.reached === true;
    const ages = firstBranch.ages;
    const minAge = ages[0];
    const maxAge = ages[ages.length - 1];
    const ageStep =
      minAge === undefined || maxAge === undefined
        ? []
        : [
            step(
              "read_input",
              minAge === maxAge
                ? ref("calc.age_at_dose", { age: minAge })
                : ref("calc.age_at_dose_range", { min: minAge, max: maxAge }),
              { citation: ageCitation(context) },
            ),
          ];
    return result(
      reached ? "booster_due" : "up_to_date",
      [
        reached ? ref("reason.booster_due_since", { date: firstNext }) : ref("reason.up_to_date_until", { date: firstNext }),
        ...extraReasons,
      ],
      {
        ...base,
        nextDoseDate: firstNext,
        steps: [
          ...indication.steps,
          step("read_input", ref("calc.last_documented_dose", { vaccine, date: firstBranch.reading }), {
            inputDate: firstBranch.reading,
          }),
          ...ageStep,
          ...firstOutcome.steps,
        ],
      },
    );
  }

  // One reading but two possible ages at the dose (no birth date) that give different intervals.
  if (branches.length === 1) {
    return result("information_missing", [ref("reason.birth_date_needed", {}), ...extraReasons], {
      ...base,
      nextDoseDateAlternatives: nextDates,
      whereToCheck: ref("check.answer_follow_ups", {}),
      steps: [
        step("read_input", ref("calc.last_documented_dose", { vaccine, date: firstBranch.reading }), {
          inputDate: firstBranch.reading,
        }),
      ],
    });
  }

  // Several readings of the date: compute each, keep the answer only if they agree.
  const branchSteps: StepDraft[] = [
    step("read_input", ref("calc.ambiguous_date", { a: firstBranch.reading, b: lastBranch.reading }), { result: -1 }),
    ...all.flatMap(({ branch, outcome }) =>
      outcome.value.years === null || outcome.value.next === null
        ? []
        : [
            step(
              "branch_on_alternative",
              sentence("calc.reading_gives", {
                reading: branch.reading,
                years: outcome.value.years,
                result: outcome.value.next,
              }),
              { ruleId: rule.id, inputDate: branch.reading, outputDate: outcome.value.next, citation: rule.citations[0] ?? null },
            ),
          ],
    ),
  ];
  if (reachedValues.size === 1) {
    const reached = reachedValues.has(true);
    return result(
      reached ? "booster_due" : "up_to_date",
      [
        reached
          ? ref("reason.booster_due_both_readings", { a: firstNext, b: lastNext })
          : ref("reason.up_to_date_both_readings", { a: firstNext, b: lastNext }),
        ...extraReasons,
      ],
      {
        ...base,
        nextDoseDate: nextDates.length === 1 ? firstNext : null,
        nextDoseDateAlternatives: nextDates.length === 1 ? [] : nextDates,
        steps: [
          ...branchSteps,
          step(
            "conclude",
            reached
              ? ref("calc.both_readings_reached", { today: context.today })
              : ref("calc.both_readings_not_reached", { today: context.today }),
            { isResult: true, result: reached ? 1 : 0 },
          ),
        ],
      },
    );
  }
  return result(
    "information_missing",
    [ref("reason.confirm_date", { a: firstBranch.reading, b: lastBranch.reading }), ...extraReasons],
    {
      ...base,
      nextDoseDateAlternatives: nextDates,
      whereToCheck:
        branches.length > 1 ? ref("check.confirm_booklet_date", {}) : ref("check.answer_follow_ups", {}),
      steps: [...branchSteps, step("conclude", ref("calc.readings_disagree", { today: context.today }), { isResult: true, result: -1 })],
    },
  );
}

/** No documented dose: unknown status. With no record at all, the catch-up row refers to a doctor. */
function noDocumentedDose(vaccine: VaccineId, context: EngineContext, extraReasons: TemplateRef[]): StatusResult {
  const { hasVaccinationRecord, fromBookletId } = context.input;
  const statusUnknown = hasVaccinationRecord === "no" || fromBookletId !== null;
  const catchupRule = context.kb.rules.find(
    (rule): rule is Extract<typeof rule, { type: "catchup_matrix" }> =>
      rule.type === "catchup_matrix" && rule.vaccine === vaccine && isActive(rule, context.today),
  );
  const catchup = catchupRule ? evaluateCatchupMatrix(catchupRule, statusUnknown) : null;
  const readStep = step("read_input", ref("calc.no_documented_dose", {}), { result: 0 });
  if (catchup && catchup.applies === 1 && catchup.value.referByDefault) {
    const citation = catchup.citations[0] ?? null;
    // The referral sentence is shown once, in the doctor block (with its passage), not as a status reason too.
    return result("information_missing", [ref("reason.no_documented_dose", {}), ...extraReasons], {
      citations: catchup.citations,
      ruleIdsFired: [catchup.ruleId],
      whereToCheck: ref("check.doctor", {}),
      referToDoctor: { reason: catchup.value.reason, citation },
      steps: [readStep, step("conclude", catchup.value.reason, { ruleId: catchup.ruleId, citation, isResult: true })],
    });
  }
  return result("information_missing", [ref("reason.no_documented_dose", {}), ...extraReasons], {
    whereToCheck: ref("check.booklet_or_enter_dose", {}),
    steps: [readStep],
  });
}

// ───────────────────────────── Series, interval, product class (T11) ─────────────────────────────

/** A record exists (booklet reviewed or "yes" answered): "no dose recorded" then means none was given. */
function recordKnown(context: EngineContext): boolean {
  return context.input.hasVaccinationRecord === "yes" || context.input.fromBookletId !== null;
}

function indicationBase(indication: Indication, ruleIds: string[], citations: Citation[]) {
  return { citations: [...indication.citations, ...citations], ruleIdsFired: [...indication.ruleIds, ...ruleIds] };
}

function withIndication(indication: Indication, reasons: TemplateRef[]): TemplateRef[] {
  return [...reasons, ...(indication.reason ? [indication.reason] : [])];
}

function productTransitionStatus(vaccine: VaccineId, context: EngineContext, indication: Indication): StatusResult {
  const rule = rulesOf(context.kb, vaccine, "product_transition", context.today)[0];
  if (!rule) return notEncoded();
  const band = ageInBand(context.age, rule.params.minAgeYears, null);
  if (band === -1) return result("information_missing", [ref("reason.age_missing", {})], { whereToCheck: ref("check.answer_follow_ups", {}) });
  if (band === 0 && indication.state !== "indicated") {
    return result("not_indicated", [ref("reason.not_indicated_from_inputs", {})], { citations: rule.citations, ruleIdsFired: [rule.id] });
  }
  const doses = dosesFor(vaccine, context.input.history);
  const extraReasons = ignoredEntryReasons(doses.undocumented, doses.withoutDate);
  if (doses.counted.length === 0 && !recordKnown(context)) return noDocumentedDose(vaccine, context, extraReasons);
  const outcome = evaluateProductTransition(rule, context, doses.counted);
  const extra = { ...indicationBase(indication, [rule.id], rule.citations), steps: [...indication.steps, ...outcome.steps] };
  if (outcome.applies === -1) {
    return result("information_missing", [ref("reason.prior_product_unknown", {}), ...extraReasons], {
      ...extra,
      whereToCheck: ref("check.booklet_or_enter_dose", {}),
    });
  }
  // An unclear date is computed with its earliest and with its latest reading; the answer stands only if both agree.
  // The answer is the same when the class is the same and the dose is due (or not yet due) under both readings.
  const earliestOutcome = evaluateProductTransition(rule, context, doses.counted, "earliest");
  const answerOf = (item: typeof outcome) => ({
    applies: item.applies,
    next: item.value.next.join(","),
    notYetDue: item.value.earliest !== null && item.value.earliest > context.today,
  });
  const latestAnswer = answerOf(outcome);
  const earliestAnswer = answerOf(earliestOutcome);
  const disagree =
    earliestAnswer.applies !== latestAnswer.applies ||
    earliestAnswer.next !== latestAnswer.next ||
    earliestAnswer.notYetDue !== latestAnswer.notYetDue;
  if (disagree) {
    const days = doses.counted.flatMap((entry) => readings(entry)).sort();
    return result("information_missing", withIndication(indication, [ref("reason.confirm_date", { a: days[0] ?? "", b: days.at(-1) ?? "" }), ...extraReasons]), {
      ...extra,
      whereToCheck: ref("check.booklet_or_enter_dose", {}),
      steps: [...extra.steps, step("conclude", ref("calc.readings_disagree", { today: context.today }), { isResult: true, result: -1 })],
    });
  }
  if (outcome.applies === 0) return result("up_to_date", withIndication(indication, [ref("reason.no_further_product", {}), ...extraReasons]), extra);
  const earliest = outcome.value.earliest;
  const classes = outcome.value.next.join(",");
  if (earliest !== null && earliest > context.today) {
    return result("not_yet_due", withIndication(indication, [ref("reason.next_product_from", { classes, date: earliest }), ...extraReasons]), {
      ...extra,
      nextDoseDate: earliest,
    });
  }
  return result("due", withIndication(indication, [ref("reason.next_product", { classes }), ...extraReasons]), {
    ...extra,
    nextDoseDate: earliest,
  });
}

function seriesStatus(vaccine: VaccineId, context: EngineContext, indication: Indication): StatusResult {
  const rule = rulesOf(context.kb, vaccine, "dose_count", context.today)[0];
  if (!rule) return notEncoded();
  const doses = dosesFor(vaccine, context.input.history);
  const extraReasons = ignoredEntryReasons(doses.undocumented, doses.withoutDate);
  if (doses.counted.length === 0) {
    if (!recordKnown(context)) return noDocumentedDose(vaccine, context, extraReasons);
    const outcome = evaluateDoseCount(rule, context, []);
    return result("due", withIndication(indication, [ref("reason.series_start", { doses: rule.params.doses }), ...extraReasons]), {
      ...indicationBase(indication, [rule.id], rule.citations),
      steps: [...indication.steps, ...outcome.steps],
    });
  }

  // An unclear date is computed with its earliest and with its latest reading; the answer stands only if both agree.
  const early = doses.counted.map((entry) => readings(entry)[0] as IsoDate);
  const late = doses.counted.map((entry) => readings(entry).at(-1) as IsoDate);
  const branches = [early, late].map((dates) => {
    const outcome = evaluateDoseCount(rule, context, dates);
    return { outcome, status: seriesBranchStatus(outcome.value, outcome.applies, context.today) };
  });
  const [first, second] = branches;
  if (!first || !second) return notEncoded();
  if (first.status !== second.status) {
    return result("information_missing", [ref("reason.confirm_date", { a: early.join(","), b: late.join(",") }), ...extraReasons], {
      ...indicationBase(indication, [rule.id], rule.citations),
      whereToCheck: ref("check.answer_follow_ups", {}),
      steps: [...indication.steps, step("conclude", ref("calc.readings_disagree", { today: context.today }), { isResult: true, result: -1 })],
    });
  }
  const { outcome, status } = first;
  const value = outcome.value;
  const extra = { ...indicationBase(indication, [rule.id], rule.citations), steps: [...indication.steps, ...outcome.steps] };
  if (status === "complete") {
    if (rulesOf(context.kb, vaccine, "booster_every_n_years", context.today).length > 0) return boosterStatus(vaccine, context, indication);
    return result("up_to_date", withIndication(indication, [ref("reason.series_complete", { doses: value.doses }), ...extraReasons]), extra);
  }
  const date = value.nextEarliest ?? context.today;
  const dose = value.nextDose ?? value.given + 1;
  if (status === "not_yet_due") {
    return result("not_yet_due", withIndication(indication, [ref("reason.next_dose_from", { dose, date }), ...extraReasons]), { ...extra, nextDoseDate: date });
  }
  if (status === "catch_up_needed") {
    return result("catch_up_needed", withIndication(indication, [ref("reason.series_window_passed", { dose, end: value.nextLatest ?? date }), ...extraReasons]), {
      ...extra,
      whereToCheck: ref("check.official_documents", {}),
    });
  }
  if (status === "unknown") return notEncoded();
  return result("due", withIndication(indication, [ref("reason.due_since", { date }), ...extraReasons]), { ...extra, nextDoseDate: date });
}

function seriesBranchStatus(
  value: { nextEarliest: IsoDate | null; nextLatest: IsoDate | null },
  applies: -1 | 0 | 1,
  today: IsoDate,
): "complete" | "not_yet_due" | "due" | "catch_up_needed" | "unknown" {
  if (applies === 1) return "complete";
  if (applies === -1 || value.nextEarliest === null) return "unknown";
  if (value.nextEarliest > today) return "not_yet_due";
  if (value.nextLatest !== null && value.nextLatest < today) return "catch_up_needed";
  return "due";
}

function intervalStatus(vaccine: VaccineId, context: EngineContext, indication: Indication): StatusResult {
  const rule = rulesOf(context.kb, vaccine, "interval", context.today)[0];
  if (!rule) return notEncoded();
  const doses = dosesFor(vaccine, context.input.history);
  const extraReasons = ignoredEntryReasons(doses.undocumented, doses.withoutDate);
  const lastReadings = lastDoseReadings(doses.counted);
  if (lastReadings.length === 0) {
    if (!recordKnown(context)) return noDocumentedDose(vaccine, context, extraReasons);
    return result("due", withIndication(indication, [ref("reason.no_documented_dose", {}), ...extraReasons]), {
      ...indicationBase(indication, [rule.id], rule.citations),
      steps: [...indication.steps, step("read_input", ref("calc.no_documented_dose", {}), { result: 0 })],
    });
  }
  const outcomes = lastReadings.map((day) => evaluateInterval(rule, context, day));
  const reached = new Set(outcomes.map((item) => item.applies));
  const first = outcomes[0];
  const firstDay = lastReadings[0];
  const lastDay = lastReadings[lastReadings.length - 1];
  if (!first || !firstDay || !lastDay) return notEncoded();
  if (reached.size > 1) {
    return result("information_missing", [ref("reason.confirm_date", { a: firstDay, b: lastDay }), ...extraReasons], {
      ...indicationBase(indication, [rule.id], rule.citations),
      whereToCheck: ref("check.answer_follow_ups", {}),
      steps: [...indication.steps, step("read_input", ref("calc.ambiguous_date", { a: firstDay, b: lastDay }), { result: -1 })],
    });
  }
  // Same answer under every reading: the latest reading gives the safe (latest) earliest date.
  const chosen = outcomes[outcomes.length - 1] ?? first;
  const earliest = chosen.value.earliest ?? context.today;
  const extra = {
    ...indicationBase(indication, [rule.id], rule.citations),
    steps: [
      ...indication.steps,
      step("read_input", ref("calc.last_documented_dose", { vaccine, date: lastDay }), { inputDate: lastDay }),
      ...chosen.steps,
    ],
    nextDoseDate: earliest,
  };
  if (chosen.applies === 1) return result("due", withIndication(indication, [ref("reason.due_since", { date: earliest }), ...extraReasons]), extra);
  return result("not_yet_due", withIndication(indication, [ref("reason.not_before", { date: earliest }), ...extraReasons]), extra);
}

// ───────────────────────────── Entry point ─────────────────────────────

/** The history entries that count for this vaccine (used by tests and the booklet screen). */
export function countedDoses(vaccine: VaccineId, history: HistoryEntry[]): HistoryEntry[] {
  return dosesFor(vaccine, history).counted;
}

export function evaluateStatus(vaccine: VaccineId, context: EngineContext): StatusResult {
  const rules = context.kb.rules.filter(
    (rule) =>
      rule.layer === "recommendation" &&
      (rule.vaccine === vaccine || rule.vaccine === "*") &&
      rule.reviewStatus !== "rejected" &&
      rule.reviewStatus !== "proposed" &&
      isActive(rule, context.today),
  );
  if (rules.length === 0 || rules.some(isNotEncoded)) return notEncoded();

  const indication = evaluateIndication(vaccine, context);
  if (indication.state === "age_missing") {
    return result("information_missing", [ref("reason.age_missing", {})], {
      whereToCheck: ref("check.answer_follow_ups", {}),
    });
  }
  if (indication.state === "not_indicated") {
    return result("not_indicated", [...(indication.reason ? [indication.reason] : []), ...(indication.extraReasons ?? [])], {
      citations: indication.citations,
      ruleIdsFired: indication.ruleIds,
    });
  }
  if (indication.state === "information_missing") {
    return result("information_missing", [...(indication.reason ? [indication.reason] : []), ...(indication.extraReasons ?? [])], {
      whereToCheck: ref("check.answer_follow_ups", {}),
    });
  }

  const scheduled = scheduleStatus(vaccine, rules, context, indication);
  const refer = indication.referToDoctor;
  if (refer && scheduled.referToDoctor === null && ACTIONABLE.includes(scheduled.status)) {
    return { ...scheduled, referToDoctor: refer };
  }
  return scheduled;
}

/** Statuses where a dose would be given now: a "refer to doctor" tier applies to them. */
const ACTIONABLE: readonly VerdictStatus[] = ["due", "booster_due", "catch_up_needed"];

function scheduleStatus(vaccine: VaccineId, rules: readonly Rule[], context: EngineContext, indication: Indication): StatusResult {
  if (rules.some((rule) => rule.type === "seasonal_window")) return seasonalStatus(vaccine, context, indication);
  if (rules.some((rule) => rule.type === "product_transition")) return productTransitionStatus(vaccine, context, indication);
  if (rules.some((rule) => rule.type === "dose_count")) return seriesStatus(vaccine, context, indication);
  if (rules.some((rule) => rule.type === "interval")) return intervalStatus(vaccine, context, indication);
  if (rules.some((rule) => rule.type === "booster_every_n_years")) return boosterStatus(vaccine, context, indication);
  // Indicated but no schedule row: no answer without a rule. A single dose (e.g. RSV, D05) needs its own dose_count row.
  return notEncoded();
}
