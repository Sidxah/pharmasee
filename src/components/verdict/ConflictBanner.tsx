import { AlertTriangle, ChevronDown } from "lucide-react";
import { useAppState } from "@/components/app/AppState";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { useT } from "@/i18n/ui";
import { render } from "@/lib/engine";
import type { AppliedConflict } from "@/lib/contracts";
import { CitationChip } from "./CitationChip";

export function ConflictBanner({ conflict: appliedConflict }: { conflict: AppliedConflict }) {
  const t = useT();
  const { lang } = useAppState();
  const { conflict, applied, impactsThisPatient } = appliedConflict;
  const body = <div className="space-y-3 pt-3">
    <div className="grid grid-cols-2 gap-3">{conflict.values.map((entry, i) => <div key={`${entry.sourceId}-${i}`} className="min-w-0 space-y-2 break-words border-l pl-3"><p className="font-mono text-xs text-muted-foreground">{entry.sourceId}</p><p className="text-sm font-medium">{entry.value}</p>{entry.citation ? <CitationChip citation={entry.citation} /> : <p className="text-xs text-muted-foreground">{t("citation.unavailable")}</p>}</div>)}</div>
    <p className="text-sm"><span className="font-semibold">{t("result.applied")}</span> {render(applied, lang)} · <span className="text-conflict">{t(`policy.${conflict.policy}`)}</span></p>
    <p className="text-sm"><span className="font-semibold">{t("result.whereToCheck")}</span> {render(conflict.whereToCheck, lang)}</p>
  </div>;
  return <div className="border-l-2 border-conflict pl-3" data-conflict={conflict.id}>
    {impactsThisPatient ? <><h3 className="flex items-center gap-2 text-sm font-semibold text-conflict"><AlertTriangle className="size-4 shrink-0" aria-hidden="true" />{t("result.sourcesDisagree")}</h3>{body}</> : <Collapsible><CollapsibleTrigger asChild><Button variant="ghost" className="h-auto min-h-11 w-full justify-start gap-2 whitespace-normal px-0 text-left text-sm text-conflict"><AlertTriangle className="size-4 shrink-0" aria-hidden="true" /><span className="min-w-0 flex-1">{t("result.noImpact")}</span><ChevronDown className="size-4 shrink-0" aria-hidden="true" /></Button></CollapsibleTrigger><CollapsibleContent>{body}</CollapsibleContent></Collapsible>}
  </div>;
}
