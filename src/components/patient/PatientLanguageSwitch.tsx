import { Button } from "@/components/ui/button";
import { useT } from "@/i18n/ui";
import type { MandatoryLang } from "@/lib/contracts";

export function PatientLanguageSwitch({ lang, onChange }: { lang: MandatoryLang; onChange: (lang: MandatoryLang) => void }) {
  const t = useT(lang);
  return <div className="patient-language inline-flex" role="group" aria-label={t("patient.language")}>
    {(["de", "fr"] as const).map((value) => <Button key={value} variant={value === lang ? "default" : "outline"} aria-pressed={lang === value} onClick={() => onChange(value)}>{value.toUpperCase()}</Button>)}
  </div>;
}