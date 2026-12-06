/**
 * permission.ts: who may vaccinate. Three independent sources, most restrictive answer kept:
 *  1. the row of the cantonal table (allowed / not on the list / follow-up doses only, minimum age);
 *  2. the general conditions of the canton (pharmacy_permission rows);
 *  3. the medical-order triggers of the OKP (medical_order_required rows), only when an OKP
 *     indication matched: a medical order is a condition of payment, not of the vaccination itself.
 * Precedence: doctor_needed > medical_order_needed > unknown > pharmacy_follow_up_only > pharmacy_may_vaccinate.
 */
import type {
  CantonPermission,
  Citation,
  KnowledgeBase,
  PermissionVerdict,
  Provenance,
  TemplateRef,
  VaccineId,
} from "@/lib/contracts";
import { ref } from "@/i18n/answers";
import { evaluateMedicalOrder } from "./rules/medical-order-required";
import { evaluatePharmacyPermission } from "./rules/pharmacy-permission";
import { evaluateReferToDoctor } from "./rules/refer-to-doctor";
import { rulesOf, type EngineContext } from "./types";

const PRECEDENCE: readonly PermissionVerdict[] = [
  "pharmacy_may_vaccinate",
  "pharmacy_follow_up_only",
  "unknown",
  "medical_order_needed",
  "doctor_needed",
];

export function mostRestrictive(a: PermissionVerdict, b: PermissionVerdict): PermissionVerdict {
  return PRECEDENCE.indexOf(a) >= PRECEDENCE.indexOf(b) ? a : b;
}

export interface DoctorReason {
  reason: TemplateRef;
  citation: Citation | null;
}

export interface PermissionResult {
  permission: PermissionVerdict;
  row: CantonPermission | null;
  doctorReasons: DoctorReason[];
  citations: Citation[];
  ruleIdsFired: string[];
  whereToCheck: TemplateRef | null;
  /** True when the "follow-up doses only" label was resolved to the most restrictive answer. */
  followUpOnlyApplied: boolean;
  /** True when a general-conditions row marked "assumed by the table author" excluded the person. */
  assumedConditionsApplied: boolean;
  /** True when the person is below the minimum age of the cantonal row. */
  belowCantonalMinAge: boolean;
  /** Passages of the medical-order rows that fired (empty = no medical order needed for the OKP). */
  medicalOrderCitations: Citation[];
}

/** A citation of one cell of the cantonal table (sheet + row), with the table's version and date. */
export function tableCellCitation(kb: KnowledgeBase, provenance: Provenance, column: string, cell: string): Citation {
  const table = kb.sources.find((source) => source.id === "T01");
  return {
    docId: "T01",
    title: table?.title ?? "T01",
    page: null,
    section: column,
    quote: cell,
    quoteLang: "en",
    version: table?.dateVersionRaw ?? "",
    date: table?.versionDate ?? null,
    url: table?.url ?? null,
    provenance,
  };
}

export function evaluatePermission(
  vaccine: VaccineId,
  coverageIndicationMatched: boolean,
  referral: DoctorReason | null,
  context: EngineContext,
): PermissionResult {
  const canton = context.input.pharmacyCanton;
  const doctorReasons: DoctorReason[] = [];
  const citations: Citation[] = [];
  const ruleIdsFired: string[] = [];
  let permission: PermissionVerdict = "unknown";
  let whereToCheck: TemplateRef | null = null;
  let followUpOnlyApplied = false;
  let assumedConditionsApplied = false;
  let belowCantonalMinAge = false;
  const medicalOrderCitations: Citation[] = [];

  const row = canton ? (context.kb.cantonPermissions[`${canton}|${vaccine}`] ?? null) : null;
  if (canton && !row) whereToCheck = ref("check.canton_missing", {});

  if (canton && row) {
    const statusCell = tableCellCitation(context.kb, row.provenance, "Pharmacist may vaccinate", row.label);
    citations.push(statusCell);
    if (row.code === "N") {
      permission = "doctor_needed";
      doctorReasons.push({ reason: ref("doctor.not_on_cantonal_list", { canton }), citation: statusCell });
    } else if (row.minAge !== null && context.age === null) {
      permission = "unknown";
    } else if (row.minAge !== null && context.age !== null && context.age < row.minAge) {
      permission = "doctor_needed";
      belowCantonalMinAge = true;
      doctorReasons.push({
        reason: ref("doctor.below_cantonal_min_age", { canton, minAge: row.minAge }),
        citation: tableCellCitation(context.kb, row.provenance, "Min. age", String(row.minAge)),
      });
    } else if (row.code === "F") {
      // The sources do not say which doses count as "follow-up doses": most restrictive answer.
      permission = "doctor_needed";
      followUpOnlyApplied = true;
      doctorReasons.push({ reason: ref("doctor.follow_up_only_unresolved", { canton }), citation: statusCell });
    } else {
      permission = "pharmacy_may_vaccinate";
    }

    // General conditions of the canton.
    for (const rule of rulesOf(context.kb, vaccine, "pharmacy_permission", context.today)) {
      const outcome = evaluatePharmacyPermission(rule, context);
      if (outcome.applies !== 1) continue;
      ruleIdsFired.push(rule.id);
      const citation = outcome.citations[0] ?? null;
      if (citation) citations.push(citation);
      if (outcome.value.assumedByTableAuthor) assumedConditionsApplied = true;
      for (const exclusion of outcome.value.excluded) {
        doctorReasons.push({ reason: exclusion.reason, citation });
        permission = mostRestrictive(permission, exclusion.unlessPrescribed ? "medical_order_needed" : "doctor_needed");
      }
    }
  }

  // Contraindications and specialist cases written as rule rows.
  for (const rule of rulesOf(context.kb, vaccine, "refer_to_doctor", context.today)) {
    const outcome = evaluateReferToDoctor(rule, context);
    if (outcome.applies !== 1) continue;
    ruleIdsFired.push(rule.id);
    doctorReasons.push({ reason: outcome.value.reason, citation: outcome.citations[0] ?? null });
    citations.push(...outcome.citations);
    permission = "doctor_needed";
  }

  // Referral decided by the status layer (e.g. unknown vaccination status).
  if (referral) {
    doctorReasons.push(referral);
    permission = "doctor_needed";
  }

  // OKP: payment in the pharmacy only on medical order.
  if (coverageIndicationMatched || referral) {
    for (const rule of rulesOf(context.kb, vaccine, "medical_order_required", context.coverageDate)) {
      const outcome = evaluateMedicalOrder(rule, context);
      if (outcome.applies !== 1) continue;
      ruleIdsFired.push(rule.id);
      doctorReasons.push({ reason: outcome.value.reason, citation: outcome.citations[0] ?? null });
      citations.push(...outcome.citations);
      medicalOrderCitations.push(...outcome.citations);
      permission = mostRestrictive(permission, "medical_order_needed");
    }
  }

  return {
    permission,
    row,
    doctorReasons,
    citations,
    ruleIdsFired,
    whereToCheck,
    followUpOnlyApplied,
    assumedConditionsApplied,
    belowCantonalMinAge,
    medicalOrderCitations,
  };
}
