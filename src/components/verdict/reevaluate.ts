import { evaluateBooklet, evaluateConsultation } from "@/lib/engine";
import type { BookletReview, PatientInput } from "@/lib/contracts";

/** Select the facade operation from provenance, never fall back across flows. */
export function reevaluateInput(input: PatientInput, review: BookletReview | null) {
  if (!input.fromBookletId) return evaluateConsultation(input);
  if (!review || review.reading.bookletId !== input.fromBookletId) {
    throw new Error("Matching booklet review unavailable");
  }
  return evaluateBooklet(review, input);
}