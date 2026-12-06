/**
 * evaluate.ts: one card per vaccine, from four independent layers.
 *   status (recommendation rows) · permission (cantonal row + canton conditions) ·
 *   medical order (OKP triggers) · coverage (OKP indications, evaluated for `coverageDate`).
 * Pure: same input, same knowledge base, same "today" -> same result. No clock, no network.
 * Every sentence is a `TemplateRef`; every number comes from a rule row or from the input.
 */
import type {
  CoadministrationAnswer,
  ConsultationResult,
  IsoDate,
  KnowledgeBase,
  PatientInput,
  TemplateRef,
  VaccineId,
  VaccineVerdict,
  VerdictStatus,
} from "@/lib/contracts";
import { ref } from "@/i18n/answers";
import { applyConflicts } from "./conflicts";
import { evaluateCoverage } from "./coverage";
import { ageOn, isIsoDay } from "./dates";
import { buildFollowUps, linkFollowUps } from "./followups";
import { evaluatePermission, mostRestrictive } from "./permission";
import { evaluateStatus } from "./recommendation";
import { evaluateCoadministration } from "./rules/coadministration";
import { CARD_ORDER, isActive, numbered, uniqueCitations, type EngineContext } from "./types";

const ACTIONABLE: readonly VerdictStatus[] = ["due", "booster_due", "catch_up_needed", "not_yet_due"];

/**
 * The day the OKP layers are evaluated for: the earliest future start of a coverage or
 * medical-order row, else today. (The pharmacy rules of the OKP start after the reference date.)
 */
export function coverageEvaluationDate(kb: KnowledgeBase, today: IsoDate): IsoDate {
  const future = kb.rules
    .filter((rule) => rule.layer === "coverage" || rule.layer === "medical_order")
    .map((rule) => rule.validFrom)
    .filter((date): date is IsoDate => date !== null && date > today)
    .sort();
  return future[0] ?? today;
}

export function buildContext(input: PatientInput, kb: KnowledgeBase, today: IsoDate): EngineContext {
  const age = isIsoDay(input.birthDate) ? ageOn(input.birthDate, today) : input.ageYears;
  return { kb, input, today, coverageDate: coverageEvaluationDate(kb, today), age, facts: { input, age } };
}

function evaluateCard(vaccine: VaccineId, context: EngineContext): VaccineVerdict {
  const { kb, input } = context;
  const status = evaluateStatus(vaccine, context);
  const coverageResult = evaluateCoverage(vaccine, status.status, context);
  const evaluated = evaluatePermission(vaccine, coverageResult.indicationMatched, status.referToDoctor, context);
  // No recommendation row for this vaccine: "allowed here" cannot stand without "due" (Review Focus 4).
  // The most restrictive of the cantonal answer and "unknown" is kept (a "doctor needed" row still shows).
  const permission = status.ruleMissing ? { ...evaluated, permission: mostRestrictive(evaluated.permission, "unknown") } : evaluated;

  let coverage = coverageResult.coverage;
  if (coverage.status === "covered" && permission.medicalOrderCitations.length > 0) {
    coverage = {
      ...coverage,
      status: "covered_with_medical_order",
      reason: ref("coverage.covered_with_medical_order", {}),
      citations: uniqueCitations([...coverage.citations, ...permission.medicalOrderCitations]),
    };
  }

  const conflicts = applyConflicts(
    { status: status.status, permission, firedCitations: permission.medicalOrderCitations, vaccine },
    kb,
    context.age,
  );
  const ruleIdsFired = [...new Set([...status.ruleIdsFired, ...coverageResult.ruleIds, ...permission.ruleIdsFired])];
  const restricted = permission.permission === "doctor_needed" || permission.permission === "medical_order_needed";
  const actionable = ACTIONABLE.includes(status.status);
  const impacting = conflicts.find((item) => item.impactsThisPatient);
  const whereToCheck: TemplateRef | null =
    status.whereToCheck ?? permission.whereToCheck ?? (impacting ? impacting.conflict.whereToCheck : null);

  return {
    vaccine,
    requested: input.requestedVaccines.includes(vaccine),
    status: status.status,
    permission: permission.permission,
    cantonPermission: permission.row,
    insuranceCoverage: coverage,
    nextDoseDate: status.nextDoseDate,
    nextDoseDateAlternatives: status.nextDoseDateAlternatives,
    productClass: null,
    reasons: status.reasons,
    citations: uniqueCitations([
      ...status.citations,
      ...(coverageResult.indicationMatched ? coverage.citations : []),
      ...permission.citations,
    ]),
    calculation: numbered(status.steps),
    conflicts,
    needsDoctor: status.referToDoctor !== null || (restricted && actionable),
    doctorReasons: permission.doctorReasons,
    whereToCheck,
    followUpIds: [],
    ruleIdsFired,
    unreviewedRules: ruleIdsFired.some((id) => kb.rules.find((rule) => rule.id === id)?.reviewStatus !== "approved"),
  };
}

