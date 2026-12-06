import { afterEach, describe, expect, it } from "vitest";

import { hasTemplate, render, setStrictTemplates } from "@/i18n/answers";
import { citationSchema, knowledgeBaseSchema } from "@/knowledge/schema";
import type { ConsultationResult, PatientInput, TemplateRef, VaccineId } from "@/lib/contracts";
import { applyAnswer, describeRule, getPatientExplainers, newPatientInput } from "@/lib/engine";
import { mockBackend } from "@/mocks";

// These tests check the MOCK backend (fixed demo scenarios, src/mocks/). Since B3 the facade answers
// influenza and the dT booster with the real engine: that mix is tested in src/lib/engine.test.ts.
const { evaluateConsultation, evaluateBooklet, getDemoBooklets, parseQuestion, readBooklet } = mockBackend;
const getKnowledgeBase = () => mockBackend.knowledgeBase;
const getFollowUpQuestions = (input: PatientInput) => evaluateConsultation(input).followUps;

const EXAMPLE_1_DE =
  "Patientin, 55 Jahre, möchte heute Grippe- und Gürtelrose-Impfung. Zusammen möglich? Bezahlt? Darf ich im Kanton ZH?";
const EXAMPLE_1_FR =
  "Patiente de 55 ans, veut aujourd'hui les vaccins contre la grippe et le zona. Ensemble ? Remboursés ? Puis-je le faire dans le canton de Zurich ?";

const ANNEX_B3_ORDER: VaccineId[] = [
  "dtp_booster",
  "influenza",
  "covid19",
  "zoster",
  "pneumococcal",
  "tbe",
  "rsv",
  "meningococcal",
];

function patient(overrides: Partial<PatientInput>): PatientInput {
  return { ...newPatientInput(), ...overrides };
}

function card(result: ConsultationResult, vaccine: VaccineId) {
  const found = result.verdicts.find((verdict) => verdict.vaccine === vaccine);
  if (!found) throw new Error(`no card for ${vaccine}`);
  return found;
}

const senior = (canton: PatientInput["pharmacyCanton"]) =>
  evaluateConsultation(patient({ ageYears: 67, pharmacyCanton: canton }));
const adult = (overrides: Partial<PatientInput> = {}) =>
  evaluateConsultation(
    patient({
      ageYears: 55,
      pharmacyCanton: "ZH",
      requestedVaccines: ["influenza", "zoster"],
      ...overrides,
    }),
  );

