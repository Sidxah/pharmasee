/**
 * Narrow acceptance tests of the engine (B3): influenza + dT booster, cantons ZH, NE, VD, VS.
 * Expected answers come from CASE.md ("Acceptance tests") and FABLE_KICKOFF §3. Patients are fictional.
 * Permissions and conflicts are the real knowledge.json; rule rows are the validated narrow fixture.
 */
import { describe, expect, it } from "vitest";

import { hasTemplate, render } from "@/i18n/answers";
import { knowledgeBaseSchema } from "@/knowledge/schema";
import type { ConsultationResult, PatientInput, TemplateRef } from "@/lib/contracts";
import { mockDemoBooklets } from "@/mocks/booklets";
import { cardOf, dose, input, kb, narrowKb, officialKb, ruleById, SENIOR_BIRTH, TODAY } from "./__fixtures__/test-kb";
import { historyFromReview, inputFromBooklet } from "./booklet";
import { sourceLabel } from "./conflicts";
import { evaluate } from "./evaluate";
import { buildRefusal } from "./refusals";

const run = (overrides: Partial<PatientInput>, today = TODAY) => evaluate(input(overrides), kb, today);

/** The French demo booklet as the review screen delivers it (reference transcription, fictional). */
function frenchBooklet(overrides: Partial<PatientInput> = {}): ConsultationResult {
  const review = mockDemoBooklets().find((item) => item.reading.bookletId === "B2");
  if (!review) throw new Error("demo booklet B2 missing");
  const filled = inputFromBooklet(review, input(overrides));
  return evaluate(filled, kb, TODAY);
}

function walk(value: unknown, visit: (node: Record<string, unknown>) => void): void {
  if (Array.isArray(value)) value.forEach((item) => walk(item, visit));
  else if (typeof value === "object" && value !== null) {
    visit(value as Record<string, unknown>);
    Object.values(value).forEach((item) => walk(item, visit));
  }
}

function templateRefs(value: unknown): TemplateRef[] {
  const refs: TemplateRef[] = [];
  walk(value, (node) => {
    if (typeof node["key"] === "string" && typeof node["params"] === "object" && node["params"] !== null && Object.keys(node).length === 2) {
      refs.push(node as unknown as TemplateRef);
    }
  });
  return refs;
}

const pages = (citations: { docId: string; page: number | null }[]) => citations.map((item) => `${item.docId} p${item.page ?? "-"}`);

describe("knowledge the engine reads", () => {
  it("passes the zod schema once the narrow rule rows are merged in", () => {
    const parsed = knowledgeBaseSchema.safeParse(kb);
    expect(parsed.success ? [] : parsed.error.issues).toEqual([]);
    expect(Object.keys(kb.cantonPermissions)).toHaveLength(208);
    expect(kb.conflicts).toHaveLength(officialKb.conflicts.length);
    // Since T13/T14 knowledge.json holds the rows itself; the fixture only fills vaccines it lacks.
    expect(kb.rules.length).toBeGreaterThanOrEqual(officialKb.rules.length);
  });

  it("has a template for every key named by a rule row or a conflict", () => {
    const keys = new Set([...kb.rules.map((rule) => rule.templateKey), ...kb.conflicts.map((conflict) => conflict.whereToCheck.key)]);
    expect([...keys].filter((key) => !hasTemplate(key))).toEqual([]);
    expect(keys.has("check.cantonal_authority")).toBe(true);
    expect(keys.has("check.official_document")).toBe(true);
    for (const conflict of kb.conflicts) {
      for (const lang of ["de", "fr"] as const) expect(render(conflict.whereToCheck, lang)).not.toMatch(/undefined|null/);
    }
  });
});

