/** Test helpers: the knowledge base the engine reads in B3 (official table + narrow rule rows). */
import narrow from "@/engine/__fixtures__/kb.min.json";
import official from "@/knowledge/knowledge.json";
import type { HistoryEntry, KnowledgeBase, PatientInput, Rule, RuleType, VaccineId, VaccineVerdict } from "@/lib/contracts";
import { mergeKnowledge } from "@/lib/engine";

export const officialKb = official as KnowledgeBase;
export const narrowKb = narrow as KnowledgeBase;
export const kb: KnowledgeBase = mergeKnowledge(officialKb, narrowKb);

/** "Today" of the case (00_README). */
export const TODAY = "2026-12-05";

export function input(overrides: Partial<PatientInput> = {}): PatientInput {
  return {
    referenceDate: TODAY,
    ageYears: null,
    birthDate: null,
    pharmacyCanton: null,
    residenceCanton: null,
    situations: {},
    clinical: {},
    pregnancyWeek: null,
    expectedDueDate: null,
    indication: "routine",
    hasVaccinationRecord: "unknown",
    history: [],
    requestedVaccines: [],
    fromBookletId: null,
    ...overrides,
  };
}

let counter = 0;

/** One documented, dated dose. */
export function dose(vaccine: VaccineId, date: string | null, overrides: Partial<HistoryEntry> = {}): HistoryEntry {
  counter += 1;
  return {
    id: `T-${counter}`,
    antigens: vaccine === "dtp_booster" ? ["diphtheria", "tetanus"] : vaccine === "influenza" ? ["influenza"] : [],
    vaccine,
    productClass: null,
    date,
    datePrecision: date === null ? "unknown" : "day",
    dateAlternatives: [],
    doseNumber: null,
    source: "booklet",
    bookletLineId: null,
    confirmedByPharmacist: true,
    documented: true,
    ...overrides,
  };
}

export function ruleById<T extends RuleType>(id: string, type: T): Extract<Rule, { type: T }> {
  const rule = kb.rules.find((item) => item.id === id);
  if (!rule || rule.type !== type) throw new Error(`no ${type} rule "${id}" in the fixture`);
  return rule as Extract<Rule, { type: T }>;
}

export function cardOf(cards: VaccineVerdict[], vaccine: VaccineId): VaccineVerdict {
  const card = cards.find((item) => item.vaccine === vaccine);
  if (!card) throw new Error(`no card for ${vaccine}`);
  return card;
}

/** The fictional French demo patient: born 02.08.1959, last documented dT on 07.09.2004. */
export const SENIOR_BIRTH = "1959-08-02";

/**
 * A rule row built inside a test (T11): values from CASE.md, citation borrowed from a real fixture row.
 * Test-only: such rows never reach knowledge.json, where every quote is validated verbatim.
 */
export function testRule<T extends Rule>(row: Pick<T, "id" | "type" | "vaccine" | "params"> & Partial<Pick<T, "layer" | "templateKey">>): T {
  const citation = kb.rules[0]?.citations[0];
  if (!citation) throw new Error("the fixture has no citation to borrow");
  return {
    layer: "recommendation",
    validFrom: null,
    validTo: null,
    citations: [citation],
    templateKey: "rule.generic",
    reviewStatus: "validated",
    reviewedBy: null,
    reviewedAt: null,
    notes: null,
    ...row,
  } as T;
}

/** The test knowledge base with extra rows (rows of the same id are replaced). */
export function kbWith(rules: Rule[]): KnowledgeBase {
  const ids = new Set(rules.map((rule) => rule.id));
  return { ...kb, rules: [...kb.rules.filter((rule) => !ids.has(rule.id)), ...rules] };
}
