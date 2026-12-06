/**
 * conditions.ts: three-valued tests of rule conditions on the patient's facts.
 * A fact that was not entered gives -1 (undefined): the engine never turns it into 0 ("no") silently. A verdict
 * computed with an unknown fact is listed with a follow-up question when the answer could change it.
 */
import type { ClinicalValues, PatientInput, RuleCondition, SituationFlag, Tri } from "@/lib/contracts";

export type { Tri } from "@/lib/contracts";

/** 1 / 0 for a boolean. */
export function triFrom(value: boolean): Tri {
  return value ? 1 : 0;
}

/** AND: any 0 gives 0; else any -1 gives -1; else 1 (an empty list holds). */
export function triAnd(values: readonly Tri[]): Tri {
  if (values.includes(0)) return 0;
  return values.includes(-1) ? -1 : 1;
}

/** OR: any 1 gives 1; else any -1 gives -1; else 0 (an empty list fails). */
export function triOr(values: readonly Tri[]): Tri {
  if (values.includes(1)) return 1;
  return values.includes(-1) ? -1 : 0;
}

export interface Facts {
  input: PatientInput;
  /** Completed years on the evaluation date (null = not entered). */
  age: number | null;
}

const CLINICAL_KEYS: readonly (keyof ClinicalValues)[] = [
  "nyhaClass",
  "goldStage",
  "gfrMlMin",
  "cd4PerMicroL",
  "bmi",
  "hba1cPercent",
  "prednisoloneMgPerDay",
];

function isClinicalKey(fact: string): fact is keyof ClinicalValues {
  return (CLINICAL_KEYS as readonly string[]).includes(fact);
}

/** The value of one fact, or null when it is unknown. Situation flags give "yes" or "no". */
export function factValue(fact: RuleCondition["fact"], facts: Facts): string | number | null {
  const { input, age } = facts;
  switch (fact) {
    case "ageYears":
      return age;
    case "pharmacyCanton":
      return input.pharmacyCanton;
    case "residenceCanton":
      return input.residenceCanton;
    case "indication":
      return input.indication;
    case "hasVaccinationRecord":
      return input.hasVaccinationRecord === "unknown" ? null : input.hasVaccinationRecord;
    default:
      break;
  }
  if (isClinicalKey(fact)) return input.clinical[fact] ?? null;
  const answer = input.situations[fact as SituationFlag] ?? "unknown";
  return answer === "unknown" ? null : answer;
}

/** Rule rows may write a yes/no fact as "yes"/"no" or as true/false. */
function normalise(value: string | number | boolean): string | number {
  if (value === true) return "yes";
  if (value === false) return "no";
  return value;
}

export function testCondition(condition: RuleCondition, facts: Facts): Tri {
  const actual = factValue(condition.fact, facts);
  if (actual === null) return -1;
  const expected = condition.value;
  switch (condition.op) {
    case "==":
      return triFrom(!Array.isArray(expected) && actual === normalise(expected));
    case "!=":
      return triFrom(Array.isArray(expected) || actual !== normalise(expected));
    case ">=":
      return typeof actual === "number" && typeof expected === "number" ? triFrom(actual >= expected) : -1;
    case "<":
      return typeof actual === "number" && typeof expected === "number" ? triFrom(actual < expected) : -1;
    case "in":
      return triFrom(Array.isArray(expected) && expected.includes(String(actual)));
    case "not_in":
      return triFrom(!(Array.isArray(expected) && expected.includes(String(actual))));
  }
}

export interface ConditionSummary {
  result: Tri;
  matched: RuleCondition[];
  unknown: RuleCondition[];
}

/** 1 when one condition holds; -1 when none holds but one is unknown; else 0. */
export function anyOf(conditions: RuleCondition[], facts: Facts): ConditionSummary {
  const matched: RuleCondition[] = [];
  const unknown: RuleCondition[] = [];
  for (const condition of conditions) {
    const outcome = testCondition(condition, facts);
    if (outcome === 1) matched.push(condition);
    else if (outcome === -1) unknown.push(condition);
  }
  const result: Tri = matched.length > 0 ? 1 : unknown.length > 0 ? -1 : 0;
  return { result, matched, unknown };
}

/** 1 when every condition holds; 0 when one fails; -1 otherwise. An empty list holds. */
export function allOf(conditions: RuleCondition[], facts: Facts): ConditionSummary {
  const matched: RuleCondition[] = [];
  const unknown: RuleCondition[] = [];
  let failed = false;
  for (const condition of conditions) {
    const outcome = testCondition(condition, facts);
    if (outcome === 1) matched.push(condition);
    else if (outcome === -1) unknown.push(condition);
    else failed = true;
  }
  const result: Tri = failed ? 0 : unknown.length > 0 ? -1 : 1;
  return { result, matched, unknown };
}

/** Age inside [min, maxExclusive). -1 when the age was not entered and a bound exists. */
export function ageInBand(age: number | null, min: number | null, maxExclusive: number | null): Tri {
  if (min === null && maxExclusive === null) return 1;
  if (age === null) return -1;
  return triFrom((min === null || age >= min) && (maxExclusive === null || age < maxExclusive));
}
