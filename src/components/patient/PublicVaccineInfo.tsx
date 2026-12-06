import { useEffect } from "react";
import { useT } from "@/i18n/ui";
import { getPatientExplainers } from "@/lib/engine";
import type { MandatoryLang } from "@/lib/contracts";
import { PatientExplainerSection } from "./PatientExplainerSection";
import { PatientLanguageSwitch } from "./PatientLanguageSwitch";
import { vaccineId } from "./presentation";
import { useReadAloud } from "./voice";

/** Public content never reads the consultation, booklet or pharmacy state. */
export function PublicVaccineInfo({ id, lang, onLanguageChange }: { id: string; lang: MandatoryLang; onLanguageChange: (lang: MandatoryLang) => void }) {
  const t = useT(lang);
  const voice = useReadAloud();
  useEffect(() => {
    const previous = document.documentElement.lang;
    document.documentElement.lang = lang;
    return () => { document.documentElement.lang = previous; };
  }, [lang]);
  const vaccine = vaccineId(id);
  const explainers = vaccine ? getPatientExplainers([vaccine]) : [];
  return <div className="patient-page" lang={lang}>
    <div className="patient-toolbar patient-no-print"><PatientLanguageSwitch lang={lang} onChange={onLanguageChange} /></div>
    <h1 className="sr-only">{t("page.info")}</h1>
    {explainers.length === 0 ? <p className="patient-empty">{t("patient.unavailable")}</p> : explainers.map((explainer) => <PatientExplainerSection key={explainer.vaccine} explainer={explainer} lang={lang} onReadAloud={voice.toggle} />)}
  </div>;
}