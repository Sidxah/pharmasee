import type { PatientIdentity } from "@/components/app/AppState";
import type { PatientInput, SituationFlag } from "@/lib/contracts";

/** The two facts a man cannot have. They are the only fact names the screens write themselves. */
const ANSWERED_NO_FOR_A_MAN: readonly SituationFlag[] = ["pregnant", "postpartum_lt_4_weeks"];

/**
 * The sex is entered once, with the optional identity, and never enters the engine input.
 * "Male" is the same data entry as answering "no" to the two pregnancy questions, so the engine has
 * no reason to ask them. An answer the pharmacist gave to one of these questions is kept as given.
 * "Female" or nothing entered changes nothing.
 */
export function situationsForSex(situations: PatientInput["situations"], sex: PatientIdentity["sex"]): PatientInput["situations"] {
  if (sex !== "male") return situations;
  const next = { ...situations };
  for (const fact of ANSWERED_NO_FOR_A_MAN) {
    if ((next[fact] ?? "unknown") === "unknown") next[fact] = "no";
  }
  return next;
}