describe("dT booster", () => {
  it("French demo booklet: booster due since 07.09.2024, shown in five steps (FABLE_KICKOFF §3)", () => {
    const card = cardOf(frenchBooklet().verdicts, "dtp_booster");
    expect(card.status).toBe("booster_due");
    expect(card.nextDoseDate).toBe("2024-09-07");
    expect(card.calculation.map((item) => item.operation)).toEqual(["read_input", "read_input", "select_rule", "add_interval", "compare"]);
    expect(card.calculation.map((item) => item.text.key)).toEqual([
      "calc.last_documented_dose",
      "calc.age_at_dose",
      "calc.interval_by_age_at_dose",
      "calc.add_years",
      "calc.date_reached",
    ]);
    expect(card.calculation[0]?.inputDate).toBe("2004-09-07");
    expect(card.calculation[1]?.text.params).toEqual({ age: 45 });
    expect(card.calculation[1]?.citation?.docId).toBe("D01");
    expect(card.calculation[2]?.citation).toMatchObject({ docId: "D01", page: 7 });
    expect(card.calculation[3]).toMatchObject({ outputDate: "2024-09-07", isResult: true });
    expect(card.permission).toBe("pharmacy_may_vaccinate");
    expect(card.cantonPermission?.provenance.row).toBe(102);
    expect(card.insuranceCoverage.status).toBe("covered");
    expect(card.insuranceCoverage.evaluatedAt).toBe("2027-01-01");
    expect(pages(card.insuranceCoverage.citations)).toContain("D02 p4");
    expect(card.unreviewedRules).toBe(true);
    // The copied entry of 1977 counts (D29) but is older than 2004: it changes nothing, no childhood note.
    expect(card.reasons.map((item) => item.key)).not.toContain("reason.childhood_entries_ignored");
  });

  it("takes 'today' as a parameter", () => {
    const patient = { birthDate: SENIOR_BIRTH, pharmacyCanton: "NE" as const, history: [dose("dtp_booster", "2004-09-07")] };
    expect(cardOf(run(patient, "2024-09-06").verdicts, "dtp_booster").status).toBe("up_to_date");
    expect(cardOf(run(patient, "2024-09-07").verdicts, "dtp_booster").status).toBe("booster_due");
  });

  it("CASE test 5: dose at 25 on 14.09.2006, 20 years later = 14.09.2026, booster due; VS allows (Rules 190)", () => {
    const card = cardOf(run({ birthDate: "1981-03-10", pharmacyCanton: "VS", history: [dose("dtp_booster", "2006-09-14")] }).verdicts, "dtp_booster");
    expect(card.status).toBe("booster_due");
    expect(card.nextDoseDate).toBe("2026-09-14");
    expect(card.permission).toBe("pharmacy_may_vaccinate");
    expect(card.cantonPermission?.provenance.row).toBe(190);
  });

  it("CASE test 2: dose at 25 on 22.05.2017, next on 22.05.2037, up to date", () => {
    const card = cardOf(run({ birthDate: "1992-03-14", pharmacyCanton: "ZH", history: [dose("dtp_booster", "2017-05-22")] }).verdicts, "dtp_booster");
    expect(card.status).toBe("up_to_date");
    expect(card.nextDoseDate).toBe("2037-05-22");
    expect(card.insuranceCoverage.status).toBe("unknown");
    expect(card.needsDoctor).toBe(false);
  });

  it("CASE test 6: a dose at 11 has no interval in the encoded rule -> information missing, no guess", () => {
    const card = cardOf(run({ birthDate: "2007-09-30", pharmacyCanton: "VD", history: [dose("dtp_booster", "2019-06-04")] }).verdicts, "dtp_booster");
    expect(card.status).toBe("information_missing");
    expect(card.nextDoseDate).toBeNull();
    expect(card.reasons[0]).toEqual({ key: "reason.no_interval_for_age_at_dose", params: { age: 11 } });
    expect(card.whereToCheck).not.toBeNull();
  });

  it("uses the shorter interval with immunodeficiency", () => {
    const card = cardOf(run({ birthDate: SENIOR_BIRTH, pharmacyCanton: "ZH", situations: { immunodeficiency: "yes" }, history: [dose("dtp_booster", "2014-09-07")] }).verdicts, "dtp_booster");
    expect(card.nextDoseDate).toBe("2024-09-07");
    expect(card.calculation.find((item) => item.operation === "select_rule")?.text.key).toBe("calc.interval_modifier");
  });

  it("keeps the answer when both readings of an unclear date agree, and asks otherwise", () => {
    const unclear = (alternatives: string[]) =>
      cardOf(
        run({ birthDate: SENIOR_BIRTH, pharmacyCanton: "NE", history: [dose("dtp_booster", null, { dateAlternatives: alternatives, datePrecision: "unknown" })] }).verdicts,
        "dtp_booster",
      );
    const agreed = unclear(["2004-01-07", "2004-09-07"]);
    expect(agreed.status).toBe("booster_due");
    expect(agreed.nextDoseDate).toBeNull();
    expect(agreed.nextDoseDateAlternatives).toEqual(["2024-01-07", "2024-09-07"]);
    expect(agreed.reasons[0]?.key).toBe("reason.booster_due_both_readings");
    expect(agreed.calculation.filter((item) => item.operation === "branch_on_alternative")).toHaveLength(2);

    const split = unclear(["2006-01-19", "2006-12-19"]);
    expect(split.status).toBe("information_missing");
    expect(split.reasons[0]?.key).toBe("reason.confirm_date");
    expect(split.whereToCheck?.key).toBe("check.confirm_booklet_date");
  });

  it("needs the birth date when the age in years leaves two possible intervals", () => {
    // 67 years old today, dose in the year of the 65th birthday: before or after it?
    const card = cardOf(run({ ageYears: 67, pharmacyCanton: "NE", history: [dose("dtp_booster", "2024-06-01")] }).verdicts, "dtp_booster");
    expect(card.status).toBe("information_missing");
    expect(card.reasons[0]?.key).toBe("reason.birth_date_needed");
    // Far from a band limit, the age in years is enough.
    const clear = cardOf(run({ ageYears: 67, pharmacyCanton: "NE", history: [dose("dtp_booster", "2004-09-07")] }).verdicts, "dtp_booster");
    expect(clear.status).toBe("booster_due");
    expect(clear.calculation[1]?.text.key).toBe("calc.age_at_dose_range");
  });

  it("CASE test 9: no booklet at all -> unknown status, doctor, with D01 Tabelle 4 and D03 p3", () => {
    const card = cardOf(run({ ageYears: 40, pharmacyCanton: "ZH", hasVaccinationRecord: "no", requestedVaccines: ["dtp_booster"] }).verdicts, "dtp_booster");
    expect(card.status).toBe("information_missing");
    expect(card.permission).toBe("doctor_needed");
    expect(card.needsDoctor).toBe(true);
    expect(card.doctorReasons.map((item) => item.reason.key)).toEqual(["doctor.dtp_unknown_status_refer", "doctor.unknown_status_medical_order"]);
    expect(pages(card.citations)).toEqual(expect.arrayContaining(["D01 p21", "D03 p3"]));
    // The referral sentence appears once: in the doctor block, not also as a status reason.
    const doctorKeys = card.doctorReasons.map((item) => item.reason.key);
    expect(card.reasons.map((item) => item.key).filter((key) => doctorKeys.includes(key))).toEqual([]);
  });

  it("without an answer about the booklet, says what is missing and where to look, without sending to a doctor", () => {
    const card = cardOf(run({ ageYears: 40, pharmacyCanton: "ZH" }).verdicts, "dtp_booster");
    expect(card.status).toBe("information_missing");
    expect(card.permission).toBe("pharmacy_may_vaccinate");
    expect(card.needsDoctor).toBe(false);
    expect(card.whereToCheck?.key).toBe("check.booklet_or_enter_dose");
  });

  it("tetanus after an injury: medical order, with the document conflict shown", () => {
    const card = cardOf(
      run({ birthDate: SENIOR_BIRTH, pharmacyCanton: "NE", situations: { injury_wound: "yes" }, history: [dose("dtp_booster", "2004-09-07")] }).verdicts,
      "dtp_booster",
    );
    expect(card.permission).toBe("medical_order_needed");
    expect(card.insuranceCoverage.status).toBe("covered_with_medical_order");
    const conflict = card.conflicts.find((item) => item.conflict.id === "C-tetanus-after-injury-medical-order");
    expect(conflict?.impactsThisPatient).toBe(true);
    expect(conflict?.conflict.values.map((item) => item.sourceId)).toEqual(expect.arrayContaining(["D02", "D03"]));
  });
});

