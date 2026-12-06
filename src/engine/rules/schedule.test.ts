/**
 * T11: evaluators for exposure, interval, dose_count, product_transition and pregnancy_window.
 * Rows are built in the test with the values of CASE.md (acceptance tests 3, 4, 5, 10 and the demo
 * COVID-19 card); the real rows arrive with T14-T18. Patients are fictional.
 */
import { describe, expect, it } from "vitest";

import { render, setStrictTemplates } from "@/i18n/answers";

import type {
  AgeRangeRule,
  DoseCountRule,
  ExposureRule,
  IntervalRule,
  PatientInput,
  PregnancyWindowRule,
  ProductTransitionRule,
  Rule,
} from "@/lib/contracts";
import { cardOf, dose, input, kbWith, ruleById, testRule, TODAY } from "../__fixtures__/test-kb";
import { buildContext, evaluate } from "../evaluate";
import { evaluateDoseCount } from "./dose-count";
import { evaluateExposure } from "./exposure";
import { evaluateInterval } from "./interval";
import { evaluatePregnancyWindow } from "./pregnancy-window";
import { evaluateProductTransition } from "./product-transition";

const fromAge = (id: string, vaccine: Rule["vaccine"], minAgeYears: number) =>
  testRule<AgeRangeRule>({ id, type: "age_range", vaccine, params: { minAgeYears, maxAgeYearsExclusive: null, level: "basic", scope: "recommendation" } });

// Zoster: 2 doses, 0 and 2 months (D01 p15), recommended from 65 (CASE test 3).
const zosterAge = fromAge("T.ZOS.AGE", "zoster", 65);
const zosterSeries = testRule<DoseCountRule>({ id: "T.ZOS.SERIES", type: "dose_count", vaccine: "zoster", params: { doses: 2, scheduleMonths: [0, 2], minIntervalDays: null, completeDoNotRestart: true } });

// TBE: 3 doses at 0, 1 and 6-12 months (D01 p22); everyone living or staying in a risk area (CASE tests 5, 10).
const tbeExposure = testRule<ExposureRule>({ id: "T.TBE.EXPOSURE", type: "exposure", vaccine: "tbe", params: { exposure: "lives_or_stays_in_tbe_risk_area", excludedCantons: ["GE", "TI"], minAgeYears: null, lookbackYears: null } });
const tbeSeries = testRule<DoseCountRule>({ id: "T.TBE.SERIES", type: "dose_count", vaccine: "tbe", params: { doses: 3, scheduleMonths: [0, 1, [6, 12]], minIntervalDays: null, completeDoNotRestart: true } });

// COVID-19: from 65, 6 months after the last dose (D01 p30, demo card).
const covidAge = fromAge("T.COV.AGE", "covid19", 65);
const covidInterval = testRule<IntervalRule>({ id: "T.COV.INTERVAL", type: "interval", vaccine: "covid19", params: { sinceEvents: ["last_dose_same_vaccine"], priorProductClasses: [], minInterval: { months: 6 }, exceptionInterval: null } });

// Pneumococcal: from 65, one conjugate dose (D01 p16, CASE test 4).
const pneumoTransition = testRule<ProductTransitionRule>({
  id: "T.PNC.TRANSITION",
  type: "product_transition",
  vaccine: "pneumococcal",
  params: {
    minAgeYears: 65,
    transitions: [
      { prior: "none", minInterval: null, next: ["PCV"] },
      { prior: "PPV23_only", minInterval: { years: 1 }, next: ["PCV"] },
      { prior: "PCV20", minInterval: null, next: [] },
    ],
  },
});

// RSV in pregnancy: a gestational-week window (values for the test only).
const rsvPregnancy = testRule<PregnancyWindowRule>({ id: "T.RSV.PREG", type: "pregnancy_window", vaccine: "rsv", params: { fromWeek: 32, idealUntilWeek: null, toWeek: 36, scope: "every_pregnancy", dueDateMonths: null } });

const RULES: Rule[] = [zosterAge, zosterSeries, tbeExposure, tbeSeries, covidAge, covidInterval, pneumoTransition, rsvPregnancy];
const testKb = kbWith(RULES);
const run = (overrides: Partial<PatientInput>) => evaluate(input(overrides), testKb, TODAY);
const context = (overrides: Partial<PatientInput>) => buildContext(input(overrides), testKb, TODAY);

