import { BookOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { formatDateCH } from "@/i18n/display";
import { useAppState } from "@/components/app/AppState";
import { useT } from "@/i18n/ui";
import type { Citation } from "@/lib/contracts";
import { passageFor } from "@/lib/engine";

/** The passage in the language of the screen; the stored passage stays below it, labelled with its language. */
export function CitationChip({ citation: stored }: { citation: Citation }) {
  const t = useT();
  const { lang } = useAppState();
  const { shown: citation, original } = passageFor(stored, lang);
  const location = [citation.page !== null ? t("citation.page", { page: citation.page }) : null,
    citation.section ? t("citation.section", { section: citation.section }) : null,
    citation.provenance?.sheet, citation.provenance?.row != null ? t("citation.row", { row: citation.provenance.row }) : null].filter(Boolean).join(" · ");
  return <Popover><PopoverTrigger asChild><Button variant="outline" className="h-auto min-h-11 max-w-full justify-start gap-2 whitespace-normal py-2 text-left text-xs"><BookOpen className="size-4 shrink-0" aria-hidden="true" /><span className="min-w-0 break-words">{citation.title}{citation.date && <> · <span className="font-mono">{formatDateCH(citation.date)}</span></>}</span></Button></PopoverTrigger>
    <PopoverContent aria-label={citation.title} className="max-h-[70dvh] w-[min(480px,calc(100vw-32px))] overflow-y-auto break-words" collisionPadding={16}>
      <h3 className="mb-3 font-semibold">{citation.title}</h3>
      <dl className="space-y-2 text-sm"><div><dt className="text-muted-foreground">{t("citation.version")}</dt><dd>{citation.version}</dd></div>{citation.date && <div><dt className="text-muted-foreground">{t("citation.date")}</dt><dd className="font-mono">{formatDateCH(citation.date)}</dd></div>}{location && <div><dt className="text-muted-foreground">{t("citation.location")}</dt><dd>{location}</dd></div>}</dl>
      {!original && <p className="mt-3 text-xs text-muted-foreground">{t("citation.original", { lang: citation.quoteLang.toUpperCase() })}</p>}
      <blockquote lang={citation.quoteLang} className="mt-2 whitespace-pre-wrap border-l-2 pl-3 text-sm">{citation.quote}</blockquote>
      {original && <>
        <p className="mt-3 text-xs text-muted-foreground">{t("citation.original", { lang: original.quoteLang.toUpperCase() })}</p>
        <blockquote lang={original.quoteLang} className="mt-2 whitespace-pre-wrap border-l-2 pl-3 text-sm text-muted-foreground">{original.quote}</blockquote>
      </>}
      {citation.url !== null && <Button asChild variant="link" className="mt-3 h-auto min-h-11 whitespace-normal px-0"><a href={citation.url} target="_blank" rel="noopener noreferrer">{t("citation.open")}</a></Button>}
    </PopoverContent></Popover>;
}
