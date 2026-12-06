import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ChevronDown } from "lucide-react";
import { useAppState } from "@/components/app/AppState";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { VerdictCard } from "@/components/verdict/VerdictCard";
import { CitationChip } from "@/components/verdict/CitationChip";
import { ChangeFactsSheet } from "@/components/verdict/ChangeFactsSheet";
import { ResultFollowUps } from "@/components/verdict/ResultFollowUps";
import { changedVaccines, groupVerdicts } from "@/components/verdict/presentation";
import { useT } from "@/i18n/ui";
import { formatDateCH } from "@/i18n/display";
import { render } from "@/lib/engine";
import type { ConsultationResult, VaccineId } from "@/lib/contracts";

export const Route = createFileRoute("/result")({
  head: () => ({ meta: [
    { title: "Ergebnis | PharmaSee" },
    { name: "description", content: "Ergebnis der Impfberatung – Demo des Impf-Navigators für Schweizer Apotheken." },
    { property: "og:title", content: "Ergebnis | PharmaSee" },
    { property: "og:description", content: "Ergebnis der Impfberatung – Demo des Impf-Navigators für Schweizer Apotheken." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: ResultPage,
});

/** Stored facade output only. Grouping, selection and code comparisons are presentation state. */
export function ResultPage() {
  const t = useT();
  const navigate = useNavigate();
  const { result, lang, setResult, setPatientInput, selectedVaccines, setSelectedVaccines, setPharmacyCanton, resetAll } = useAppState();
  const [editing, setEditing] = useState(false);
  const [changed, setChanged] = useState<VaccineId[]>([]);
  useEffect(() => {
    if (changed.length === 0) return;
    const timeout = window.setTimeout(() => setChanged([]), 4500);
    return () => window.clearTimeout(timeout);
  }, [changed]);
  if (!result) return <section className="mx-auto w-full max-w-[1200px] px-4 py-6 lg:px-6"><h1 className="mb-4 text-[26px] font-semibold">{t("page.result")}</h1><p className="mb-4 text-muted-foreground">{t("result.empty")}</p><div className="flex flex-wrap gap-2"><Button asChild><Link to="/consultation">{t("app.newConsultation")}</Link></Button><Button asChild variant="outline"><Link to="/booklet">{t("home.scan.title")}</Link></Button></div></section>;
  function apply(next: ConsultationResult) {
    if (!result) return;
    setChanged(changedVaccines(result, next));
    setPatientInput(next.input);
    setPharmacyCanton(next.input.pharmacyCanton);
    setResult(next);
    setSelectedVaccines(next.refusal ? [] : selectedVaccines.filter((v) => next.verdicts.some((item) => item.vaccine === v)));
    setEditing(false);
  }
  const { requested, other } = groupVerdicts(result.verdicts);
  return <section className="mx-auto w-full max-w-[1200px] px-4 pt-6 lg:px-6">
    <h1 className="mb-4 text-[26px] font-semibold">{t("page.result")}</h1>
    <div className="sticky top-0 z-10 mb-4 border-y bg-background py-3">
      <div className="flex flex-wrap items-center justify-between gap-3"><div className="flex flex-wrap items-center gap-3">{result.input.ageYears !== null ? <span className="font-mono">{t("consult.ageShort", { age: result.input.ageYears })}</span> : result.input.birthDate && <span className="font-mono">{t("result.birthDate", { date: formatDateCH(result.input.birthDate) })}</span>}{result.input.pharmacyCanton && <span>{result.input.pharmacyCanton} · {t(`canton.${result.input.pharmacyCanton}`)}</span>}{result.input.fromBookletId && <Badge variant="outline">{t("result.fromBooklet")}</Badge>}{result.knowledgeVersion.endsWith("-mock") && <Badge variant="outline">{t("result.mock")}</Badge>}</div><Button variant="outline" onClick={() => setEditing(true)}>{t("result.changeFact")}</Button></div>
      <p className="mt-2 text-sm text-muted-foreground">{t("result.calculatedOn", { date: formatDateCH(result.referenceDate) })} · {t("result.coverageOn", { date: formatDateCH(result.coverageEvaluationDate) })} · {t("result.version")} <span className="font-mono">{result.knowledgeVersion}</span></p>
    </div>
    {result.generalWarnings.length > 0 && <ul className="mb-4 space-y-2">{result.generalWarnings.map((ref, i) => <li key={i} className="border-l-2 border-primary pl-3 text-sm text-muted-foreground">{render(ref, lang)}</li>)}</ul>}
    <ResultFollowUps result={result} onApply={apply} />
    {result.refusal ? <div role="alert" className="border-l-2 border-primary pl-3"><p>{render(result.refusal.message, lang)}</p>{result.refusal.whereToCheck && <p className="mt-2 text-muted-foreground">{render(result.refusal.whereToCheck, lang)}</p>}</div> : <>
      {result.coadministration && <section className="mb-4 border-y py-3"><h2 className="mb-2 text-base font-semibold">{t("result.together")} <span>{t(result.coadministration.allowed === null ? "answer.unknown" : result.coadministration.allowed ? "answer.yes" : "answer.no")}</span></h2><p>{render(result.coadministration.reason, lang)}</p><div className="mt-3 flex flex-wrap gap-2">{result.coadministration.citations.map((citation, i) => <CitationChip key={i} citation={citation} />)}</div></section>}
      <div className="grid grid-cols-1 items-start gap-4 min-[900px]:grid-cols-2">{requested.map((verdict) => <VerdictCard key={verdict.vaccine} verdict={verdict} changed={changed.includes(verdict.vaccine)} />)}</div>
      {other.length > 0 && <Collapsible className="mt-4 border-t"><CollapsibleTrigger asChild><Button variant="ghost" className="w-full justify-between text-primary">{t("result.otherVaccines", { count: other.length })}<ChevronDown className="size-4" aria-hidden="true" /></Button></CollapsibleTrigger><CollapsibleContent><div className="grid grid-cols-1 items-start gap-4 pt-3 min-[900px]:grid-cols-2">{other.map((verdict) => <VerdictCard key={verdict.vaccine} verdict={verdict} changed={changed.includes(verdict.vaccine)} />)}</div></CollapsibleContent></Collapsible>}
    </>}
    <div className="sticky bottom-0 z-10 mt-4 flex flex-wrap justify-end gap-2 border-t bg-background py-3"><Button variant="outline" onClick={() => { resetAll(); void navigate({ to: "/consultation" }); }}>{t("app.newConsultation")}</Button><Button disabled={result.refusal !== null || selectedVaccines.length === 0} onClick={() => { void navigate({ to: "/explain" }); }}>{t("result.explain")}</Button></div>
    {editing && <ChangeFactsSheet result={result} onApply={apply} onClose={() => setEditing(false)} />}
  </section>;
}