describe("canton permission", () => {
  const patient = { birthDate: SENIOR_BIRTH, history: [dose("dtp_booster", "2004-09-07")], requestedVaccines: ["dtp_booster" as const] };

  it("ZH -> VD changes the dT card and cites row 182 of the cantonal table", () => {
    const zurich = cardOf(run({ ...patient, pharmacyCanton: "ZH" }).verdicts, "dtp_booster");
    const vaud = cardOf(run({ ...patient, pharmacyCanton: "VD" }).verdicts, "dtp_booster");
    expect(zurich.permission).toBe("pharmacy_may_vaccinate");
    expect(zurich.cantonPermission?.provenance.row).toBe(206);
    expect(vaud.status).toBe(zurich.status);
    expect(vaud.permission).toBe("doctor_needed");
    expect(vaud.needsDoctor).toBe(true);
    expect(vaud.cantonPermission?.label).toBe("Follow-up doses only");
    const cell = vaud.citations.find((item) => item.docId === "T01" && item.section === "Pharmacist may vaccinate");
    expect(cell?.provenance).toMatchObject({ sheet: "Rules", row: 182 });
    expect(cell?.quote).toBe("Follow-up doses only");
    expect(vaud.doctorReasons[0]?.reason.key).toBe("doctor.follow_up_only_unresolved");
    const followUpOnly = vaud.conflicts[0];
    expect(followUpOnly?.conflict.id).toBe("C-VD-dtp_booster-follow-up");
    expect(followUpOnly?.impactsThisPatient).toBe(true);
    expect(vaud.whereToCheck).toEqual({ key: "check.cantonal_authority", params: { canton: "VD" } });
    expect(render(vaud.whereToCheck ?? { key: "", params: {} }, "fr")).toContain("canton de Vaud (VD)");
    expect(render(vaud.whereToCheck ?? { key: "", params: {} }, "de")).toContain("Kanton Waadt (VD)");
  });

  it("gives every conflict value a readable source label instead of a raw id", () => {
    const vaud = cardOf(run({ ...patient, pharmacyCanton: "VD" }).verdicts, "dtp_booster");
    for (const conflict of vaud.conflicts) {
      expect(conflict.valueLabels).toHaveLength(conflict.conflict.values.length);
      for (const label of conflict.valueLabels ?? []) {
        for (const lang of ["de", "fr"] as const) {
          const text = render(label, lang);
          expect(text).not.toMatch(/CANTON_|^D0\d$|^T01$/);
          expect(text.length).toBeGreaterThan(3);
        }
      }
    }
    expect(render(sourceLabel("CANTON_NE", kb), "de")).toBe("Kanton Neuenburg (NE)");
    expect(render(sourceLabel("CANTON_NE", kb), "fr")).toBe("Canton de Neuchâtel (NE)");
    expect(render(sourceLabel("D04", kb), "fr")).toBe("pharmaSuisse : Erlaubte Impfungen in der Apotheke nach Kantonen");
  });

  it("cites the pharmaSuisse side of a conflict from the pharmaSuisse document, not from the table cell", () => {
    const card = cardOf(run({ ...patient, pharmacyCanton: "NE", requestedVaccines: ["pneumococcal"] }).verdicts, "pneumococcal");
    const shown = card.conflicts.find((item) => item.conflict.id === "C-NE-pneumococcal-status");
    if (!shown) throw new Error("conflict missing on the card");
    const side = shown.conflict.values.find((item) => item.sourceId === "D04");
    expect(side?.value).toBe("Allowed");
    expect(side?.citation).toMatchObject({ docId: "D04", page: 1, quote: "erlaubt" });
    expect(side?.citation?.url).toContain("pharmasuisse.org");
    // The card shows the conflict exactly as stored: the knowledge base itself cites D04.
    expect(shown.conflict).toEqual(kb.conflicts.find((item) => item.id === "C-NE-pneumococcal-status"));
  });

  it("says so when the canton is missing", () => {
    const card = cardOf(run({ ...patient }).verdicts, "dtp_booster");
    expect(card.permission).toBe("unknown");
    expect(card.cantonPermission).toBeNull();
  });
});

