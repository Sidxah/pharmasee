/**
 * The facade as the UI uses it since B3: the real engine answers influenza and the dT booster,
 * the six other cards are still the mock ones (MOCK badge). Patients are fictional.
 */
import { describe, expect, it, vi } from "vitest";
import { mockDemoBooklets } from "@/mocks/booklets";

import { narrowKb, officialKb, ruleById } from "@/engine/__fixtures__/test-kb";
import { knowledgeBaseSchema } from "@/knowledge/schema";
import type { AgeRangeRule, InsuranceCoverageRule, KnowledgeBase, PatientInput, Rule, VaccineId } from "@/lib/contracts";
import { mockBackend } from "@/mocks";
import {
  isUnreviewedVersion,
  createRealBackend,
  evaluateBooklet,
  evaluateConsultation,
  getFollowUpQuestions,
  getKnowledgeBase,
  getPatientExplainers,
  isKnowledgeLoaded,
  lastEvaluationMs,
  mergeKnowledge,
  newPatientInput,
  createHybridBackend,
  realVaccines,
  render,
} from "./engine";

const REAL_VACCINES = realVaccines(getKnowledgeBase());

/** A rule row for one vaccine, built in the test (citation borrowed from a real fixture row). */
function row<T extends Rule>(fields: Pick<T, "id" | "type" | "vaccine" | "layer" | "params">): T {
  const citation = narrowKb.rules[0]?.citations[0];
  if (!citation) throw new Error("fixture without citation");
  return { validFrom: null, validTo: null, citations: [citation], templateKey: "rule.generic", reviewStatus: "validated", reviewedBy: null, reviewedAt: null, notes: null, ...fields } as T;
}
const zosterFrom65 = row<AgeRangeRule>({ id: "T.ZOS.AGE", type: "age_range", vaccine: "zoster", layer: "recommendation", params: { minAgeYears: 65, maxAgeYearsExclusive: null, level: "basic", scope: "recommendation" } });
const zosterCoverage = row<InsuranceCoverageRule>({ id: "T.ZOS.OKP", type: "insurance_coverage", vaccine: "zoster", layer: "coverage", params: { setting: "pharmacy_without_order", whenAll: [], schedule: null, limitations: [], slCheckRequired: false } });
const withRules = (kb: KnowledgeBase, rules: Rule[]): KnowledgeBase => ({ ...kb, rules: [...kb.rules, ...rules] });

const patient = (overrides: Partial<PatientInput>): PatientInput => ({ ...newPatientInput(), ...overrides });
const card = (input: PatientInput, vaccine: VaccineId) => {
  const found = evaluateConsultation(input).verdicts.find((item) => item.vaccine === vaccine);
  if (!found) throw new Error(`no card for ${vaccine}`);
  return found;
};