describe("interval", () => {
  it("COVID-19: last dose 03.11.2025 + 6 months = 03.05.2026, due", () => {
    const outcome = evaluateInterval(covidInterval, context({ ageYears: 67 }), "2025-11-03");
    expect(outcome.value.earliest).toBe("2026-05-03");
    expect(outcome.applies).toBe(1);
    const card = cardOf(run({ ageYears: 67, pharmacyCanton: "NE", hasVaccinationRecord: "yes", history: [dose("covid19", "2025-11-03", { antigens: ["covid19"] })] }).verdicts, "covid19");
    expect(card.status).toBe("due");
    expect(card.calculation.some((item) => item.outputDate === "2026-05-03")).toBe(true);
  });

  it("a dose two months ago is not yet due, with the earliest date", () => {
    const card = cardOf(run({ ageYears: 67, hasVaccinationRecord: "yes", history: [dose("covid19", "2026-10-01", { antigens: ["covid19"] })] }).verdicts, "covid19");
    expect(card.status).toBe("not_yet_due");
    expect(card.nextDoseDate).toBe("2027-04-01");
  });
});

describe("dose_count", () => {
  it("zoster dose 2 due 2 months after 15.10.2026: 15.12.2026, not yet due on 05.12.2026 (CASE test 3)", () => {
    const outcome = evaluateDoseCount(zosterSeries, context({ ageYears: 67 }), ["2026-10-15"]);
    expect(outcome.value.given).toBe(1);
    expect(outcome.value.nextEarliest).toBe("2026-12-15");
    const card = cardOf(run({ ageYears: 67, pharmacyCanton: "NE", hasVaccinationRecord: "yes", history: [dose("zoster", "2026-10-15", { antigens: ["zoster"] })] }).verdicts, "zoster");
    expect(card.status).toBe("not_yet_due");
    expect(card.nextDoseDate).toBe("2026-12-15");
    expect(card.calculation.find((item) => item.isResult)?.outputDate).toBe("2026-12-15");
  });

  it("TBE 2 of 3 doses (02.04.2020, 04.05.2020): dose 3 window passed, catch-up needed (CASE test 5)", () => {
    const tbe = (date: string) => dose("tbe", date, { antigens: ["tbe"] });
    const card = cardOf(run({ ageYears: 45, residenceCanton: "VS", pharmacyCanton: "VS", hasVaccinationRecord: "yes", history: [tbe("2020-04-02"), tbe("2020-05-04")] }).verdicts, "tbe");
    expect(card.status).toBe("catch_up_needed");
  });

  it("a complete series without a booster row is up to date", () => {
    const zos = (date: string) => dose("zoster", date, { antigens: ["zoster"] });
    const card = cardOf(run({ ageYears: 70, hasVaccinationRecord: "yes", history: [zos("2025-01-10"), zos("2025-03-12")] }).verdicts, "zoster");
    expect(card.status).toBe("up_to_date");
  });
});

describe("exposure", () => {
  it("TI resident: asks about stays in a tick area; 'no' gives not indicated (CASE test 10)", () => {
    const open = run({ ageYears: 40, residenceCanton: "TI", pharmacyCanton: "TI", requestedVaccines: ["tbe"] });
    expect(open.followUps.map((item) => item.field)).toContain("lives_or_stays_in_tbe_risk_area");
    expect(evaluateExposure(tbeExposure, context({ residenceCanton: "TI" })).applies).toBe(-1);
    const no = run({ ageYears: 40, residenceCanton: "TI", pharmacyCanton: "TI", requestedVaccines: ["tbe"], situations: { lives_or_stays_in_tbe_risk_area: "no" } });
    expect(cardOf(no.verdicts, "tbe").status).toBe("not_indicated");
  });

  it("a resident of a canton that is not excluded is exposed", () => {
    expect(evaluateExposure(tbeExposure, context({ residenceCanton: "BE" })).applies).toBe(1);
  });
});

