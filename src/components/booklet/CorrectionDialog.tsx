import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { formatDateCH, parseDateCH } from "@/i18n/display";
import { useT } from "@/i18n/ui";
import { VACCINE_IDS, type Antigen, type InterpretedBookletEntry } from "@/lib/contracts";

const ANTIGENS = ["diphtheria", "tetanus", "pertussis", "polio", "hib", "hepatitis_a", "hepatitis_b", "influenza", "covid19", "tbe", "zoster", "pneumococcal_conjugate", "pneumococcal_polysaccharide", "meningococcal_acwy", "meningococcal_b", "meningococcal_c", "rsv", "measles", "mumps", "rubella", "varicella", "hpv", "other"] as const satisfies readonly Antigen[];

export function CorrectionDialog({ entry, onSave, onClose }: { entry: InterpretedBookletEntry; onSave: (patch: Pick<InterpretedBookletEntry, "confirmation" | "correction">) => void; onClose: () => void }) {
  const t = useT();
  const current = entry.correction ?? entry;
  const [vaccine, setVaccine] = useState<string>(entry.confirmation === "unreadable" ? "unreadable" : current.vaccine ?? "other");
  const [date, setDate] = useState(formatDateCH(current.dateIso));
  const [antigens, setAntigens] = useState<Antigen[]>(current.antigens);
  const iso = parseDateCH(date);
  const valid = vaccine === "unreadable" || (date.trim() === "" || iso !== null);
  function save() {
    if (!valid) return;
    if (vaccine === "unreadable") { onSave({ confirmation: "unreadable", correction: null }); return; }
    const selected = VACCINE_IDS.find((id) => id === vaccine) ?? null;
    onSave({ confirmation: "corrected", correction: { dateIso: iso, vaccine: selected, antigens: [...antigens] } });
  }
  return <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}><DialogContent aria-describedby={undefined}>
    <DialogTitle>{t("booklet.correct")} · <span className="font-mono">{entry.line.id}</span></DialogTitle>
    <label className="space-y-1"><span>{t("booklet.col.interpreted")}</span><Select value={vaccine} onValueChange={setVaccine}><SelectTrigger aria-label={t("booklet.col.interpreted")}><SelectValue /></SelectTrigger><SelectContent>{VACCINE_IDS.map((id) => <SelectItem key={id} value={id}>{t(`vaccine.${id}`)}</SelectItem>)}<SelectItem value="other">{t("booklet.other")}</SelectItem><SelectItem value="unreadable">{t("booklet.unreadable")}</SelectItem></SelectContent></Select></label>
    {vaccine !== "unreadable" && <>
      <label className="space-y-1"><span>{t("booklet.date")}</span><Input aria-label={t("booklet.date")} value={date} onChange={(event) => setDate(event.target.value)} placeholder="dd.mm.yyyy" className="font-mono" aria-invalid={!valid} /></label>
      {!valid && <p role="alert">{t("consult.dateInvalid")}</p>}
      {entry.dateAlternatives.length > 0 && <div className="flex flex-wrap gap-2">{entry.dateAlternatives.map((alternative) => <Button variant="outline" key={alternative} className="font-mono" onClick={() => setDate(formatDateCH(alternative))}>{formatDateCH(alternative)}</Button>)}</div>}
      <details><summary className="min-h-11 cursor-pointer py-3 text-primary">{t("booklet.antigens")}</summary><div className="grid grid-cols-1 gap-1 sm:grid-cols-2">{ANTIGENS.map((antigen) => <label key={antigen} className="flex min-h-11 items-center gap-2"><Checkbox checked={antigens.includes(antigen)} onCheckedChange={(checked) => setAntigens((previous) => checked ? [...previous, antigen] : previous.filter((value) => value !== antigen))} /><span>{t(`antigen.${antigen}`)}</span></label>)}</div></details>
    </>}
    <div className="flex flex-wrap justify-end gap-2"><Button variant="outline" onClick={onClose}>{t("common.cancel")}</Button><Button onClick={save} disabled={!valid}>{t("common.apply")}</Button></div>
  </DialogContent></Dialog>;
}