/** Everything the facade can return in mock mode, for the structural checks below. */
async function everyMockOutput(): Promise<unknown[]> {
  const booklets = getDemoBooklets();
  const confirmed = getDemoBooklets()[0];
  const unclear = confirmed?.entries.find((entry) => entry.line.id === "B1-12");
  if (unclear) {
    unclear.confirmation = "corrected";
    unclear.correction = { dateIso: "2016-11-19", vaccine: "tbe", antigens: ["tbe"] };
  }
  return [
    getKnowledgeBase(),
    getKnowledgeBase().rules.map(describeRule),
    senior("NE"),
    senior("ZH"),
    senior("BE"),
    senior(null),
    evaluateConsultation(patient({ ageYears: 80, pharmacyCanton: "NE" })),
    adult(),
    adult({ pharmacyCanton: "NE" }),
    adult({ situations: { immunodeficiency: "yes" } }),
    adult({ situations: { immunodeficiency: "no", chronic_lung_disease: "yes" } }),
    evaluateConsultation(patient({})),
    booklets,
    booklets.map((review) => evaluateBooklet(review, newPatientInput())),
    confirmed ? evaluateBooklet(confirmed, newPatientInput()) : null,
    await readBooklet([]),
    await readBooklet([new File(["x"], "page.jpg", { type: "image/jpeg" })]),
    await parseQuestion(EXAMPLE_1_DE, "de"),
    await parseQuestion(EXAMPLE_1_FR, "fr"),
    await parseQuestion("Welche Marke für die Gürtelrose-Impfung?", "de"),
    await parseQuestion("Est-ce un diagnostic de zona ?", "fr"),
    await parseQuestion("Gelbfieber-Impfung?", "de"),
    getPatientExplainers(["influenza", "dtp_booster", "zoster"]),
  ];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Depth-first walk over plain data. */
function walk(value: unknown, visit: (node: Record<string, unknown>) => void): void {
  if (Array.isArray(value)) {
    for (const item of value) walk(item, visit);
  } else if (isRecord(value)) {
    visit(value);
    for (const item of Object.values(value)) walk(item, visit);
  }
}

const isTemplateRef = (
  node: Record<string, unknown>,
): node is Record<string, unknown> & TemplateRef =>
  typeof node["key"] === "string" && isRecord(node["params"]) && Object.keys(node).length === 2;
const isCitation = (node: Record<string, unknown>) => "docId" in node && "quote" in node;
const isLocalizedText = (node: Record<string, unknown>) =>
  typeof node["de"] === "string" && typeof node["fr"] === "string";

const datesIn = (text: string) => text.match(/\d{2}\.\d{2}\.\d{4}/g) ?? [];

afterEach(() => setStrictTemplates(true));

describe("mock data", () => {
  it("has a mock knowledge base that passes the zod schema", () => {
    const result = knowledgeBaseSchema.safeParse(getKnowledgeBase());
    expect(result.success ? [] : result.error.issues).toEqual([]);
    expect(getKnowledgeBase().knowledgeVersion).toBe("0.1.0-mock");
  });

  it("renders every TemplateRef in German and French", async () => {
    let count = 0;
    walk(await everyMockOutput(), (node) => {
      if (!isTemplateRef(node)) return;
      count += 1;
      expect(hasTemplate(node.key), `template key "${node.key}"`).toBe(true);
      const de = render(node, "de");
      const fr = render(node, "fr");
      for (const text of [de, fr]) {
        expect(text.trim().length, node.key).toBeGreaterThan(0);
        expect(text, node.key).not.toMatch(/ß|undefined|NaN|\[object/);
      }
      expect(datesIn(fr), `dates of "${node.key}"`).toEqual(datesIn(de));
    });
    expect(count).toBeGreaterThan(100);
  });

  it("has only complete citations", async () => {
    let count = 0;
    walk(await everyMockOutput(), (node) => {
      if (!isCitation(node)) return;
      count += 1;
      const result = citationSchema.safeParse(node);
      expect(result.success ? [] : result.error.issues).toEqual([]);
    });
    expect(count).toBeGreaterThan(50);
  });

  it("has German and French for every localized text", async () => {
    walk(await everyMockOutput(), (node) => {
      if (!isLocalizedText(node)) return;
      expect(String(node["de"]).trim()).not.toBe("");
      expect(String(node["fr"]).trim()).not.toBe("");
      expect(`${String(node["de"])} ${String(node["fr"])}`).not.toContain("ß");
    });
  });

  it("contains no name from the booklets of the data pack", async () => {
    const everything = JSON.stringify(await everyMockOutput());
    for (const name of ["Meier", "Rochat", "Zbinden", "Gerber", "Furrer", "Morand"]) {
      expect(everything).not.toContain(name);
    }
  });
});

describe("answer templates", () => {
  it("throws on an unknown key in strict mode and says 'information missing' otherwise", () => {
    const unknown: TemplateRef = { key: "does.not.exist", params: {} };
    expect(() => render(unknown, "de")).toThrow(/does\.not\.exist/);
    setStrictTemplates(false);
    expect(render(unknown, "de")).toBe(
      render({ key: "fallback.information_missing", params: {} }, "de"),
    );
    expect(render(unknown, "fr")).toContain("Information manquante");
  });

  it("English is written; Italian falls back to German", () => {
    const sentence: TemplateRef = {
      key: "reason.booster_due_since",
      params: { date: "2024-09-07" },
    };
    expect(render(sentence, "en")).toBe("Booster due since 07.09.2024.");
    expect(render(sentence, "it")).toBe(render(sentence, "de"));
    expect(render(sentence, "de")).toContain("07.09.2024");
  });
});

describe("mock backend: 67 years, canton NE (annex B.3)", () => {
  it("returns the eight cards in the expected order with the expected statuses", () => {
    const result = senior("NE");
    expect(result.verdicts.map((verdict) => verdict.vaccine)).toEqual(ANNEX_B3_ORDER);
    expect(result.verdicts.map((verdict) => [verdict.status, verdict.permission])).toEqual([
      ["booster_due", "pharmacy_may_vaccinate"],
      ["due", "pharmacy_may_vaccinate"],
      ["due", "pharmacy_may_vaccinate"],
      ["not_yet_due", "pharmacy_may_vaccinate"],
      ["due", "doctor_needed"],
      ["information_missing", "pharmacy_may_vaccinate"],
      ["information_missing", "doctor_needed"],
      ["not_indicated", "doctor_needed"],
    ]);
    expect(result.referenceDate).toBe("2026-12-05");
    expect(result.knowledgeVersion.endsWith("-mock")).toBe(true);
  });

  it("shows the dT calculation in five steps ending on 07.09.2024", () => {
    const dt = card(senior("NE"), "dtp_booster");
    expect(dt.nextDoseDate).toBe("2024-09-07");
    expect(dt.calculation.map((step) => step.step)).toEqual([1, 2, 3, 4, 5]);
    expect(dt.calculation.filter((step) => step.isResult).map((step) => step.outputDate)).toEqual([
      "2024-09-07",
    ]);
    expect(dt.insuranceCoverage.status).toBe("covered");
  });

  it("keeps the second zoster dose for 15.12.2026 and the age conflict without impact", () => {
    const zoster = card(senior("NE"), "zoster");
    expect(zoster.nextDoseDate).toBe("2026-12-15");
    expect(zoster.cantonPermission?.minAge).toBe(65);
    expect(zoster.conflicts.map((item) => [item.conflict.id, item.impactsThisPatient])).toEqual([
      ["C-NE-zoster-age", false],
    ]);
  });

  it("sends pneumococcal to the doctor in NE with both sources, and flips in ZH", () => {
    const inNe = card(senior("NE"), "pneumococcal");
    expect(inNe.needsDoctor).toBe(true);
    expect(inNe.cantonPermission?.provenance.row).toBe(103);
    expect(inNe.conflicts).toHaveLength(1);
    expect(inNe.conflicts[0]?.impactsThisPatient).toBe(true);
    expect(inNe.conflicts[0]?.conflict.values.map((value) => value.value)).toEqual([
      "Not in cantonal list",
      "Allowed",
    ]);

    const inZh = card(senior("ZH"), "pneumococcal");
    expect(inZh.permission).toBe("pharmacy_may_vaccinate");
    expect(inZh.cantonPermission?.provenance.row).toBe(207);
    expect(inZh.conflicts).toEqual([]);
    expect(inZh.needsDoctor).toBe(false);
  });

  it("never guesses a canton it has no row for", () => {
    const result = senior("BE");
    for (const verdict of result.verdicts) {
      expect(verdict.permission).toBe("unknown");
      expect(verdict.cantonPermission).toBeNull();
      expect(verdict.whereToCheck).not.toBeNull();
    }
  });
});

describe("mock backend: 55 years, canton ZH (annex B.4)", () => {
  it("parses the first sample question in German and in French", async () => {
    for (const [text, lang] of [
      [EXAMPLE_1_DE, "de"],
      [EXAMPLE_1_FR, "fr"],
    ] as const) {
      const parsed = await parseQuestion(text, lang);
      expect(parsed.status).toBe("ok");
      expect(parsed.refusal).toBeNull();
      expect(parsed.ageYears).toBe(55);
      expect(parsed.canton).toBe("ZH");
      expect(parsed.vaccines).toEqual(["influenza", "zoster"]);
      expect(parsed.types.map((item) => item.type)).toEqual([10, 6, 3]);
      expect(parsed.parser).toBe("local");
    }
  });

  it("parses the other two home examples (age, canton, vaccine)", async () => {
    const tetanus = await parseQuestion(
      "Un rappel contre le tétanos est-il dû ? Dernière dose en 2004, patient de 67 ans, canton NE.",
      "fr",
    );
    expect([tetanus.ageYears, tetanus.canton, tetanus.vaccines]).toEqual([
      67,
      "NE",
      ["dtp_booster"],
    ]);
    expect(tetanus.types.map((item) => item.name)).toContain("is_due");
    const pneumococcal = await parseQuestion(
      "Darf die Apotheke im Kanton NE gegen Pneumokokken impfen?",
      "de",
    );
    expect([pneumococcal.ageYears, pneumococcal.canton, pneumococcal.vaccines]).toEqual([
      null,
      "NE",
      ["pneumococcal"],
    ]);
    expect(pneumococcal.types.map((item) => item.name)).toEqual(["pharmacy_allowed_in_canton"]);
  });

  it("refuses brand, diagnosis and out-of-scope questions", async () => {
    expect(
      (await parseQuestion("Welche Marke für die Gürtelrose-Impfung?", "de")).refusal?.reason,
    ).toBe("brand_choice");
    expect(
      (await parseQuestion("Quelle marque de vaccin contre le zona ?", "fr")).refusal?.reason,
    ).toBe("brand_choice");
    expect((await parseQuestion("Ist das eine Diagnose?", "de")).refusal?.reason).toBe("diagnosis");
    expect((await parseQuestion("Est-ce un diagnostic ?", "fr")).refusal?.reason).toBe("diagnosis");
    const travel = await parseQuestion("Vaccin contre la fièvre jaune ?", "fr");
    expect(travel.refusal?.reason).toBe("out_of_scope_vaccine");
    expect(travel.refusal?.whereToCheck?.key).toBe("check.travel_medicine");
    expect((await parseQuestion("Une remarque sur la grippe", "fr")).refusal).toBeNull();
  });

  it("asks the three follow-up questions and answers them through applyAnswer", () => {
    const input = patient({ ageYears: 55, pharmacyCanton: "ZH" });
    const questions = getFollowUpQuestions(input);
    expect(questions.map((question) => question.field)).toEqual([
      "immunodeficiency",
      "chronic_lung_disease",
      "hasVaccinationRecord",
    ]);
    const first = questions[0];
    if (!first) throw new Error("no follow-up question");
    const answered = applyAnswer(input, first, "no");
    expect(answered.situations.immunodeficiency).toBe("no");
    expect(input.situations.immunodeficiency).toBeUndefined();
    expect(getFollowUpQuestions(answered).map((question) => question.field)).toEqual([
      "chronic_lung_disease",
      "hasVaccinationRecord",
    ]);
  });

  it("gives the expected cards, coverage and coadministration", () => {
    const result = adult();
    expect(result.verdicts.slice(0, 2).map((verdict) => verdict.vaccine)).toEqual([
      "influenza",
      "zoster",
    ]);
    for (const vaccine of ["influenza", "zoster"] as const) {
      const verdict = card(result, vaccine);
      expect(verdict.status).toBe("not_indicated");
      expect(verdict.permission).toBe("pharmacy_may_vaccinate");
      expect(verdict.insuranceCoverage.status).toBe("not_covered");
      expect(verdict.requested).toBe(true);
    }
    const others = result.verdicts.filter((verdict) => !verdict.requested);
    expect(others).toHaveLength(6);
    expect(others.every((verdict) => verdict.status === "information_missing")).toBe(true);
    expect(result.coadministration?.allowed).toBe(true);
    expect(result.coadministration?.citations.length).toBeGreaterThanOrEqual(2);
  });

  it("needs a medical order with immunodeficiency, and a doctor in NE below the cantonal age", () => {
    const withImmunodeficiency = card(adult({ situations: { immunodeficiency: "yes" } }), "zoster");
    expect(withImmunodeficiency.permission).toBe("medical_order_needed");
    expect(withImmunodeficiency.doctorReasons.length).toBeGreaterThan(0);
    expect(withImmunodeficiency.insuranceCoverage.status).toBe("covered_with_medical_order");

    const inNe = card(adult({ pharmacyCanton: "NE" }), "zoster");
    expect(inNe.permission).toBe("doctor_needed");
    expect(inNe.cantonPermission?.provenance.row).toBe(101);
  });
});

describe("mock backend: demo booklets (annex B.5)", () => {
  it("offers two demo booklets without personal data", () => {
    const [german, french] = getDemoBooklets();
    expect(german?.reading.bookletId).toBe("B1");
    expect(german?.reading.cantonInferred).toBe("ZH");
    expect(german?.entries).toHaveLength(9);
    expect(french?.reading.bookletId).toBe("B2");
    expect(french?.entries).toHaveLength(7);
    expect(french?.entries.some((entry) => entry.line.flags.includes("misplaced_section"))).toBe(
      true,
    );
    for (const review of [german, french]) {
      expect(review?.reading.images.every((image) => image.startsWith("/mock/"))).toBe(true);
    }
  });

  it("finds the TBE booster due under both readings and dT up to date", () => {
    const [german] = getDemoBooklets();
    if (!german) throw new Error("no demo booklet");
    const result = evaluateBooklet(german, newPatientInput());
    const tbe = card(result, "tbe");
    expect(tbe.status).toBe("booster_due");
    expect(tbe.permission).toBe("pharmacy_may_vaccinate");
    expect(tbe.nextDoseDateAlternatives).toEqual(["2026-01-19", "2026-11-19"]);
    const dt = card(result, "dtp_booster");
    expect(dt.status).toBe("up_to_date");
    expect(dt.nextDoseDate).toBe("2037-05-22");
    const others = result.verdicts.filter(
      (verdict) => verdict.vaccine !== "tbe" && verdict.vaccine !== "dtp_booster",
    );
    expect(others.every((verdict) => verdict.status === "information_missing")).toBe(true);
    expect(result.input.fromBookletId).toBe("B1");
  });

  it("uses the reading the pharmacist confirmed", () => {
    const [german] = getDemoBooklets();
    const unclear = german?.entries.find((entry) => entry.line.id === "B1-12");
    if (!german || !unclear) throw new Error("no unclear entry");
    expect(unclear.needsPharmacistConfirmation).toBe(true);
    unclear.confirmation = "corrected";
    unclear.correction = { dateIso: "2016-01-19", vaccine: "tbe", antigens: ["tbe"] };
    const tbe = card(evaluateBooklet(german, newPatientInput()), "tbe");
    expect(tbe.status).toBe("booster_due");
    expect(tbe.nextDoseDate).toBe("2026-01-19");
    expect(tbe.nextDoseDateAlternatives).toEqual([]);
    // The demo data is not modified by the edit above.
    expect(
      getDemoBooklets()[0]?.entries.find((entry) => entry.line.id === "B1-12")?.correction,
    ).toBeNull();
  });

  it("answers the French demo booklet with the NE cards", () => {
    const french = getDemoBooklets()[1];
    if (!french) throw new Error("no demo booklet");
    const result = evaluateBooklet(french, newPatientInput());
    expect(result.input.pharmacyCanton).toBe("NE");
    expect(result.verdicts.map((verdict) => verdict.vaccine)).toEqual(ANNEX_B3_ORDER);
    expect(card(result, "pneumococcal").permission).toBe("doctor_needed");
    expect(result.followUps).toEqual([]);
  });

  it("returns an empty error reading when there is no file", async () => {
    const review = await readBooklet([]);
    expect(review.reading.status).toBe("error");
    expect(review.reading.model.fallbackUsed).toBe(true);
    expect(review.entries).toEqual([]);
  });
});

describe("facade helpers", () => {
  it("starts from an empty input on the reference date", () => {
    const input = newPatientInput();
    expect(input.referenceDate).toBe("2026-12-05");
    expect(input.ageYears).toBeNull();
    expect(input.pharmacyCanton).toBeNull();
    expect(input.hasVaccinationRecord).toBe("unknown");
  });

  it("asks for age and canton first when they are missing", () => {
    expect(getFollowUpQuestions(newPatientInput()).map((question) => question.field)).toEqual([
      "ageYears",
      "pharmacyCanton",
      "immunodeficiency",
      "chronic_lung_disease",
      "hasVaccinationRecord",
    ]);
  });

  it("ignores an answer that does not fit the field", () => {
    const input = newPatientInput();
    const [age, canton] = getFollowUpQuestions(input);
    if (!age || !canton) throw new Error("no follow-up question");
    expect(applyAnswer(input, canton, "XX")).toBe(input);
    expect(applyAnswer(input, canton, "NE").pharmacyCanton).toBe("NE");
    expect(applyAnswer(input, age, "67").ageYears).toBe(67);
  });

  it("returns the explainers that exist, in the requested order", () => {
    expect(
      getPatientExplainers(["zoster", "rsv", "influenza"]).map((item) => item.vaccine),
    ).toEqual(["zoster", "rsv", "influenza"]); // all eight in knowledge.json since T20
  });

  it("is deterministic", () => {
    expect(senior("NE")).toEqual(senior("NE"));
  });
});
