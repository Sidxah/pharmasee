/**
 * conflicts.ts: the conflicts of the knowledge base as applied to one card.
 * Nothing is resolved silently: every conflict of the cantonal row is listed with the policy that
 * was applied and whether it changes the answer for this person.
 *
 * The stored conflict is shown unchanged (the pipeline already cites a pharmaSuisse value from the
 * legend of the pharmaSuisse document, D04 page 1); every value gets a readable source label
 * (`valueLabels`), so the screen does not print raw ids.
 */
import type {
  AppliedConflict,
  Citation,
  Conflict,
  KnowledgeBase,
  TemplateRef,
  VerdictStatus,
} from "@/lib/contracts";
import { ref } from "@/i18n/answers";
import type { PermissionResult } from "./permission";

/** An applied conflict with one readable source label per value (same order as `conflict.values`). */
export type LabelledConflict = AppliedConflict & { valueLabels: TemplateRef[] };

const ACTIONABLE: readonly VerdictStatus[] = ["due", "booster_due", "catch_up_needed", "not_yet_due"];

/** A readable name for the source of one conflict value. */
export function sourceLabel(sourceId: string, kb: KnowledgeBase): TemplateRef {
  if (sourceId.startsWith("CANTON_")) return ref("source.canton", { canton: sourceId.slice("CANTON_".length) });
  if (sourceId === "T01") return ref("source.cantonal_table", {});
  const source = kb.sources.find((item) => item.id === sourceId);
  return ref("source.document", { title: source?.title ?? sourceId, publisher: source?.publisher ?? null });
}

function labelled(conflict: Conflict, impactsThisPatient: boolean, applied: TemplateRef, kb: KnowledgeBase): LabelledConflict {
  return {
    conflict,
    impactsThisPatient,
    applied,
    valueLabels: conflict.values.map((entry) => sourceLabel(entry.sourceId, kb)),
  };
}

export interface ConflictInputs {
  status: VerdictStatus;
  permission: PermissionResult;
  /** (document, page) pairs cited by the rules that fired: links document-level conflicts to the card. */
  firedCitations: Citation[];
  vaccine: string;
}

export function applyConflicts(inputs: ConflictInputs, kb: KnowledgeBase, age: number | null): LabelledConflict[] {
  const { status, permission, firedCitations, vaccine } = inputs;
  const row = permission.row;
  const actionable = ACTIONABLE.includes(status);
  const result: LabelledConflict[] = [];
  const none = ref("conflict.no_impact_for_this_person", {});

  for (const id of row?.conflictIds ?? []) {
    const conflict = kb.conflicts.find((item) => item.id === id);
    if (!conflict || !row) continue;
    switch (conflict.type) {
      case "cantonal_vs_pharmasuisse_status": {
        const impacts = actionable && row.code !== row.pharmasuisse.code;
        result.push(labelled(conflict, impacts, impacts ? ref("conflict.applied_cantonal_text_doctor", {}) : none, kb));
        break;
      }
      case "cantonal_vs_pharmasuisse_age": {
        const minAge = row.minAge;
        const impacts = actionable && minAge !== null && age !== null && age < minAge;
        result.push(
          labelled(
            conflict,
            impacts,
            impacts && minAge !== null ? ref("conflict.applied_cantonal_min_age", { minAge }) : none,
            kb,
          ),
        );
        break;
      }
      case "follow_up_only": {
        const impacts = actionable && permission.followUpOnlyApplied;
        result.push(labelled(conflict, impacts, impacts ? ref("conflict.applied_follow_up_only_doctor", {}) : none, kb));
        break;
      }
      case "component_excluded":
        result.push(labelled(conflict, false, ref("conflict.info_component_note", {}), kb));
        break;
      default:
        result.push(labelled(conflict, false, ref("conflict.info_weak_evidence", {}), kb));
    }
  }

  // Canton-level conflict: general conditions assumed by the author of the table.
  if (permission.assumedConditionsApplied && row) {
    for (const conflict of kb.conflicts) {
      if (conflict.type !== "assumed_general_conditions" || conflict.canton !== row.canton || conflict.key !== null) continue;
      result.push(labelled(conflict, actionable, ref("conflict.info_assumed_general_conditions", {}), kb));
    }
  }

  // Document against document: attached when a rule that fired cites one of the conflicting passages.
  for (const conflict of kb.conflicts) {
    if (conflict.type !== "document_vs_document" || conflict.vaccine !== vaccine) continue;
    const touches = conflict.values.some((entry) =>
      firedCitations.some(
        (citation) =>
          entry.citation !== null && citation.docId === entry.citation.docId && citation.quote === entry.citation.quote,
      ),
    );
    if (!touches) continue;
    const strict = conflict.policy === "most_restrictive";
    result.push(labelled(conflict, strict, strict ? ref("conflict.applied_most_restrictive_medical_order", {}) : none, kb));
  }

  return [...result.filter((item) => item.impactsThisPatient), ...result.filter((item) => !item.impactsThisPatient)];
}
