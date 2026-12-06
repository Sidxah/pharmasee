import { useState } from "react";
import { useAppState } from "@/components/app/AppState";
import { formatDateCH } from "@/i18n/display";
import { useT } from "@/i18n/ui";
import type { Citation } from "@/lib/contracts";
import { passageFor } from "@/lib/engine";
import { textBtn } from "./classes";

type T = ReturnType<typeof useT>;

/** "Title · Page 7 · Fussnote 13" or "Title · Rules · Row 103": where the passage is, as stored in the citation. */
export function citationRef(citation: Citation, t: T): string {
  return [
    citation.title,
    citation.page !== null ? t("citation.page", { page: citation.page }) : null,
    citation.section,
    citation.provenance?.sheet,
    citation.provenance?.row != null ? t("citation.row", { row: citation.provenance.row }) : null,
  ].filter(Boolean).join(" · ");
}

/**
 * The stored passage (checked word for word by the pipeline), one click away whenever the screen shows
 * the passage in another language. Nothing is rendered when the screen already shows the stored one.
 */
export function OriginalPassage({ original }: { original: Citation | null }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  if (!original) return null;
  return (
    <div data-original={original.docId} className="mt-[6px]">
      <button
        type="button"
        className="v3-ctl cursor-pointer border-0 bg-transparent p-0 text-[12.5px] text-faint underline decoration-faint underline-offset-[3px]"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {t("citation.originalText", { lang: original.quoteLang.toUpperCase() })}
      </button>
      {open && (
        <div className="mt-1">
          <p lang={original.quoteLang} className="text-[13px] leading-normal text-muted-foreground">“{original.quote}”</p>
          <p className="mt-[2px] text-[12.5px] text-faint">
            {citationRef(original, t)} · {original.version}{original.date ? ` · ${formatDateCH(original.date)}` : ""}
          </p>
        </div>
      )}
    </div>
  );
}

/** The passage in the language of the screen, then document, version and date: always visible, never behind a click. */
export function SourceLine({ citation }: { citation: Citation }) {
  const t = useT();
  const { lang } = useAppState();
  const { shown, original } = passageFor(citation, lang);
  const missing = <span className="text-muted-foreground">{t("v3.notStated")}</span>;
  return (
    <div data-source={citation.docId} className="mb-3 border-l-2 border-border py-px pl-[14px]">
      <p lang={shown.quoteLang} className="text-[15px] leading-normal">“{shown.quote}”</p>
      <div className="mt-[6px] flex flex-wrap gap-x-[22px] gap-y-[2px] text-[13px] text-foreground">
        <span><span className="text-faint">{t("v3.document")}</span>&nbsp; {citationRef(shown, t)}</span>
        <span><span className="text-faint">{t("citation.version")}</span>&nbsp; {shown.version || missing}</span>
        <span><span className="text-faint">{t("citation.date")}</span>&nbsp; {shown.date ? formatDateCH(shown.date) : missing}</span>
      </div>
      <OriginalPassage original={original} />
    </div>
  );
}

function sameSource(a: Citation, b: Citation): boolean {
  return a.docId === b.docId && a.page === b.page && a.section === b.section && a.quote === b.quote
    && a.provenance?.row === b.provenance?.row;
}

/** First source shown; the others open in place. A passage listed twice is shown once. */
export function SourceList({ citations }: { citations: Citation[] }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const unique = citations.filter((c, i) => citations.findIndex((other) => sameSource(other, c)) === i);
  if (unique.length === 0) return <p className="text-[15px] text-muted-foreground">{t("citation.unavailable")}</p>;
  const shown = open ? unique : unique.slice(0, 1);
  return (
    <div>
      {shown.map((citation, i) => <SourceLine key={i} citation={citation} />)}
      {unique.length > 1 && (
        <button type="button" className={textBtn} aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? t("v3.showLess") : t("v3.showSources", { n: unique.length })}
        </button>
      )}
    </div>
  );
}
