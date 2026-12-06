import { VACCINE_IDS, type MandatoryLang, type PatientExplainer, type VaccineId } from "@/lib/contracts";

export function vaccineId(value: string): VaccineId | null {
  return VACCINE_IDS.find((id) => id === value) ?? null;
}

export function patientLanguage(value: unknown): MandatoryLang {
  return value === "fr" ? "fr" : "de";
}

/** Only the generic vaccine ID and language may leave the in-memory patient view. */
export function patientQrUrl(origin: string, vaccine: VaccineId, lang: MandatoryLang): string {
  const url = new URL(`/info/${vaccine}`, origin);
  url.searchParams.set("lang", lang);
  return url.href;
}
