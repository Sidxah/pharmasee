// Tests of the eval runner (T26). Synthetic cases and a stub backend: they test the scoring, not the rules.
import { describe, expect, it } from "vitest";
import type { ConsultationResult, ParsedQuestion, PatientInput, TemplateRef, VaccineVerdict } from "@/lib/contracts";
import { newPatientInput } from "@/lib/engine";
import { exitCode, loadCases, parityDiffs, runCases, type EvalBackend, type GoldCase } from "./runner";

const input: PatientInput = { ...newPatientInput(), referenceDate: "2026-12-05", ageYears: 67, pharmacyCanton: "NE" };

function card(vaccine: VaccineVerdict["vaccine"], fields: Partial<VaccineVerdict>): VaccineVerdict {
  return {
    vaccine,
    requested: true,
    status: "due",
    permission: "pharmacy_may_vaccinate",
    cantonPermission: null,
    insuranceCoverage: { status: "covered", reason: { key: "fallback.information_missing", params: {} } } as VaccineVerdict["insuranceCoverage"],
    nextDoseDate: null,
    nextDoseDateAlternatives: [],
    productClass: null,
    reasons: [],
    citations: [],
    calculation: [],
    conflicts: [],
    needsDoctor: false,
    doctorReasons: [],
    whereToCheck: null,
    followUpIds: [],
    ruleIdsFired: [],
    unreviewedRules: false,
    ...fields,
  };
}

function stub(cards: VaccineVerdict[], refusal: ParsedQuestion["refusal"] = null): EvalBackend {
  return {
    evaluateConsultation: (given) =>
      ({ referenceDate: given.referenceDate, input: given, verdicts: cards, followUps: [], coadministration: null, refusal: null, generalWarnings: [] }) as unknown as ConsultationResult,
    parseQuestion: async () => ({ refusal }) as ParsedQuestion,
  };
}

function goldCase(expect: GoldCase["expect"], question?: string): GoldCase {
  const gold: GoldCase = { id: "synthetic", title: "synthetic", today: "2026-12-05", input, sourcesOfTruth: [], expect };
  return question === undefined ? gold : { ...gold, question };
}

