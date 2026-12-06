import { useEffect, useMemo } from "react";
import { primaryBtn } from "@/components/flow/classes";
import { useT } from "@/i18n/ui";
import { getPatientExplainers, render } from "@/lib/engine";
import type { MandatoryLang } from "@/lib/contracts";
import { PatientLanguageSwitch } from "./PatientLanguageSwitch";
import { buildSheet, sheetVaccines } from "./sheetModel";
import { SheetView } from "./SheetView";
import { useSheetPdf } from "./useSheetPdf";

/** The sheet the QR code opens. It never reads the consultation, the booklet or the pharmacy state. */
export function PublicSheet({ ids, lang, onLanguageChange }: { ids: string; lang: MandatoryLang; onLanguageChange: (lang: MandatoryLang) => void }) {
  const t = useT(lang);
  useEffect(() => {
    const previous = document.documentElement.lang;
    document.documentElement.lang = lang;
    return () => { document.documentElement.lang = previous; };
  }, [lang]);
  const model = useMemo(() => buildSheet(getPatientExplainers(sheetVaccines(ids)), null, lang, render), [ids, lang]);
  const pdf = useSheetPdf(model);
  return (
    <div className="patient-page flex min-h-screen flex-col" lang={lang}>
      <div className="patient-toolbar patient-no-print flex min-h-14 flex-none flex-wrap items-center gap-[10px] border-b border-border px-5 py-2">
        <span className="text-[16px] font-semibold">{t("app.name")}</span>
        <span className="flex-1" />
        <PatientLanguageSwitch lang={lang} onChange={onLanguageChange} />
      </div>
      {model.sections.length === 0 ? (
        <p className="patient-empty px-5 py-10 text-[20px]">{t("patient.unavailable")}</p>
      ) : (
        <div className="mx-auto w-full max-w-[720px] flex-1 px-5 pb-12 pt-8">
          <div className="patient-no-print mb-8 flex flex-wrap items-center gap-3">
            {pdf.status === "ready" ? (
              <>
                <a className={primaryBtn} href={pdf.url} target="_blank" rel="noopener" data-pdf="ready">{t("v3.openPdf")}</a>
                <a className="text-[14px] font-medium text-foreground underline decoration-faint underline-offset-[3px]" href={pdf.url} download={`${model.title}.pdf`}>{t("v3.download")}</a>
              </>
            ) : (
              <span role="status" data-pdf={pdf.status} className="text-[14px] text-muted-foreground">
                {pdf.status === "failed" ? t("v3.pdfFailed") : t("v3.pdfLoading")}
              </span>
            )}
          </div>
          <SheetView model={model} />
        </div>
      )}
    </div>
  );
}
