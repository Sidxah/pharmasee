import type { PatientInput } from "@/lib/contracts";
import { parseDateCH } from "@/i18n/display";

/** Form syntax only; never computes age or a medical decision. */
export type BasicFacts = Pick<PatientInput, "ageYears" | "birthDate" | "pharmacyCanton" | "requestedVaccines">;

export function validAge(value: number | null): boolean {
  return value !== null && Number.isInteger(value) && value >= 0 && value <= 120;
}

/** A day typed as 26.08.2003, 26/08/2003, 26-08-2003 or 6.8.2003, written the Swiss way (DD.MM.YYYY). */
function swissDay(text: string): string {
  const parts = /^\s*(\d{1,2})\s*[./-]\s*(\d{1,2})\s*[./-]\s*(\d{4})\s*$/.exec(text);
  return parts ? `${parts[1]!.padStart(2, "0")}.${parts[2]!.padStart(2, "0")}.${parts[3]}` : text;
}

export function validBirthDate(text: string): string | null {
  const iso = parseDateCH(swissDay(text));
  if (!iso) return null;
  const [year, month, day] = iso.split("-").map(Number);
  if (year === undefined || month === undefined || day === undefined || year < 1) return null;
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(0, 0, 0, 0);
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? iso : null;
}

export function hasRequiredFacts(facts: BasicFacts): boolean {
  return (validAge(facts.ageYears) || (facts.birthDate !== null && validBirthDate(facts.birthDate.split("-").reverse().join(".")) !== null)) && facts.pharmacyCanton !== null;
}