/** The cards of the given vaccines, in the given order, without follow-up links. */
export function evaluateCards(
  input: PatientInput,
  kb: KnowledgeBase,
  today: IsoDate,
  vaccines: readonly VaccineId[] = CARD_ORDER,
): VaccineVerdict[] {
  const context = buildContext(input, kb, today);
  return vaccines.map((vaccine) => evaluateCard(vaccine, context));
}

/** Requested vaccines first (in the order asked), then the others in the fixed card order. */
export function orderCards(cards: VaccineVerdict[], requested: readonly VaccineId[]): VaccineVerdict[] {
  return [
    ...requested.flatMap((vaccine) => cards.filter((card) => card.vaccine === vaccine)),
    ...cards.filter((card) => !requested.includes(card.vaccine)),
  ];
}

/** "Allowed together?" for the requested vaccines (null when fewer than two were asked for). */
export function evaluateCoadministrationAnswer(
  requested: VaccineId[],
  kb: KnowledgeBase,
  today: IsoDate,
): CoadministrationAnswer | null {
  if (requested.length < 2) return null;
  for (const rule of kb.rules) {
    if (rule.type !== "coadministration" || !isActive(rule, today)) continue;
    const outcome = evaluateCoadministration(rule, requested);
    if (outcome.applies !== 1) continue;
    return {
      vaccines: requested,
      allowed: outcome.value.sameDayAllowed,
      reason: outcome.value.reason,
      citations: outcome.citations,
    };
  }
  return {
    vaccines: requested,
    allowed: null,
    reason: ref("fallback.information_missing", {}),
    citations: [],
  };
}

/** Warnings shown above the cards. */
export function generalWarnings(kb: KnowledgeBase, today: IsoDate): TemplateRef[] {
  const coverageDate = coverageEvaluationDate(kb, today);
  const warnings: TemplateRef[] = coverageDate > today ? [ref("warning.okp_pharmacy_rules_from", { date: coverageDate })] : [];
  // Contraindications written as rows for every vaccination: no question asks for them, so every answer recalls them,
  // with the document and the page of the row.
  const general = kb.rules.find(
    (rule) =>
      rule.type === "refer_to_doctor" &&
      rule.vaccine === "*" &&
      rule.reviewStatus !== "rejected" &&
      rule.reviewStatus !== "proposed" &&
      isActive(rule, today),
  );
  const passage = general?.citations.find((citation) => citation.page !== null);
  if (passage && passage.page !== null) {
    warnings.push(ref("warning.check_contraindications", { title: passage.title, page: passage.page }));
  }
  return warnings;
}

/** Computes every card for this person. `today` is injected; the engine never reads a clock. */
export function evaluate(input: PatientInput, kb: KnowledgeBase, today: IsoDate): ConsultationResult {
  const cards = orderCards(evaluateCards(input, kb, today), input.requestedVaccines);
  const followUps = buildFollowUps(input, (replayed, vaccines) => evaluateCards(replayed, kb, today, vaccines));
  return {
    referenceDate: today,
    coverageEvaluationDate: coverageEvaluationDate(kb, today),
    knowledgeVersion: kb.knowledgeVersion,
    input,
    verdicts: linkFollowUps(cards, followUps),
    followUps,
    coadministration: evaluateCoadministrationAnswer(input.requestedVaccines, kb, today),
    refusal: null,
    generalWarnings: generalWarnings(kb, today),
    computedInMs: 0,
  };
}