describe("facade: knowledge", () => {
  it("is loaded by the test setup and drops the MOCK badge once all eight vaccines have rows (T19)", () => {
    expect(isKnowledgeLoaded()).toBe(true);
    const knowledge = getKnowledgeBase();
    // Since T13 knowledge.json carries the influenza + dT rows itself: the narrow fixture is not merged in.
    expect(officialKb.rules.length).toBeGreaterThan(0);
    expect(REAL_VACCINES).toHaveLength(8);
    expect(knowledge.knowledgeVersion).toBe(officialKb.knowledgeVersion);
    expect(knowledge.knowledgeVersion).not.toMatch(/mock/);
    expect(Object.keys(knowledge.cantonPermissions)).toHaveLength(208);
    expect(knowledge.conflicts).toHaveLength(108);
    expect(knowledge.sources).toHaveLength(35); // 30 + D06, D07 (pack of 05.12) + S01 (Swissmedic, #52) + F02, F03 (official French versions of D02 and D03)
    const parsed = knowledgeBaseSchema.safeParse(knowledge);
    expect(parsed.success ? [] : parsed.error.issues).toEqual([]);
  });

  it("starts from the same reference date before and after loading", () => {
    expect(officialKb.defaultReferenceDate).toBe(mockBackend.knowledgeBase.defaultReferenceDate);
    expect(newPatientInput().referenceDate).toBe(officialKb.defaultReferenceDate);
  });

  it("official zoster rows do not hide the influenza fixture rows (rule source chosen per vaccine)", () => {
    const merged = mergeKnowledge({ ...officialKb, rules: [zosterFrom65] }, narrowKb);
    const vaccines = new Set(merged.rules.map((item) => item.vaccine));
    expect(vaccines.has("zoster")).toBe(true);
    expect(vaccines.has("influenza")).toBe(true);
    expect(vaccines.has("dtp_booster")).toBe(true);
    expect(vaccines.has("*")).toBe(true);
    expect(merged.rules.filter((item) => item.vaccine === "zoster")).toEqual([zosterFrom65]);
  });

  it("an official row for a vaccine replaces every fixture row of that vaccine", () => {
    const officialFlu = narrowKb.rules.find((item) => item.vaccine === "influenza");
    if (!officialFlu) throw new Error("fixture without influenza row");
    const changed = { ...officialFlu, id: "OFFICIAL.FLU" };
    const merged = mergeKnowledge({ ...officialKb, rules: [changed] }, narrowKb);
    expect(merged.rules.filter((item) => item.vaccine === "influenza")).toEqual([changed]);
  });

  it("real vaccines are those with a recommendation row; a vaccine with coverage rows only is not", () => {
    const noZoster = { ...officialKb, rules: officialKb.rules.filter((item) => item.vaccine !== "zoster") };
    expect(realVaccines(noZoster)).not.toContain("zoster");
    expect(realVaccines(noZoster)).toEqual(expect.arrayContaining(["dtp_booster", "influenza"]));
    expect(realVaccines(withRules(noZoster, [zosterCoverage]))).not.toContain("zoster");
    expect(realVaccines(withRules(noZoster, [zosterFrom65]))).toContain("zoster");
  });

  it("serves the Part A drafts of knowledge.json for all eight vaccines, in the requested order (T20)", () => {
    expect(getPatientExplainers(["zoster", "rsv", "influenza"]).map((item) => item.vaccine)).toEqual(["zoster", "rsv", "influenza"]);
    const all = getPatientExplainers([...REAL_VACCINES]);
    expect(all).toHaveLength(8);
    for (const explainer of all) {
      expect(explainer.status).toBe("draft");
      expect(explainer.protectsAgainst.fr).not.toMatch(/Brouillon/);
      expect(explainer.citations.length).toBeGreaterThan(0);
    }
  });
});

