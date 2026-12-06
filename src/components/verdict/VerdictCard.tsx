import { ChevronDown } from "lucide-react";
import { useAppState } from "@/components/app/AppState";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { formatDateCH } from "@/i18n/display";
import { useT } from "@/i18n/ui";
import { render } from "@/lib/engine";
import type { PermissionVerdict, VaccineVerdict, VerdictStatus } from "@/lib/contracts";
import { statusMeta, permissionMeta, coverageMeta } from "./meta";
import { CitationChip } from "./CitationChip";
import { ConflictBanner } from "./ConflictBanner";
import { DoctorBanner } from "./DoctorBanner";

const statusClasses: Record<VerdictStatus, string> = {
  due: "text-status-due border-status-due", up_to_date: "text-status-ok border-status-ok",
  booster_due: "text-status-booster border-status-booster", catch_up_needed: "text-status-catchup border-status-catchup",
  information_missing: "text-status-missing border-status-missing border-dashed", not_indicated: "text-status-not-indicated border-status-not-indicated",
  not_yet_due: "text-status-not-yet border-status-not-yet",
};
const permissionClasses: Record<PermissionVerdict, string> = {
  pharmacy_may_vaccinate: "text-perm-allowed border-perm-allowed", pharmacy_follow_up_only: "text-perm-followup border-perm-followup",
  doctor_needed: "text-perm-doctor border-perm-doctor", medical_order_needed: "text-perm-order border-perm-order", unknown: "text-status-missing border-status-missing",
};

export function VerdictCard({ verdict, changed }: { verdict: VaccineVerdict; changed: boolean }) {
  const t = useT();
  const { lang, selectedVaccines, setSelectedVaccines } = useAppState();
  const StatusIcon = statusMeta[verdict.status].icon;
  const PermissionIcon = permissionMeta[verdict.permission].icon;
  const CoverageIcon = coverageMeta[verdict.insuranceCoverage.status].icon;
  const selected = selectedVaccines.includes(verdict.vaccine);
  const firstReason = verdict.reasons[0];
  return <article aria-labelledby={`verdict-${verdict.vaccine}`} data-vaccine={verdict.vaccine} className={`min-w-0 rounded-md border p-4 ${changed ? "verdict-changed" : ""}`}>
    <div className="mb-3 flex flex-wrap items-start gap-2"><h2 id={`verdict-${verdict.vaccine}`} className="min-w-0 flex-1 text-base font-semibold">{t(`vaccine.${verdict.vaccine}`)}</h2>{verdict.requested && <Badge variant="outline">{t("result.requested")}</Badge>}{changed && <Badge variant="outline" className="border-primary text-primary" role="status">{t("result.changed")}</Badge>}</div>
    <div className="flex flex-col items-start gap-2">
      <Badge variant="outline" className={`max-w-full gap-2 whitespace-normal ${statusClasses[verdict.status]}`}><StatusIcon className="size-4 shrink-0" aria-hidden="true" />{t(statusMeta[verdict.status].key)}</Badge>
      <Badge variant="outline" className={`max-w-full gap-2 whitespace-normal ${permissionClasses[verdict.permission]}`}><PermissionIcon className="size-4 shrink-0" aria-hidden="true" />{t(permissionMeta[verdict.permission].key)}</Badge>
      <Popover><PopoverTrigger asChild><Button variant="outline" className="h-auto min-h-11 max-w-full justify-start gap-2 whitespace-normal py-2 text-left text-xs"><CoverageIcon className="size-4 shrink-0" aria-hidden="true" />{t(coverageMeta[verdict.insuranceCoverage.status].key)}</Button></PopoverTrigger><PopoverContent className="max-h-[70dvh] w-[min(480px,calc(100vw-32px))] overflow-y-auto" collisionPadding={16}><p className="text-sm">{render(verdict.insuranceCoverage.reason, lang)}</p>{verdict.insuranceCoverage.slCheckRequired && <p className="mt-2 text-sm font-medium">{t("result.slCheck")}</p>}<div className="mt-3 space-y-2">{verdict.insuranceCoverage.citations.map((citation, i) => <CitationChip key={i} citation={citation} />)}</div></PopoverContent></Popover>
      {verdict.unreviewedRules && <Badge variant="outline">{t("result.notReviewed")}</Badge>}
    </div>
    <div className="mt-3 space-y-3">
      {firstReason && <p>{render(firstReason, lang)}</p>}
      {verdict.nextDoseDate && <p className="font-medium">{t("result.nextDoseFrom", { date: formatDateCH(verdict.nextDoseDate) })}</p>}
      {verdict.nextDoseDateAlternatives.map((date, i) => <p key={`${date}-${i}`} className="font-mono text-sm">{t("result.nextDoseFrom", { date: formatDateCH(date) })}</p>)}
      <DoctorBanner verdict={verdict} />
      {verdict.conflicts.map((conflict) => <ConflictBanner key={conflict.conflict.id} conflict={conflict} />)}
      {verdict.whereToCheck && <p className="text-sm text-muted-foreground">{t("result.dontKnow")} {render(verdict.whereToCheck, lang)}</p>}
    </div>
    {verdict.calculation.length > 0 && <Collapsible className="mt-3 border-t"><CollapsibleTrigger asChild><Button variant="ghost" className="w-full justify-between gap-2 whitespace-normal px-0 text-left text-sm text-primary">{t("result.calculation")}<ChevronDown className="size-4 shrink-0" aria-hidden="true" /></Button></CollapsibleTrigger><CollapsibleContent><ol className="list-decimal space-y-3 pl-6 text-sm">{verdict.calculation.map((step) => <li key={step.step} value={step.step} className={step.isResult ? "border-l-2 border-primary pl-3 font-medium" : ""}><p>{render(step.text, lang)}</p>{step.outputDate && <p className="mt-1 font-mono">{formatDateCH(step.outputDate)}</p>}{step.citation && <div className="mt-2"><CitationChip citation={step.citation} /></div>}</li>)}</ol><p className="mt-3 text-xs text-muted-foreground">{t("result.calcFooter")}</p></CollapsibleContent></Collapsible>}
    <div className="mt-3 flex flex-wrap gap-2">{verdict.citations.map((citation, i) => <CitationChip key={i} citation={citation} />)}</div>
    <label className="mt-3 flex min-h-11 cursor-pointer items-center gap-3 border-t pt-2 text-sm"><Checkbox className="size-5" checked={selected} onCheckedChange={(checked) => setSelectedVaccines(checked === true ? [...selectedVaccines.filter((v) => v !== verdict.vaccine), verdict.vaccine] : selectedVaccines.filter((v) => v !== verdict.vaccine))} />{t("result.includeInSheet")}</label>
  </article>;
}