describe("influenza", () => {
  it("French demo booklet: due (65 or older, last dose in the previous season), NE allows (Rules 98)", () => {
    const card = cardOf(frenchBooklet().verdicts, "influenza");
    expect(card.status).toBe("due");
    expect(card.reasons[0]).toEqual({ key: "reason.flu_yearly_no_dose_this_season", params: { lastDose: "2025-11-03" } });
    expect(card.reasons.map((item) => item.key)).toContain("reason.flu_recommended_from_age");
    expect(card.permission).toBe("pharmacy_may_vaccinate");
    expect(card.cantonPermission?.provenance.row).toBe(98);
    expect(card.insuranceCoverage.status).toBe("covered");
    expect(pages(card.citations)).toEqual(expect.arrayContaining(["D01 p15", "D01 p25", "D02 p6"]));
    // The COVID-19 entry written in the influenza section does not count as an influenza dose.
    expect(card.calculation.some((item) => item.inputDate === "2025-11-03")).toBe(true);
  });

  it("is up to date with a dose in the current season, and unsure about a dose just before it", () => {
    const base = { ageYears: 70, pharmacyCanton: "ZH" as const };
    const inSeason = cardOf(run({ ...base, history: [dose("influenza", "2026-11-10")] }).verdicts, "influenza");
    expect(inSeason.status).toBe("up_to_date");
    expect(inSeason.nextDoseDate).toBe("2027-10-15");
    expect(inSeason.insuranceCoverage.reason.key).toBe("coverage.no_dose_due");
    const early = cardOf(run({ ...base, history: [dose("influenza", "2026-09-30")] }).verdicts, "influenza");
    expect(early.status).toBe("information_missing");
    expect(early.whereToCheck?.key).toBe("check.confirm_season_with_patient");
    const none = cardOf(run(base).verdicts, "influenza");
    expect(none.status).toBe("due");
    expect(none.reasons[0]?.key).toBe("reason.due_no_dose_this_season");
  });

  it("CASE test 1: healthy 55-year-old in ZH -> not a routine recommendation, not covered, pharmacy allowed", () => {
    // Unanswered risk facts are unknown, not "no" (PR #37 fix 1): the pharmacist answers them first.
    const healthy = Object.fromEntries(
      ruleById("FLU.REC.RISK_COMPLICATIONS", "risk_group").params.tiers.flatMap((tier) =>
        tier.anyOf === "all" ? [] : tier.anyOf.map((item) => [item.fact, "no"]),
      ),
    );
    const unanswered = run({ ageYears: 55, pharmacyCanton: "ZH", requestedVaccines: ["influenza", "dtp_booster"] });
    expect(cardOf(unanswered.verdicts, "influenza").status).toBe("information_missing");
    expect(unanswered.followUps.map((item) => item.field)).toContain("pregnant");

    const result = run({ ageYears: 55, pharmacyCanton: "ZH", requestedVaccines: ["influenza", "dtp_booster"], situations: healthy });
    const card = cardOf(result.verdicts, "influenza");
    expect(card.status).toBe("not_indicated");
    expect(card.reasons[0]?.key).toBe("reason.flu_optional_private");
    expect(pages(card.citations)).toContain("D01 p25");
    expect(card.insuranceCoverage.status).toBe("not_covered");
    expect(card.permission).toBe("pharmacy_may_vaccinate");
    expect(card.cantonPermission?.provenance.row).toBe(202);
    expect(card.needsDoctor).toBe(false);
    expect(result.coadministration?.allowed).toBe(true);
    expect(pages(result.coadministration?.citations ?? [])).toContain("D01 p43");
  });

  it("is recommended and covered with a chronic condition, whatever the age", () => {
    const card = cardOf(run({ ageYears: 55, pharmacyCanton: "ZH", situations: { chronic_lung_disease: "yes" } }).verdicts, "influenza");
    expect(card.status).toBe("due");
    expect(card.insuranceCoverage.status).toBe("covered");
    expect(card.permission).toBe("pharmacy_may_vaccinate");
    expect(card.citations.some((item) => item.quote.includes("Lungenerkrankung"))).toBe(true);
  });

  it("CASE test 8: pregnant, 30, ZH -> recommended, medical order (D03 p4), canton excludes pregnancy unless prescribed", () => {
    const card = cardOf(run({ ageYears: 30, pharmacyCanton: "ZH", situations: { pregnant: "yes" } }).verdicts, "influenza");
    expect(card.status).toBe("due");
    expect(card.permission).toBe("medical_order_needed");
    expect(card.needsDoctor).toBe(true);
    expect(card.insuranceCoverage.status).toBe("covered_with_medical_order");
    expect(card.doctorReasons.map((item) => item.reason.key)).toEqual(["doctor.canton_excluded_unless_prescribed", "doctor.pregnancy_medical_order"]);
    expect(pages(card.citations)).toContain("D03 p4");
    expect(card.citations.some((item) => item.docId === "T01" && item.provenance?.sheet === "Cantons" && item.provenance.row === 27)).toBe(true);
    // In NE the general conditions exclude pregnancy without "unless prescribed": doctor.
    expect(cardOf(run({ ageYears: 30, pharmacyCanton: "NE", situations: { pregnant: "yes" } }).verdicts, "influenza").permission).toBe("doctor_needed");
  });

  it("no vaccination record at all -> medical order for the OKP (D03 p3)", () => {
    const card = cardOf(run({ ageYears: 67, pharmacyCanton: "ZH", hasVaccinationRecord: "no" }).verdicts, "influenza");
    expect(card.status).toBe("due");
    expect(card.permission).toBe("medical_order_needed");
    expect(card.doctorReasons.map((item) => item.reason.key)).toEqual(["doctor.unknown_status_medical_order"]);
    expect(card.doctorReasons[0]?.citation).toMatchObject({ docId: "D03", page: 3 });
    // Not covered anyway (healthy 55-year-old): a medical order changes nothing, the pharmacy may vaccinate.
    expect(cardOf(run({ ageYears: 55, pharmacyCanton: "ZH", hasVaccinationRecord: "no" }).verdicts, "influenza").permission).toBe("pharmacy_may_vaccinate");
  });

  it("is not covered for an occupational or travel indication (D02 p2)", () => {
    const card = cardOf(run({ ageYears: 67, pharmacyCanton: "ZH", indication: "occupational" }).verdicts, "influenza");
    expect(card.insuranceCoverage.status).toBe("not_covered");
    expect(card.insuranceCoverage.reason.key).toBe("coverage.occupational_or_travel_not_covered");
    expect(pages(card.insuranceCoverage.citations)).toEqual(["D02 p2"]);
  });

  it("asks for the age instead of guessing", () => {
    const card = cardOf(run({ pharmacyCanton: "ZH" }).verdicts, "influenza");
    expect(card.status).toBe("information_missing");
    expect(card.reasons[0]?.key).toBe("reason.age_missing");
  });
});

