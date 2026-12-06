/**
 * refusals.ts: what the tool does not answer, and where to look instead. A refusal is never a
 * partial answer. The question parser decides WHICH refusal applies; this module only builds it.
 */
import type { KnowledgeBase, Refusal, RefusalReason } from "@/lib/contracts";
import { ref } from "@/i18n/answers";

export interface RefusalDetails {
  /** The vaccine as typed, for "out of scope" refusals. */
  raw?: string | null;
  /** True when the question is about a travel vaccination (travel medicine site, D01 p38). */
  travelRelated?: boolean;
}

export function buildRefusal(reason: RefusalReason, kb: KnowledgeBase, details: RefusalDetails = {}): Refusal {
  switch (reason) {
    case "brand_choice": {
      // Product information is outside the pack: point to the live link listed in the sources (L02).
      const productInformation = kb.sources.find((source) => source.id === "L02");
      return {
        reason,
        message: ref("refusal.brand_choice", {}),
        whereToCheck: productInformation?.url ? ref("check.product_information", { url: productInformation.url }) : null,
      };
    }
    case "diagnosis":
      return { reason, message: ref("refusal.diagnosis", {}), whereToCheck: ref("check.doctor", {}) };
    case "out_of_scope_vaccine":
      return {
        reason,
        message: ref("refusal.out_of_scope_vaccine", { raw: details.raw ?? "" }),
        whereToCheck: details.travelRelated ? ref("check.travel_medicine", {}) : ref("check.official_documents", {}),
      };
    case "non_vaccination_topic":
      return { reason, message: ref("refusal.non_vaccination_topic", {}), whereToCheck: null };
  }
}
