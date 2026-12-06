import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { QRCodeSVG } from "qrcode.react";
import { useAppState } from "@/components/app/AppState";
import { ContentsRail } from "@/components/flow/ContentsRail";
import { pill, textBtn } from "@/components/flow/classes";
import { translate, useT } from "@/i18n/ui";
import { getPatientExplainers, render } from "@/lib/engine";
import type { MandatoryLang } from "@/lib/contracts";
import type { ReadAloud } from "./PatientExplainerSection";
import { PatientLanguageSwitch } from "./PatientLanguageSwitch";
import { buildSheet, sheetUrl } from "./sheetModel";
import { SheetView } from "./SheetView";
import { useSheetPdf } from "./useSheetPdf";
import { useReadAloud } from "./voice";

/**
 * "Explain to patient": the sheet for the selected vaccines, its PDF and a QR code.
 * Every text comes from the facade through the SheetModel. The QR code carries vaccine ids and the
 * language only; the sheet it opens has no personal line.
 */
export function PatientWorkspace({ onReadAloud }: { onReadAloud?: ReadAloud }) {
  const state = useAppState();
  const voice = useReadAloud();
  const read = onReadAloud ?? voice.toggle;
  // Local choice is never written to AppState, storage or the consultation URL.
  const [choice, setChoice] = useState<MandatoryLang | null>(null);
  const lang = choice ?? state.lang;
  const t = useT(lang);
  const explainers = getPatientExplainers(state.selectedVaccines);
  const model = useMemo(() => buildSheet(explainers, state.result, lang, render),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state.selectedVaccines, state.result, lang]);
  const pdf = useSheetPdf(model);
  // Another language is another audio: stop the one that is playing.
  const stopVoice = voice.stop;
  useEffect(() => { stopVoice(); }, [lang, stopVoice]);
  const [origin, setOrigin] = useState<string | null>(null);
  useEffect(() => { setOrigin(window.location.origin); }, []);
  const qr = origin && model.sections.length > 0 ? sheetUrl(origin, model.sections.map((section) => section.vaccine), lang) : null;

  useEffect(() => {
    const title = `${translate(lang, "page.explain")} | ${translate(lang, "app.name")}`;
    const sync = () => { if (document.title !== title) document.title = title; };
    const observer = new MutationObserver(sync);
    observer.observe(document.head, { childList: true, subtree: true, characterData: true });
    sync();
    document.documentElement.lang = lang;
    return () => { observer.disconnect(); document.documentElement.lang = state.lang; };
  }, [lang, state.lang]);

  return (
    <div className="patient-page flex min-h-screen flex-col" lang={lang}>
      <div className="patient-toolbar patient-no-print flex min-h-14 flex-none flex-wrap items-center gap-[10px] border-b border-border px-7 py-2">
        <Link to="/" className={textBtn}>{t("patient.back")}</Link>
        <span className="flex-1" />
        <PatientLanguageSwitch lang={lang} onChange={setChoice} />
        {model.sections.length > 0 && (
          <>
            <button type="button" className={pill} data-voice={voice.state} aria-busy={voice.state === "loading"} onClick={() => read(model.sections.map((section) => section.vaccine), lang)}>
              {t(voice.state === "loading" ? "patient.voiceLoading" : voice.state === "playing" ? "patient.voiceStop" : "patient.readAloud")}
            </button>
            <button type="button" className={pill} onClick={() => window.print()}>{t("patient.print")}</button>
            {pdf.status === "ready" ? (
              <a className={`${pill} no-underline`} href={pdf.url} target="_blank" rel="noopener" data-pdf="ready">{t("v3.openPdf")}</a>
            ) : (
              <span role="status" data-pdf={pdf.status} className="text-[13px] text-muted-foreground">
                {pdf.status === "loading" ? t("v3.pdfLoading") : pdf.status === "failed" ? t("v3.pdfFailed") : ""}
              </span>
            )}
          </>
        )}
      </div>
      {model.sections.length === 0 ? (
        <p className="patient-empty px-7 py-10 text-[20px]">{t(state.selectedVaccines.length === 0 ? "patient.empty" : "patient.unavailable")}</p>
      ) : (
        <div className="patient-grid mx-auto grid w-full max-w-[1280px] flex-1 grid-cols-[216px_minmax(0,656px)_200px] items-start justify-between gap-10 px-16 pb-12 pt-11">
          <div className="patient-no-print sticky top-6">
            <ContentsRail items={model.sections.map((section) => ({ id: `s-${section.vaccine}`, label: section.title, sub: section.forYou, token: null }))} />
          </div>
          <SheetView model={model} />
          <aside className="patient-no-print sticky top-6 mt-[74px]" aria-label={t("patient.qr")}>
            <div className="flex aspect-square w-full items-center justify-center rounded-[16px] border border-border bg-card p-4">
              {qr && <QRCodeSVG value={qr} size={168} marginSize={0} level="M" bgColor="#FFFFFF" fgColor="#1F1E1C" title={t("patient.qr")} className="h-auto w-full" />}
            </div>
            <p className="mt-3 text-[14px] leading-[1.45] text-muted-foreground">{t("v3.sheetPhone")}</p>
            {qr && <a href={qr} target="_blank" rel="noopener" className="mt-1 block break-all text-[12px] text-faint">{qr}</a>}
          </aside>
        </div>
      )}
    </div>
  );
}