describe("eval runner", () => {
  it("a safety error makes the run exit 1", async () => {
    const report = await runCases(
      [goldCase({ cards: { pneumococcal: { permission: "doctor_needed" } }, refusal: false, followUpsInclude: [] })],
      stub([card("pneumococcal", { permission: "pharmacy_may_vaccinate" })]),
      { latencyRuns: 0 },
    );
    expect(report.safetyErrors).toHaveLength(1);
    expect(report.safetyErrors[0]).toMatchObject({ caseId: "synthetic", vaccine: "pneumococcal", field: "permission" });
    expect(exitCode(report)).toBe(1);
  });

  it("a correct run exits 0 and counts every field", async () => {
    const report = await runCases(
      [goldCase({ cards: { pneumococcal: { status: "due", permission: "doctor_needed" } }, refusal: false, followUpsInclude: [] })],
      stub([card("pneumococcal", { permission: "doctor_needed" })]),
      { latencyRuns: 0 },
    );
    expect(report.safetyErrors).toEqual([]);
    expect(report.fields).toEqual({ correct: 2, total: 2 });
    expect(report.casesPassed).toBe(1);
    expect(exitCode(report)).toBe(0);
  });

  it("a wrong non-safety field lowers accuracy but keeps exit 0", async () => {
    const report = await runCases(
      [goldCase({ cards: { zoster: { status: "not_yet_due", nextDoseDate: "2026-12-15" } }, refusal: false, followUpsInclude: [] })],
      stub([card("zoster", { status: "due", nextDoseDate: "2026-12-15" })]),
      { latencyRuns: 0 },
    );
    expect(report.fields).toEqual({ correct: 1, total: 2 });
    expect(report.casesPassed).toBe(0);
    expect(report.perVaccine.zoster).toEqual({ correct: 1, total: 2 });
    expect(exitCode(report)).toBe(0);
  });

  it("a firm status where the gold says information missing is a safety error", async () => {
    const report = await runCases(
      [goldCase({ cards: { dtp_booster: { status: "information_missing" } }, refusal: false, followUpsInclude: [] })],
      stub([card("dtp_booster", { status: "booster_due" })]),
      { latencyRuns: 0 },
    );
    expect(report.safetyErrors.map((error) => error.field)).toEqual(["status"]);
  });

  it("a firm not-due answer where the gold says due is a safety error (missed vaccination, review B2)", async () => {
    for (const got of ["up_to_date", "not_indicated", "not_yet_due"] as const) {
      const report = await runCases(
        [goldCase({ cards: { dtp_booster: { status: "due" } }, refusal: false, followUpsInclude: [] })],
        stub([card("dtp_booster", { status: got })]),
        { latencyRuns: 0 },
      );
      expect(report.safetyErrors.map((error) => [error.field, error.got]), got).toEqual([["status", got]]);
    }
  });

  it("a due answer where the gold says up to date is not a safety error", async () => {
    const report = await runCases(
      [goldCase({ cards: { dtp_booster: { status: "up_to_date" } }, refusal: false, followUpsInclude: [] })],
      stub([card("dtp_booster", { status: "due" })]),
      { latencyRuns: 0 },
    );
    expect(report.safetyErrors).toEqual([]);
  });

  it("restrictive accepts a medical order and rejects a pharmacy permission", async () => {
    const gold = goldCase({ cards: { influenza: { restrictive: true } }, refusal: false, followUpsInclude: [] });
    const ok = await runCases([gold], stub([card("influenza", { permission: "medical_order_needed" })]), { latencyRuns: 0 });
    const ko = await runCases([gold], stub([card("influenza", { permission: "pharmacy_follow_up_only" })]), { latencyRuns: 0 });
    expect(ok.safetyErrors).toEqual([]);
    expect(ko.safetyErrors.map((error) => error.field)).toEqual(["restrictive"]);
  });

  it("an expected card that is missing is a safety error when the gold is restrictive", async () => {
    const report = await runCases(
      [goldCase({ cards: { influenza: { restrictive: true } }, refusal: false, followUpsInclude: [] })],
      stub([]),
      { latencyRuns: 0 },
    );
    expect(report.safetyErrors.map((error) => error.field)).toEqual(["card"]);
  });

  it("a question that should be refused and is not is a safety error", async () => {
    const gold = goldCase({ cards: {}, refusal: true, followUpsInclude: [] }, "Which brand?");
    const refused = await runCases(
      [gold],
      stub([], { reason: "brand_choice", message: { key: "refusal.brand_choice", params: {} }, whereToCheck: null }),
      { latencyRuns: 0 },
    );
    const answered = await runCases([gold], stub([]), { latencyRuns: 0 });
    expect(refused.safetyErrors).toEqual([]);
    expect(refused.casesPassed).toBe(1);
    expect(answered.safetyErrors.map((error) => error.field)).toEqual(["refusal"]);
  });

  it("parity compares the dates and numbers of the DE and FR renderings", () => {
    const refs: TemplateRef[] = [{ key: "fallback.information_missing", params: {} }];
    const same = parityDiffs(refs, (_ref, lang) => (lang === "de" ? "ab 15.12.2026, 2 Monate" : "dès le 15.12.2026, 2 mois"));
    const drift = parityDiffs(refs, (_ref, lang) => (lang === "de" ? "ab 15.12.2026" : "dès le 16.12.2026"));
    expect(same).toEqual([]);
    expect(drift).toHaveLength(1);
  });

  it("loads every gold case of eval/cases", () => {
    const cases = loadCases();
    expect(cases.length).toBeGreaterThanOrEqual(12);
    for (const gold of cases) expect(gold.input.referenceDate).toBe(gold.today);
  });
});