describe("product_transition", () => {
  it("PPV23 only does not count as PCV: 67 years -> one conjugate dose recommended (CASE test 4)", () => {
    const ppv = dose("pneumococcal", "2020-03-01", { antigens: ["pneumococcal_polysaccharide"], productClass: "PPV23" });
    const outcome = evaluateProductTransition(pneumoTransition, context({ ageYears: 67 }), [ppv]);
    expect(outcome.value.next).toEqual(["PCV"]);
    const card = cardOf(run({ ageYears: 67, hasVaccinationRecord: "yes", history: [ppv] }).verdicts, "pneumococcal");
    expect(card.status).toBe("due");
  });

  it("nothing recorded at 67 -> due; under the minimum age -> not indicated", () => {
    expect(cardOf(run({ ageYears: 67, hasVaccinationRecord: "yes" }).verdicts, "pneumococcal").status).toBe("due");
    expect(cardOf(run({ ageYears: 50, hasVaccinationRecord: "yes" }).verdicts, "pneumococcal").status).toBe("not_indicated");
  });

  it("a dose whose product type was not read gives information missing, never a guess", () => {
    const unread = dose("pneumococcal", "2020-03-01", { antigens: ["pneumococcal_conjugate"], productClass: null });
    expect(cardOf(run({ ageYears: 67, hasVaccinationRecord: "yes", history: [unread] }).verdicts, "pneumococcal").status).toBe("information_missing");
  });

  it("an ambiguous last date whose readings give different next dates: information missing with the confirm-date reason (PR #37, fix 3)", () => {
    // PPV23 at 67: one year later the conjugate dose is due. Readings 2025-01-15 (due) and 2026-11-20 (not yet due).
    const ambiguous = dose("pneumococcal", null, {
      antigens: ["pneumococcal_polysaccharide"],
      productClass: "PPV23",
      dateAlternatives: ["2025-01-15", "2026-11-20"],
    });
    const card = cardOf(run({ ageYears: 67, hasVaccinationRecord: "yes", history: [ambiguous] }).verdicts, "pneumococcal");
    expect(card.status).toBe("information_missing");
    expect(card.reasons[0]?.key).toBe("reason.confirm_date");
    expect(card.reasons[0]?.params).toEqual({ a: "2025-01-15", b: "2026-11-20" });
  });

  it("an ambiguous date whose readings agree keeps the answer", () => {
    const agreeing = dose("pneumococcal", null, {
      antigens: ["pneumococcal_polysaccharide"],
      productClass: "PPV23",
      dateAlternatives: ["2025-01-15", "2025-02-20"],
    });
    expect(cardOf(run({ ageYears: 67, hasVaccinationRecord: "yes", history: [agreeing] }).verdicts, "pneumococcal").status).toBe("due");
  });
});

describe("pregnancy_window", () => {
  it("outside the window -> not indicated; inside -> due", () => {
    expect(evaluatePregnancyWindow(rsvPregnancy, context({ situations: { pregnant: "yes" }, pregnancyWeek: 20 })).applies).toBe(0);
    // The RSV risk facts are answered "no" (unanswered they are unknown, PR #37 fix 1).
    const riskNo = Object.fromEntries(
      ruleById("RSV.REC.RISK", "risk_group").params.tiers.flatMap((tier) => (tier.anyOf === "all" ? [] : tier.anyOf.map((item) => [item.fact, "no"]))),
    );
    expect(cardOf(run({ ageYears: 30, situations: { pregnant: "yes", ...riskNo }, pregnancyWeek: 20 }).verdicts, "rsv").status).toBe("not_indicated");
    // Inside the window: the single-dose row (dose_count, D05 p6 and D02 p21) gives due when no dose is recorded.
    expect(cardOf(run({ ageYears: 30, situations: { pregnant: "yes", ...riskNo }, pregnancyWeek: 33, hasVaccinationRecord: "yes" }).verdicts, "rsv").status).toBe("due");
  });

  it("pregnancy not entered: undefined (-1) gives information missing, never a silent 'no' (PR #37 fix 1)", () => {
    expect(evaluatePregnancyWindow(rsvPregnancy, context({})).applies).toBe(-1);
    const card = cardOf(run({ ageYears: 30 }).verdicts, "rsv");
    expect(card.status).toBe("information_missing");
    expect(card.reasons.map((item) => item.key)).toContain("reason.pregnancy_not_entered");
  });
});

describe("DE/FR parity of the new sentences", () => {
  it("every reason and calculation step renders in DE and FR with the same dates and numbers", () => {
    setStrictTemplates(true);
    const tbe = (date: string) => dose("tbe", date, { antigens: ["tbe"] });
    const results = [
      run({ ageYears: 67, pharmacyCanton: "NE", hasVaccinationRecord: "yes", history: [dose("covid19", "2025-11-03", { antigens: ["covid19"] }), dose("zoster", "2026-10-15", { antigens: ["zoster"] }), dose("pneumococcal", "2020-03-01", { antigens: ["pneumococcal_polysaccharide"], productClass: "PPV23" })] }),
      run({ ageYears: 45, residenceCanton: "VS", pharmacyCanton: "VS", hasVaccinationRecord: "yes", history: [tbe("2020-04-02"), tbe("2020-05-04")] }),
      run({ ageYears: 30, residenceCanton: "TI", situations: { pregnant: "yes" }, pregnancyWeek: 33 }),
    ];
    const digits = (text: string) => (text.match(/\d+/g) ?? []).sort().join(" ");
    let count = 0;
    for (const result of results) {
      for (const card of result.verdicts) {
        for (const text of [...card.reasons, ...card.calculation.map((item) => item.text)]) {
          const de = render(text, "de");
          const fr = render(text, "fr");
          expect(de.length).toBeGreaterThan(0);
          expect(digits(fr)).toBe(digits(de));
          count += 1;
        }
      }
      for (const question of result.followUps) expect(render(question.question, "fr").length).toBeGreaterThan(0);
    }
    expect(count).toBeGreaterThan(10);
  });
});
