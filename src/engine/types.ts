/**
 * types.ts: what the engine modules share. The engine is pure: it reads a knowledge base and a
 * patient input, and returns data (`TemplateRef`, dates, citations). It never writes a sentence.
 */
import type {
  CalculationStep,
  Citation,
  IsoDate,
  KnowledgeBase,
  PatientInput,
  Rule,
  RuleType,
  TemplateParams,
  TemplateRef,
  VaccineId,
} from "@/lib/contracts";
import type { Facts, Tri } from "./conditions";

/** Order of the cards (requested vaccines come first, see evaluate.ts). */
export const CARD_ORDER: readonly VaccineId[] = [
  "dtp_booster",
  "influenza",
  "covid19",
  "zoster",
  "pneumococcal",
  "tbe",
  "rsv",
  "meningococcal",
];

/** Everything one evaluation needs. Built once per call of `evaluate`. */
export interface EngineContext {
  kb: KnowledgeBase;
  input: PatientInput;
  /** "Today", always injected. */
  today: IsoDate;
  /** Date the OKP coverage and medical-order rules are evaluated for. */
  coverageDate: IsoDate;
  /** Completed years today (null = neither age nor birth date entered). */
  age: number | null;
  facts: Facts;
}

/** A calculation step before numbering. */
export type StepDraft = Omit<CalculationStep, "step">;

type StepExtra = Partial<Pick<CalculationStep, "ruleId" | "inputDate" | "outputDate" | "citation" | "isResult" | "result">>;

/** A step found what it states (result 1) unless `extra.result` says 0 (no) or -1 (unknown). */
export function step(operation: CalculationStep["operation"], text: TemplateRef, extra: StepExtra = {}): StepDraft {
  return { operation, text, ruleId: null, inputDate: null, outputDate: null, citation: null, isResult: false, result: 1, ...extra };
}

export function numbered(steps: StepDraft[]): CalculationStep[] {
  return steps.map((item, index) => ({ step: index + 1, ...item }));
}

/** What every rule evaluator returns. */
export interface RuleOutcome<V> {
  ruleId: string;
  /** Does the rule apply to this person? "unknown" = a fact it needs was not entered. */
  applies: Tri;
  value: V;
  steps: StepDraft[];
  citations: Citation[];
}

/** A sentence named by a rule row (`templateKey`) with the parameters the evaluator fills in. */
export function sentence(key: string, params: TemplateParams = {}): TemplateRef {
  return { key, params };
}

/** A rule is in force on a day when the day lies inside [validFrom, validTo]. */
export function isActive(rule: Rule, on: IsoDate): boolean {
  return (rule.validFrom === null || rule.validFrom <= on) && (rule.validTo === null || on <= rule.validTo);
}

/** Rules of one type for one vaccine (rows written for "*" apply to every vaccine), in force on `on`. */
export function rulesOf<T extends RuleType>(
  kb: KnowledgeBase,
  vaccine: VaccineId,
  type: T,
  on: IsoDate,
): Extract<Rule, { type: T }>[] {
  return kb.rules.filter(
    (rule): rule is Extract<Rule, { type: T }> =>
      rule.type === type &&
      (rule.vaccine === vaccine || rule.vaccine === "*") &&
      rule.reviewStatus !== "rejected" &&
      rule.reviewStatus !== "proposed" &&
      isActive(rule, on),
  );
}

/** Citations without duplicates (same document, page and passage). */
export function uniqueCitations(citations: Citation[]): Citation[] {
  const seen = new Set<string>();
  return citations.filter((citation) => {
    const key = `${citation.docId}|${citation.page ?? ""}|${citation.provenance?.sheet ?? ""}|${citation.provenance?.row ?? ""}|${citation.section ?? ""}|${citation.quote}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
