import { useId, useState } from "react";
import { useAppState } from "@/components/app/AppState";
import { card, field, fieldLabel, textBtn } from "@/components/flow/classes";
import { citationRef, OriginalPassage } from "@/components/flow/SourceLine";
import { formatDateCH } from "@/i18n/display";
import { useT } from "@/i18n/ui";
import { CANTON_CODES, type CantonCode, type Conflict, type Source } from "@/lib/contracts";
import { passageFor, render, tableTextFor } from "@/lib/engine";
import { Tag } from "./parts";

const SEVERITY_ORDER: Record<Conflict["severity"], number> = { high: 0, medium: 1, info: 2 };

/** One conflict of the knowledge base, static: every side with its value and passage, then the policy. */
function ConflictEntry({ conflict, sources }: { conflict: Conflict; sources: Source[] }) {
  const t = useT();
  const { lang } = useAppState();
  const heading = [
    conflict.canton ? `${t(`canton.${conflict.canton}`)} (${conflict.canton})` : null,
    conflict.vaccine ? t(`vaccine.${conflict.vaccine}`) : null,
  ].filter(Boolean).join(" · ");
  return (
    <li data-conflict={conflict.id} className={`${card} px-5 py-4`}>
      <div className="mb-3 flex flex-wrap items-center gap-x-[10px] gap-y-[6px]">
        <h3 className="m-0 text-[16px]">{heading || t(`conflictType.${conflict.type}`)}</h3>
        <Tag>{t(`conflictSeverity.${conflict.severity}`)}</Tag>
        <Tag>{t(`conflictStatus.${conflict.status}`)}</Tag>
      </div>
      {heading && <p className="mb-3 text-[14px] text-muted-foreground">{t(`conflictType.${conflict.type}`)}</p>}
      <div className="grid gap-[10px] sm:grid-cols-2">
        {conflict.values.map((side, i) => {
          const passage = side.citation ? passageFor(side.citation, lang) : null;
          const source = sources.find((item) => item.id === side.sourceId);
          return (
            <div key={`${side.sourceId}-${i}`} data-side={side.sourceId} className="min-w-0 break-words rounded-[12px] bg-soft px-[14px] py-3">
              <p className="text-[13px] text-muted-foreground">{source?.title ?? side.sourceId}</p>
              <p className="text-[16px] font-semibold">{tableTextFor(side.value, lang)}</p>
              {passage ? (
                <>
                  <p lang={passage.shown.quoteLang} className="mt-1 text-[13px] text-muted-foreground">“{passage.shown.quote}”</p>
                  <p className="mt-[2px] text-[12.5px] text-faint">
                    {citationRef(passage.shown, t)} · {passage.shown.version}
                    {passage.shown.date ? ` · ${formatDateCH(passage.shown.date)}` : ""}
                  </p>
                  <OriginalPassage original={passage.original} />
                </>
              ) : (
                <p className="mt-1 text-[13px] text-muted-foreground">{t("citation.unavailable")}</p>
              )}
            </div>
          );
        })}
      </div>
      <p className="mt-3 text-[15px]">
        <span className="text-muted-foreground">{t("how.conflicts.policy")}</span>&nbsp; <span className="font-semibold">{t(`conflictPolicy.${conflict.policy}`)}</span>
      </p>
      <p className="mt-1 break-words text-[14px] text-muted-foreground">{render(conflict.whereToCheck, lang)}</p>
    </li>
  );
}

/**
 * The conflicts between sources. Entries of severity "info" (notes on the evidence of a row) are
 * folded until asked for; the others are always listed. Counts are read from the list given.
 */
export function KbConflicts({ conflicts, sources }: { conflicts: Conflict[]; sources: Source[] }) {
  const t = useT();
  const ids = useId();
  const [withInfo, setWithInfo] = useState(false);
  const [canton, setCanton] = useState<CantonCode | "all">("all");

  const cantons = CANTON_CODES.filter((code) => conflicts.some((conflict) => conflict.canton === code));
  const infoCount = conflicts.filter((conflict) => conflict.severity === "info").length;
  const shown = conflicts
    .filter((conflict) => (withInfo || conflict.severity !== "info") && (canton === "all" || conflict.canton === canton))
    .map((conflict, i) => ({ conflict, i }))
    .sort((a, b) => SEVERITY_ORDER[a.conflict.severity] - SEVERITY_ORDER[b.conflict.severity] || a.i - b.i)
    .map(({ conflict }) => conflict);

  return (
    <div>
      <p className="mb-3 text-[15px] text-muted-foreground">{t("how.conflicts.lead")}</p>
      <div className="mb-3 flex flex-wrap items-end gap-x-5 gap-y-3">
        <div className="w-full sm:w-[260px]">
          <label htmlFor={`${ids}-canton`} className={fieldLabel}>{t("how.conflicts.canton")}</label>
          <select id={`${ids}-canton`} className={field} value={canton} onChange={(event) => setCanton(event.target.value as CantonCode | "all")}>
            <option value="all">{t("how.conflicts.allCantons")}</option>
            {cantons.map((code) => <option key={code} value={code}>{t(`canton.${code}`)} ({code})</option>)}
          </select>
        </div>
        {infoCount > 0 && (
          <button type="button" className={`${textBtn} mb-[10px]`} aria-pressed={withInfo} onClick={() => setWithInfo(!withInfo)}>
            {withInfo ? t("how.conflicts.hideInfo") : t("how.conflicts.showInfo", { n: infoCount })}
          </button>
        )}
      </div>
      <p role="status" data-conflict-count className="mb-3 text-[14px] text-muted-foreground">
        {t("how.conflicts.count", { n: shown.length, total: conflicts.length })}
      </p>
      {shown.length === 0 ? (
        <p className="text-[15px] text-muted-foreground">{t("how.conflicts.none")}</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {shown.map((conflict) => <ConflictEntry key={conflict.id} conflict={conflict} sources={sources} />)}
        </ul>
      )}
    </div>
  );
}