describe("follow-up questions", () => {
  it("cites only requested vaccines and drops questions that change no requested card", () => {
    const result = run({ ageYears: 55, pharmacyCanton: "ZH", requestedVaccines: ["influenza"] });
    // Questions that decide whether a dose is due come first (D34); pregnancy is shown last in its batch.
    expect(result.followUps.map((item) => item.field)).toEqual(["immunodeficiency", "chronic_lung_disease", "pregnant"]);
    for (const question of result.followUps) {
      expect(question.affectsVaccines).toEqual(["influenza"]);
      expect(question.whyAsked.params).toEqual({ vaccines: "influenza" });
    }
    expect(cardOf(result.verdicts, "influenza").followUpIds).toEqual(result.followUps.map((item) => item.id));
    expect(cardOf(result.verdicts, "dtp_booster").followUpIds).toEqual([]);
  });

  it("pregnancy, when asked, comes after the other questions of the batch (67 years, NE)", () => {
    const fields = run({ ageYears: 67, pharmacyCanton: "NE", residenceCanton: "NE" }).followUps.map((item) => item.field);
    expect(fields).toContain("pregnant");
    expect(fields.at(-1)).toBe("pregnant");
  });

  it("does not ask about a chronic condition when the card cannot change", () => {
    // 70 years old, dose of this season recorded: a chronic disease changes neither status, place nor coverage.
    const result = run({ ageYears: 70, pharmacyCanton: "VD", hasVaccinationRecord: "yes", requestedVaccines: ["influenza"], history: [dose("influenza", "2026-11-10")] });
    // The card is up to date: no dose to give, so the general conditions of the canton (VD: pregnancy) are not asked either (D34).
    expect(cardOf(result.verdicts, "influenza").status).toBe("up_to_date");
    expect(result.followUps).toEqual([]);
    const zurich = run({ ageYears: 70, pharmacyCanton: "ZH", hasVaccinationRecord: "yes", requestedVaccines: ["influenza"], history: [dose("influenza", "2026-11-10")] });
    expect(zurich.followUps).toEqual([]);
    // Same person without the dose of this season: a dose is due, so the situations ZH excludes are asked
    // (first batch of three; autoimmune disease follows once these are answered).
    const due = run({ ageYears: 70, pharmacyCanton: "ZH", hasVaccinationRecord: "yes", requestedVaccines: ["influenza"] });
    expect(cardOf(due.verdicts, "influenza").status).toBe("due");
    expect(due.followUps.map((item) => item.field)).toEqual(["immunodeficiency", "immunosuppressive_therapy", "pregnant"]);
    const next = run({
      ageYears: 70, pharmacyCanton: "ZH", hasVaccinationRecord: "yes", requestedVaccines: ["influenza"],
      situations: { immunodeficiency: "no", immunosuppressive_therapy: "no", pregnant: "no" },
    });
    expect(next.followUps.map((item) => item.field)).toContain("autoimmune_disease");
  });

  it("asks for age and canton first, at most three other questions at a time, and stops once answered", () => {
    const first = run({});
    expect(first.followUps.slice(0, 2).map((item) => item.field)).toEqual(["ageYears", "pharmacyCanton"]);
    expect(first.followUps.length).toBeLessThanOrEqual(5);
    expect(first.followUps.map((item) => item.priority)).toEqual(first.followUps.map((_, index) => index + 1));
    const answered = run({ ageYears: 55, pharmacyCanton: "ZH", requestedVaccines: ["influenza"], situations: { immunodeficiency: "no", chronic_lung_disease: "no" } });
    expect(answered.followUps.map((item) => item.field)).not.toContain("immunodeficiency");
    expect(answered.followUps.length).toBeLessThanOrEqual(3);
  });

  it("asks all risk-group conditions and gives firm verdicts when answered 'no' (regression for missing conditions)", () => {
    // Regression test for the bug where missing follow-up conditions (BMI, trisomy, immunosuppressive therapy, etc.)
    // prevented firm verdicts. All conditions except age and vaccination record should be asked or have "no" as default.
    const riskConditions: Array<{ situation: string; answerChangesCard?: boolean }> = [
      { situation: "pregnant" },
      { situation: "postpartum_lt_4_weeks" },
      { situation: "immunodeficiency" },
      { situation: "immunosuppressive_therapy" },
      { situation: "cancer_active_treatment" },
      { situation: "transplant_sot" },
      { situation: "transplant_hsct" },
      { situation: "chronic_lung_disease" },
      { situation: "asthma_severe" },
      { situation: "copd" },
      { situation: "chronic_heart_disease" },
      { situation: "diabetes" },
      { situation: "chronic_kidney_disease" },
      { situation: "chronic_liver_disease" },
      { situation: "neuromuscular_disease" },
      { situation: "asplenia" },
      { situation: "autoimmune_disease" },
      { situation: "nursing_home_resident" },
      { situation: "obesity_bmi_ge_35" },
      { situation: "trisomy_21" },
      { situation: "complement_deficiency" },
      { situation: "lives_or_stays_in_tbe_risk_area" },
    ];

    // Create input with all conditions answered "no"
    const allNo: Record<string, "no"> = {};
    for (const { situation } of riskConditions) {
      allNo[situation] = "no";
    }

    // Include flu dose this season (makes flu verdict firm) and dT dose history (makes dT verdict firm)
    const result = run({
      ageYears: 40,
      pharmacyCanton: "NE",
      hasVaccinationRecord: "yes",
      situations: allNo,
      history: [dose("influenza", "2026-11-01"), dose("dtp_booster", "2004-09-07")],
    });

    // All vaccines should have firm verdicts (not "information_missing") when all conditions are answered
    for (const card of result.verdicts) {
      expect(
        ["due", "booster_due", "catch_up_needed", "up_to_date", "not_indicated", "not_yet_due"].includes(card.status),
        `vaccine ${card.vaccine} should not have status "information_missing" when all conditions answered`,
      ).toBe(true);
    }

    // No follow-up questions should ask about the conditions we just answered
    for (const followUp of result.followUps) {
      expect(riskConditions.map((r) => r.situation)).not.toContain(followUp.field);
    }
  });

  it("still shows information_missing for dT when no history is recorded", () => {
    // This ensures we didn't break the case where information_missing is actually needed
    const result = run({ ageYears: 40, pharmacyCanton: "NE", hasVaccinationRecord: "unknown" });
    const dtp = cardOf(result.verdicts, "dtp_booster");
    expect(dtp.status).toBe("information_missing");
  });
});

