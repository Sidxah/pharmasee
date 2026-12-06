import { useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Info, ShieldCheck, CalendarDays, Volume2, QrCode, FileWarning } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useT } from "@/i18n/ui";
import { formatDateCH } from "@/i18n/display";
import type { MandatoryLang, PatientExplainer } from "@/lib/contracts";
import { patientQrUrl } from "./presentation";
import type { ReadAloud } from "./voice";

export type { ReadAloud };

function Block({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return <div className="patient-block"><div className="patient-block-heading">{icon}<h3>{title}</h3></div><div className="patient-copy">{children}</div></div>;
}

export function PatientExplainerSection({ explainer, lang, nextDoseDate = null, onReadAloud }: {
  explainer: PatientExplainer; lang: MandatoryLang; nextDoseDate?: string | null; onReadAloud: ReadAloud;
}) {
  const t = useT(lang);
  const [qrUrl, setQrUrl] = useState<string | null>(null);
  const title = t(`vaccine.${explainer.vaccine}`);
  return <section className="patient-section" aria-label={title}>
    <div className="patient-section-heading"><h2>{title}</h2>{explainer.status === "draft" && <span className="patient-draft"><FileWarning aria-hidden="true" />{t("patient.draft")}</span>}</div>
    <Block icon={<ShieldCheck aria-hidden="true" />} title={t("patient.protects")}><p>{explainer.protectsAgainst[lang]}</p></Block>
    <Block icon={<Info aria-hidden="true" />} title={t("patient.why")}><p>{explainer.whyRecommended[lang]}</p></Block>
    {(explainer.nextStep !== null || nextDoseDate !== null) && <Block icon={<CalendarDays aria-hidden="true" />} title={t("patient.next")}>
      {explainer.nextStep !== null && <p>{explainer.nextStep[lang]}</p>}
      {nextDoseDate !== null && <time className="patient-dose-date" dateTime={nextDoseDate}>{formatDateCH(nextDoseDate)}</time>}
    </Block>}
    <Block icon={<ArrowRight aria-hidden="true" />} title={t("patient.sideEffects")}><p>{explainer.sideEffects?.[lang] ?? t("patient.sideEffectsAsk")}</p></Block>
    <div className="patient-actions patient-no-print">
      <Button variant="outline" onClick={() => onReadAloud([explainer.vaccine], lang)}><Volume2 aria-hidden="true" />{t("patient.readAloud")}</Button>
      <Button variant="outline" onClick={() => setQrUrl(patientQrUrl(window.location.origin, explainer.vaccine, lang))}><QrCode aria-hidden="true" />{t("patient.qr")}</Button>
    </div>
    <footer className="patient-sources"><p className="font-medium">{t("patient.sources")}</p>
      <ul>{explainer.citations.map((citation, index) => <li key={`${citation.docId}-${index}`}>{citation.title}{citation.date && <> · <time>{formatDateCH(citation.date)}</time></>}</li>)}</ul>
      <p className="patient-general">{t("patient.general")}</p>
    </footer>
    <Dialog open={qrUrl !== null} onOpenChange={(open) => { if (!open) setQrUrl(null); }}>
      <DialogContent className="patient-qr-dialog patient-no-print" closeLabel={t("common.close")} lang={lang}>
        <DialogTitle>{t("patient.qr")} · {title}</DialogTitle><DialogDescription>{t("patient.qrHint")}</DialogDescription>
        {qrUrl && <><QRCodeSVG className="patient-qr" value={qrUrl} size={256} marginSize={4} level="M" bgColor="var(--patient-paper)" fgColor="var(--patient-ink)" title={`${t("patient.qr")} · ${title}`} /><Link className="patient-qr-link text-primary underline" to="/info/$vaccineId" params={{ vaccineId: explainer.vaccine }} search={{ lang }}>{qrUrl}</Link></>}
      </DialogContent>
    </Dialog>
  </section>;
}