describe("facade: hybrid consultation", () => {
  it("answers every card with the engine, in the mock's card order, without a mock badge (all eight real since T19)", () => {
    const input = patient({ ageYears: 67, pharmacyCanton: "NE" });
    const result = evaluateConsultation(input);
    const mock = mockBackend.evaluateConsultation(input);
    expect(result.verdicts.map((item) => item.vaccine)).toEqual(mock.verdicts.map((item) => item.vaccine));
    expect(result.knowledgeVersion).not.toMatch(/mock/);
    for (const verdict of result.verdicts) {
      const fromMock = mock.verdicts.find((item) => item.vaccine === verdict.vaccine);
      if (REAL_VACCINES.includes(verdict.vaccine)) {
        // Engine cards cite real table rows (sheet + row); a 67-year-old without history is never "booster due".
        expect(verdict.citations.some((item) => item.docId === "T01" && item.provenance?.sheet === "Rules")).toBe(true);
      } else {
        expect({ ...verdict, followUpIds: [] }).toEqual({ ...fromMock, followUpIds: [] });
      }
    }
    expect(result.verdicts.find((item) => item.vaccine === "dtp_booster")?.status).toBe("information_missing");
    expect(result.verdicts.find((item) => item.vaccine === "influenza")?.ruleIdsFired).toContain("FLU.REC.AGE65");
    expect(result.verdicts.find((item) => item.vaccine === "pneumococcal")?.permission).toBe("doctor_needed");
    expect(result.generalWarnings).toEqual([
      { key: "warning.okp_pharmacy_rules_from", params: { date: "2027-01-01" } },
      { key: "warning.check_contraindications", params: { title: "Schweizerischer Impfplan 2026", page: 43 } },
    ]);
    expect(result.coverageEvaluationDate).toBe("2027-01-01");
  });

  it("is deterministic; the measured time is kept outside the result", () => {
    const input = patient({ ageYears: 67, pharmacyCanton: "NE" });
    expect(evaluateConsultation(input)).toEqual(evaluateConsultation(input));
    // The measured time is kept outside the result (not asserted here: wall-clock tests fail under load).
    expect(lastEvaluationMs()).not.toBeNull();
  });

  it("first sample question (55 years, ZH, influenza + zoster): three questions, citing requested vaccines only", () => {
    const input = patient({ ageYears: 55, pharmacyCanton: "ZH", requestedVaccines: ["influenza", "zoster"] });
    const questions = getFollowUpQuestions(input);
    // Pregnancy changes the ZH permission (excluded unless prescribed), so it is asked first (PR #37 fix 1).
    expect(questions.map((item) => item.field)).toEqual(["immunodeficiency", "hasVaccinationRecord", "pregnant"]);
    expect(questions.map((item) => item.affectsVaccines)).toEqual([["influenza", "zoster"], ["influenza", "zoster"], ["influenza", "zoster"]]);
    // Unanswered risk facts are unknown, not "no" (PR #37 fix 1): the healthy answers come first.
    const healthy = Object.fromEntries(
      ruleById("FLU.REC.RISK_COMPLICATIONS", "risk_group").params.tiers.flatMap((tier) =>
        tier.anyOf === "all" ? [] : tier.anyOf.map((item) => [item.fact, "no"]),
      ),
    );
    expect(card(input, "influenza").status).toBe("information_missing");
    for (const question of questions) {
      for (const lang of ["de", "fr"] as const) {
        const why = render(question.whyAsked, lang);
        expect(why).not.toMatch(/Pneumo|pneumo|Covid|COVID|RSV|VRS|FSME|Tetanus|tétanos/);
      }
    }
    const influenza = card({ ...input, situations: healthy }, "influenza");
    expect(influenza.status).toBe("not_indicated");
    expect(influenza.insuranceCoverage.status).toBe("not_covered");
    expect(influenza.permission).toBe("pharmacy_may_vaccinate");
    expect(card({ ...input, situations: { immunodeficiency: "yes" } }, "influenza")).toMatchObject({ status: "due", permission: "doctor_needed" });
  });

  it("starts the co-administration sentence with a capital letter in German and French", () => {
    for (const requested of [["zoster", "pneumococcal"], ["influenza", "dtp_booster"], ["influenza", "zoster"]] as VaccineId[][]) {
      const answer = evaluateConsultation(patient({ ageYears: 67, pharmacyCanton: "NE", requestedVaccines: requested })).coadministration;
      if (!answer) throw new Error("no co-administration answer");
      for (const lang of ["de", "fr"] as const) {
        const text = render(answer.reason, lang);
        expect(text.charAt(0), text).toBe(text.charAt(0).toLocaleUpperCase("de-CH"));
        expect(text.charAt(0), text).toMatch(/\p{Lu}/u);
      }
    }
    expect(render({ key: "coadmin.same_day_different_sites", params: { vaccines: "zoster,pneumococcal" } }, "fr")).toMatch(/^Zona et pneumocoques : /);
  });
});