describe("vaccines without rule rows", () => {
  it("answers 'information missing' with a place to check, never a status", () => {
    // Rows of four vaccines removed, so the test holds whichever vaccines are encoded today.
    const missing = ["covid19", "tbe", "rsv", "meningococcal"] as const;
    const partialKb = { ...kb, rules: kb.rules.filter((rule) => !(missing as readonly string[]).includes(rule.vaccine)) };
    const result = evaluate(input({ ageYears: 67, pharmacyCanton: "NE" }), partialKb, TODAY);
    expect(result.verdicts.map((item) => item.vaccine)).toEqual(["dtp_booster", "influenza", "covid19", "zoster", "pneumococcal", "tbe", "rsv", "meningococcal"]);
    for (const vaccine of missing) {
      const card = cardOf(result.verdicts, vaccine);
      expect(card.status).toBe("information_missing");
      expect(card.reasons[0]?.key).toBe("reason.no_rule_encoded");
      expect(card.whereToCheck).not.toBeNull();
      expect(card.nextDoseDate).toBeNull();
    }
    // The cantonal table still answers "allowed here?": NE pneumococcal is not on the cantonal list.
    expect(cardOf(result.verdicts, "pneumococcal").permission).toBe("doctor_needed");
  });

  it("puts requested vaccines first", () => {
    const result = run({ ageYears: 67, pharmacyCanton: "NE", requestedVaccines: ["influenza", "dtp_booster"] });
    expect(result.verdicts.slice(0, 2).map((item) => item.vaccine)).toEqual(["influenza", "dtp_booster"]);
    expect(result.verdicts.slice(0, 2).every((item) => item.requested)).toBe(true);
  });
});

