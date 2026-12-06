import { useState } from "react";
import { Check, AlertTriangle, CircleHelp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EntryCrop } from "./EntryCrop";
import { CorrectionDialog } from "./CorrectionDialog";
import { formatDateCH } from "@/i18n/display";
import { useT } from "@/i18n/ui";
import { useAppState } from "@/components/app/AppState";
import { render } from "@/lib/engine";
import type { InterpretedBookletEntry } from "@/lib/contracts";

export function EntryRow({ entry, images, onUpdate }: { entry: InterpretedBookletEntry; images: string[]; onUpdate: (patch: Pick<InterpretedBookletEntry, "confirmation" | "correction">) => void }) {
  const t = useT();
  const { lang } = useAppState();
  const [correcting, setCorrecting] = useState(false);
  const current = entry.correction ?? entry;
  const confidence = entry.line.confidence.overall;
  const Icon = confidence === "high" ? Check : confidence === "medium" ? CircleHelp : AlertTriangle;
  const color = confidence === "low" ? "text-status-catchup border-status-catchup" : confidence === "high" ? "text-status-ok border-status-ok" : "text-conflict border-conflict";
  const ambiguous = current.dateIso === null && entry.dateAlternatives.length > 0 && entry.confirmation !== "unreadable";
  const alternatives = entry.dateAlternatives.map(formatDateCH);
  return <div className="booklet-entry" role="row" aria-label={entry.line.id}>
    <div role="cell" className="min-w-0"><span className="booklet-cell-label">{t("booklet.col.crop")}</span><EntryCrop line={entry.line} images={images} /></div>
    <div role="cell" className="min-w-0"><span className="booklet-cell-label">{t("booklet.col.raw")}</span><div className={`break-words font-mono text-sm ${entry.confirmation === "corrected" ? "line-through" : ""}`} data-raw-reading>{[entry.line.dateRaw, entry.line.productRaw, entry.line.doseNoteRaw].map((value, index) => <p key={index} className="whitespace-pre-wrap">{value ?? "—"}</p>)}</div></div>
    <div role="cell" className="min-w-0 space-y-2"><span className="booklet-cell-label">{t("booklet.col.interpreted")}</span>{entry.confirmation === "unreadable" ? <Badge variant="outline">{t("booklet.unreadable")}</Badge> : <><p>{current.vaccine ? t(`vaccine.${current.vaccine}`) : current.antigens.map((antigen) => t(`antigen.${antigen}`)).join(", ") || t("booklet.other")}</p><p className="font-mono text-sm">{formatDateCH(current.dateIso) || "—"}</p>{ambiguous && <p className="text-sm text-status-catchup">{t("booklet.ambiguous", { a: alternatives[0] ?? "", b: alternatives.slice(1).join(" / ") })}</p>}</>}{entry.confirmation === "corrected" && <Badge variant="outline" className="whitespace-normal">{t("booklet.correctedTag")}</Badge>}{entry.issues.filter((issue) => issue.key !== "booklet.ambiguous_date" || ambiguous).map((issue, index) => issue.key === "booklet.ambiguous_date" ? null : <p key={index} className="text-sm text-muted-foreground">{render(issue, lang)}</p>)}</div>
    <div role="cell" className="min-w-0 space-y-2"><span className="booklet-cell-label">{t("booklet.col.confidence")}</span><Badge variant="outline" className={`gap-1 whitespace-normal ${color}`}><Icon className="size-4 shrink-0" aria-hidden="true" />{t(`conf.${confidence}`)}</Badge><div className="flex flex-wrap gap-1">{entry.line.flags.map((flag) => <Badge variant="outline" className="whitespace-normal text-xs" key={flag}>{t(`flag.${flag}`)}</Badge>)}</div></div>
    <div role="cell" className="min-w-0"><span className="booklet-cell-label">{t("booklet.col.action")}</span><div className="flex flex-col gap-2">{entry.confirmation === "pending" && !ambiguous && <Button variant="outline" size="sm" onClick={() => onUpdate({ confirmation: "confirmed", correction: null })}><Check aria-hidden="true" />{t("booklet.confirm")}</Button>}{ambiguous && <div className="flex flex-col gap-2">{entry.dateAlternatives.map((date) => <Button variant="outline" size="sm" className="font-mono text-xs" key={date} aria-label={`${t("booklet.confirm")} ${formatDateCH(date)}`} onClick={() => onUpdate({ confirmation: "corrected", correction: { dateIso: date, vaccine: current.vaccine, antigens: [...current.antigens] } })}>{formatDateCH(date)}</Button>)}</div>}{entry.confirmation === "confirmed" && <span className="flex items-center gap-1 text-sm"><Check className="size-4" aria-hidden="true" />{t("booklet.confirmed")}</span>}<Button variant="outline" size="sm" onClick={() => setCorrecting(true)}>{t("booklet.correct")}</Button></div></div>
    {correcting && <CorrectionDialog entry={entry} onClose={() => setCorrecting(false)} onSave={(patch) => { onUpdate(patch); setCorrecting(false); }} />}
  </div>;
}