describe("facade: booklet", () => {
  it("French demo booklet: dT booster due since 07.09.2024 in five steps, same dates in German and French", () => {
    const review = mockDemoBooklets().find((item) => item.reading.bookletId === "B2");
    if (!review) throw new Error("demo booklet B2 missing");
    const result = evaluateBooklet(review, newPatientInput());
    const booster = result.verdicts.find((item) => item.vaccine === "dtp_booster");
    expect(booster?.status).toBe("booster_due");
    expect(booster?.calculation).toHaveLength(5);
    expect(booster?.calculation.find((item) => item.isResult)?.outputDate).toBe("2024-09-07");
    const dates = (lang: "de" | "fr") => (booster?.calculation ?? []).flatMap((item) => render(item.text, lang).match(/\d{2}\.\d{2}\.\d{4}/g) ?? []);
    expect(dates("fr")).toEqual(dates("de"));
    expect(dates("de")).toContain("07.09.2024");
    expect(result.verdicts.find((item) => item.vaccine === "influenza")?.status).toBe("due");
    // Mock cards of the same booklet are unchanged (second zoster dose on 15.12.2026, pneumococcal: doctor in NE).
    expect(result.verdicts.find((item) => item.vaccine === "zoster")?.nextDoseDate).toBe("2026-12-15");
    expect(result.verdicts.find((item) => item.vaccine === "pneumococcal")?.permission).toBe("doctor_needed");
  });
});

describe("facade: booklet sections that were not photographed", () => {
  const b2 = () => {
    const review = mockDemoBooklets().find((item) => item.reading.bookletId === "B2");
    if (!review) throw new Error("demo booklet B2 missing");
    return review;
  };

  it("TBE page not photographed and no TBE dose read: information missing, not 'start the series'", () => {
    const review = b2();
    expect(review.reading.sectionsNotPhotographed).toContain("tbe");
    const card = evaluateBooklet(review, newPatientInput()).verdicts.find((item) => item.vaccine === "tbe");
    expect(card?.status).toBe("information_missing");
    expect(card?.nextDoseDate).toBeNull();
    expect(card?.reasons[0]?.key).toBe("reason.tbe_section_not_photographed");
    for (const lang of ["de", "fr"] as const) expect(render(card!.reasons[0]!, lang)).toMatch(/FSME/);
    expect(card?.whereToCheck).not.toBeNull();
  });

  it("a dose read elsewhere in the booklet still counts: the card keeps its computed status", () => {
    const review = b2();
    const withDose = {
      ...review,
      reading: { ...review.reading, sectionsNotPhotographed: [...review.reading.sectionsNotPhotographed, "influenza" as const] },
    };
    const card = evaluateBooklet(withDose, newPatientInput()).verdicts.find((item) => item.vaccine === "influenza");
    expect(card?.status).toBe("due");
  });

  it("the same booklet with the TBE page photographed and empty keeps the computed status", () => {
    const review = b2();
    const photographed = { ...review, reading: { ...review.reading, sectionsNotPhotographed: [], sectionsEmpty: ["tbe" as const] } };
    const card = evaluateBooklet(photographed, newPatientInput()).verdicts.find((item) => item.vaccine === "tbe");
    expect(card?.status).not.toBe("information_missing");
  });
});

describe("realBackend (all eight vaccines on the engine, active from B5)", () => {
  it("answers 'information missing' for vaccines without rule rows instead of a mock card", () => {
    // Rows of four vaccines removed, so the test holds whichever vaccines are encoded today.
    const missing = ["covid19", "tbe", "rsv", "meningococcal"];
    const merged = mergeKnowledge(officialKb, narrowKb);
    const backend = createRealBackend({ ...merged, rules: merged.rules.filter((rule) => !missing.includes(rule.vaccine)) });
    const result = backend.evaluateConsultation(patient({ ageYears: 67, pharmacyCanton: "NE" }));
    expect(result.knowledgeVersion).not.toMatch(/mock/);
    expect(result.verdicts).toHaveLength(8);
    expect(result.verdicts.filter((item) => item.status === "information_missing").map((item) => item.vaccine)).toEqual(
      expect.arrayContaining(missing),
    );
  });
});