describe("booklet and refusals", () => {
  it("builds the history from the reviewed booklet: correction wins, unreadable entries are left out", () => {
    const review = mockDemoBooklets().find((item) => item.reading.bookletId === "B2");
    if (!review) throw new Error("demo booklet B2 missing");
    const [first, second, ...rest] = review.entries;
    if (!first || !second) throw new Error("demo booklet too short");
    const edited = {
      ...review,
      entries: [
        { ...first, confirmation: "unreadable" as const },
        { ...second, confirmation: "corrected" as const, correction: { dateIso: "1985-05-14", vaccine: second.vaccine, antigens: second.antigens } },
        ...rest,
      ],
    };
    const history = historyFromReview(edited);
    expect(history).toHaveLength(review.entries.length - 1);
    expect(history[0]).toMatchObject({ id: second.line.id, date: "1985-05-14", confirmedByPharmacist: true, datePrecision: "day" });
    const filled = inputFromBooklet(review, input());
    expect(filled).toMatchObject({ birthDate: review.birthDate, pharmacyCanton: "NE", hasVaccinationRecord: "yes", fromBookletId: "B2" });
  });

  it("the booklet postcode canton is also the residence canton, unless one was entered (T17: TBE risk area)", () => {
    const review = mockDemoBooklets().find((item) => item.reading.bookletId === "B2");
    if (!review) throw new Error("demo booklet B2 missing");
    expect(inputFromBooklet(review, input()).residenceCanton).toBe("NE");
    expect(inputFromBooklet(review, input({ residenceCanton: "TI" })).residenceCanton).toBe("TI");
  });

  it("builds the four refusals with a place to check", () => {
    expect(buildRefusal("brand_choice", kb)).toMatchObject({ message: { key: "refusal.brand_choice" }, whereToCheck: { key: "check.product_information" } });
    expect(buildRefusal("diagnosis", kb).whereToCheck?.key).toBe("check.doctor");
    expect(buildRefusal("out_of_scope_vaccine", kb, { raw: "x", travelRelated: true }).whereToCheck?.key).toBe("check.travel_medicine");
    expect(buildRefusal("out_of_scope_vaccine", kb, { raw: "x" }).message.params).toEqual({ raw: "x" });
    expect(buildRefusal("non_vaccination_topic", kb).whereToCheck).toBeNull();
  });
});

