import type { ConsultationResult, FollowUpQuestion, PatientInput, VaccineId, VaccineVerdict } from "@/lib/contracts";

/** Patient-sheet display defaults, not a medical decision. */
export function defaultSelectedVaccines(result: ConsultationResult): VaccineId[] {
  if (result.refusal) return [];
  return result.verdicts.filter((v) => ["due", "booster_due", "catch_up_needed", "not_yet_due"].includes(v.status)).map((v) => v.vaccine);
}

export function changedVaccines(previous: ConsultationResult, next: ConsultationResult): VaccineId[] {
  return next.verdicts.filter((v) => {
    const old = previous.verdicts.find((item) => item.vaccine === v.vaccine);
    return old !== undefined && (old.status !== v.status || old.permission !== v.permission);
  }).map((v) => v.vaccine);
}

export function groupVerdicts(verdicts: VaccineVerdict[]) {
  const hasRequested = verdicts.some((v) => v.requested);
  return { requested: hasRequested ? verdicts.filter((v) => v.requested) : verdicts, other: hasRequested ? verdicts.filter((v) => !v.requested) : [] };
}

/** Reads a stored answer without deriving any clinical value. */
export function storedAnswer(input: PatientInput, question: FollowUpQuestion): string | number | null {
  const field = question.field;
  if (field === "historyDate") return null;
  if (field in input.clinical) return Reflect.get(input.clinical, field) as number | null;
  if (field in input.situations) return Reflect.get(input.situations, field) as string | null;
  const value: unknown = Reflect.get(input, field);
  return typeof value === "number" || typeof value === "string" ? value : null;
}