describe("per-vaccine real/mock split (T12)", () => {
  it("no mock card for a vaccine that has recommendation rows", () => {
    const input = patient({ ageYears: 67, pharmacyCanton: "ZH", hasVaccinationRecord: "yes" });
    const backend = createHybridBackend(withRules(mergeKnowledge(officialKb, narrowKb), [zosterFrom65]));
    const zoster = backend.evaluateConsultation(input).verdicts.find((item) => item.vaccine === "zoster");
    const mockZoster = mockBackend.evaluateConsultation(input).verdicts.find((item) => item.vaccine === "zoster");
    expect(zoster).toBeDefined();
    expect({ ...zoster, followUpIds: [] }).not.toEqual({ ...mockZoster, followUpIds: [] });
    // The engine card cites the real cantonal row (the mock cards do not carry table provenance).
    expect(zoster?.citations.some((item) => item.docId === "T01" && item.provenance?.sheet === "Rules")).toBe(true);
  });

  it("a vaccine with coverage rows only stays information_missing, never pharmacy_may_vaccinate", () => {
    const noZoster = { ...getKnowledgeBase(), rules: getKnowledgeBase().rules.filter((item) => item.vaccine !== "zoster") };
    const backend = createRealBackend(withRules(noZoster, [zosterCoverage]));
    const result = backend.evaluateConsultation(patient({ ageYears: 67, pharmacyCanton: "ZH" }));
    const zoster = result.verdicts.find((item) => item.vaccine === "zoster");
    expect(zoster?.status).toBe("information_missing");
    expect(zoster?.permission).not.toBe("pharmacy_may_vaccinate");
  });

  it("drops the MOCK suffix once all eight vaccines have recommendation rows", () => {
    const all = (["influenza", "covid19", "tbe", "zoster", "dtp_booster", "pneumococcal", "meningococcal", "rsv"] as const).map((vaccine) =>
      row<AgeRangeRule>({ id: `T.${vaccine}.AGE`, type: "age_range", vaccine, layer: "recommendation", params: { minAgeYears: 65, maxAgeYearsExclusive: null, level: "basic", scope: "recommendation" } }),
    );
    const backend = createHybridBackend(withRules(mergeKnowledge(officialKb, narrowKb), all));
    expect(backend.knowledgeBase.knowledgeVersion).not.toMatch(/mock/);
  });

  it("evaluation before the knowledge chunk loads does not throw to the page", async () => {
    vi.resetModules();
    const fresh = await import("./engine");
    expect(fresh.isKnowledgeLoaded()).toBe(false);
    const input = { ...fresh.newPatientInput(), ageYears: 67, pharmacyCanton: "NE" as const };
    expect(() => fresh.evaluateConsultation(input)).toThrow(fresh.KnowledgeLoadingError);
    const result = await fresh.evaluateConsultationWhenReady(input);
    expect(result.verdicts).toHaveLength(8);
    expect(fresh.isKnowledgeLoaded()).toBe(true);
  });
});

describe("isUnreviewedVersion (T32)", () => {
  it("is true for a version applied in auto mode, also when the facade adds a suffix after it", () => {
    expect(isUnreviewedVersion("2026-12-05.2+auto")).toBe(true);
    expect(isUnreviewedVersion("2026-12-05.2+auto+partial-mock")).toBe(true);
  });
  it("is false for a version a human approved", () => {
    expect(isUnreviewedVersion("2026-12-05.2")).toBe(false);
    expect(isUnreviewedVersion("2026-12-05.1+partial-mock")).toBe(false);
    expect(isUnreviewedVersion("0.1.0-mock")).toBe(false);
  });
});
