import { useMemo, useState } from "react";
import { useAppState } from "@/components/app/AppState";
import { CantonSelect } from "@/components/consultation/BasicFactsForm";
import { FollowUpRow } from "@/components/consultation/FollowUpRow";
import { hasRequiredFacts, validAge } from "@/components/consultation/facts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useT } from "@/i18n/ui";
import { applyAnswer, getFollowUpQuestions, render } from "@/lib/engine";
import type { ConsultationResult, FollowUpQuestion } from "@/lib/contracts";
import { storedAnswer } from "./presentation";
import { reevaluateInput } from "./reevaluate";

export function ChangeFactsSheet({ result, onApply, onClose }: { result: ConsultationResult; onApply: (next: ConsultationResult) => void; onClose: () => void }) {
  const t = useT();
  const { lang, bookletReview, followUpQuestions, setFollowUpQuestions } = useAppState();
  const [draft, setDraft] = useState(result.input);
  const [ageText, setAgeText] = useState(String(result.input.ageYears ?? ""));
  const [error, setError] = useState(false);
  const [retained, setRetained] = useState<FollowUpQuestion[]>([...result.followUps, ...followUpQuestions]);
  const active = useMemo(() => {
    if (!draft.fromBookletId) return getFollowUpQuestions(draft);
    if (!bookletReview || bookletReview.reading.bookletId !== draft.fromBookletId) return result.followUps;
    try { return reevaluateInput(draft, bookletReview).followUps; }
    catch { return result.followUps; }
  }, [draft, bookletReview, result.followUps]);
  const questions = [...active, ...retained].filter((q, i, all) => all.findIndex((item) => item.id === q.id) === i && q.field !== "ageYears" && q.field !== "pharmacyCanton");
  function apply() {
    if (!hasRequiredFacts(draft)) return;
    try {
      const next = reevaluateInput(draft, bookletReview);
      setFollowUpQuestions([...retained, ...active].filter((q, i, all) => all.findIndex((item) => item.id === q.id) === i));
      onApply(next);
    } catch { setError(true); }
  }
  return <Sheet open onOpenChange={(open) => { if (!open) onClose(); }}><SheetContent aria-describedby={undefined} className="flex w-full flex-col gap-4 p-4 pt-14 sm:max-w-[560px]">
    <SheetHeader className="text-left"><SheetTitle>{t("result.changeFact")}</SheetTitle></SheetHeader>
    <div className="min-h-0 flex-1 overflow-y-auto px-1">
      <label htmlFor="result-age" className="mb-2 block text-sm font-medium">{t("consult.age")}</label>
      <Input id="result-age" type="number" min={0} max={120} step={1} value={ageText} aria-invalid={ageText !== "" && !validAge(Number(ageText))} onChange={(e) => { const value = e.target.value; setAgeText(value); setDraft((current) => ({ ...current, ageYears: value.trim() && validAge(Number(value)) ? Number(value) : null, birthDate: null })); setError(false); }} />
      {ageText !== "" && !validAge(Number(ageText)) && <p className="mt-2 text-sm text-muted-foreground">{t("consult.ageInvalid")}</p>}
      <label htmlFor="result-canton" className="mb-2 mt-4 block text-sm font-medium">{t("header.canton")}</label>
      <CantonSelect id="result-canton" label={t("header.canton")} value={draft.pharmacyCanton} onChange={(pharmacyCanton) => { setDraft((current) => ({ ...current, pharmacyCanton })); setError(false); }} />
      {questions.length > 0 && <section className="mt-4"><h3 className="font-semibold">{t("consult.followUps")}</h3>{questions.map((q) => <FollowUpRow key={q.id} question={q} value={storedAnswer(draft, q)} answered={storedAnswer(draft, q) !== null} editing renderText={(ref) => render(ref, lang)} onAnswer={(value) => { setRetained((current) => [...current, ...active]); setDraft((current) => applyAnswer(current, q, value)); setError(false); }} onEdit={() => {}} />)}</section>}
    </div>
    {error && <p role="alert" className="text-sm">{t("consult.evaluateFailed")}</p>}
    {!hasRequiredFacts(draft) && <p className="text-sm text-muted-foreground">{t("consult.required")}</p>}
    <div className="flex flex-wrap justify-end gap-2 border-t pt-3"><Button variant="outline" onClick={onClose}>{t("common.cancel")}</Button><Button disabled={!hasRequiredFacts(draft)} onClick={apply}>{t("common.apply")}</Button></div>
  </SheetContent></Sheet>;
}