describe("languages, determinism, speed", () => {
  const scenarios = (): ConsultationResult[] => [
    frenchBooklet(),
    frenchBooklet({ pharmacyCanton: "VD" }),
    run({ ageYears: 55, pharmacyCanton: "ZH", requestedVaccines: ["influenza", "dtp_booster"] }),
    run({ ageYears: 30, pharmacyCanton: "ZH", situations: { pregnant: "yes" } }),
    run({ ageYears: 40, pharmacyCanton: "NE", hasVaccinationRecord: "no" }),
    run({ birthDate: SENIOR_BIRTH, pharmacyCanton: "NE", situations: { injury_wound: "yes", immunodeficiency: "yes" }, history: [dose("dtp_booster", null, { dateAlternatives: ["2006-01-19", "2006-12-19"] })] }),
    run({ ageYears: 70, pharmacyCanton: "ZH", history: [dose("influenza", "2026-09-30"), dose("influenza", null)] }),
    run({}),
  ];

  it("renders every sentence in German and French with the same dates and numbers, and no 'ß'", () => {
    let count = 0;
    for (const result of scenarios()) {
      for (const sentence of templateRefs(result)) {
        count += 1;
        expect(hasTemplate(sentence.key), `template key "${sentence.key}"`).toBe(true);
        const de = render(sentence, "de");
        const fr = render(sentence, "fr");
        expect(de).not.toContain("ß");
        expect(de + fr).not.toMatch(/undefined|NaN|\[object/);
        const numbers = (text: string) => (text.replace(/https?:\S+/g, "").match(/\d+/g) ?? []).sort();
        expect(numbers(fr), `numbers of "${sentence.key}": ${de} / ${fr}`).toEqual(numbers(de));
      }
    }
    expect(count).toBeGreaterThan(200);
  });

  it("returns the same result for the same input, and one result for both languages", () => {
    const [a, b] = [frenchBooklet(), frenchBooklet()];
    expect(a).toEqual(b);
    // Language-independent: citations (document, page, quote) are part of the single result.
    expect(JSON.stringify(a)).not.toMatch(/"lang"/);
  });

  it("evaluates the eight vaccines", () => {
    // The time budget is not checked here (wall-clock tests fail under load): `bun run eval` reports the latency.
    expect(frenchBooklet().verdicts).toHaveLength(8);
  });
});

describe("tri-state calculation steps (T04)", () => {
  it("every calculation step has a result of -1, 0 or 1", () => {
    const results = [
      frenchBooklet(),
      run({ ageYears: 55, pharmacyCanton: "ZH", requestedVaccines: ["influenza"] }),
      run({}),
    ];
    let count = 0;
    for (const result of results) {
      for (const card of result.verdicts) {
        for (const item of card.calculation) {
          count += 1;
          expect([-1, 0, 1]).toContain(item.result);
        }
      }
    }
    expect(count).toBeGreaterThan(0);
  });

  it("a date not yet reached is a step whose result is 0", () => {
    const card = cardOf(run({ birthDate: "1992-03-14", pharmacyCanton: "ZH", history: [dose("dtp_booster", "2017-05-22")] }).verdicts, "dtp_booster");
    const compare = card.calculation.find((item) => item.operation === "compare");
    expect(compare?.result).toBe(0);
  });

  it("unknown immunodeficiency leaves the card undecided and asks the question (55, influenza)", () => {
    const result = run({ ageYears: 55, pharmacyCanton: "ZH", requestedVaccines: ["influenza"] });
    expect(result.followUps.map((item) => item.field)).toContain("immunodeficiency");
  });

  it("renders a step result as yes / no / unknown in DE and FR", () => {
    expect([1, 0, -1].map((value) => render({ key: "calc.tri", params: { value } }, "de"))).toEqual(["ja", "nein", "unbekannt"]);
    expect([1, 0, -1].map((value) => render({ key: "calc.tri", params: { value } }, "fr"))).toEqual(["oui", "non", "inconnu"]);
  });
});
