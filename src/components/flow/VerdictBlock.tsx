import { useState } from "react";
import { useAppState } from "@/components/app/AppState";
import { coverageMeta, permissionMeta, statusMeta } from "@/components/verdict/meta";
import { useT } from "@/i18n/ui";
import type { FollowUpQuestion, VaccineVerdict } from "@/lib/contracts";
import { render } from "@/lib/engine";
import { CalculationSteps } from "./CalculationSteps";
import { ConflictSides } from "./ConflictSides";
import { pill, rowLabel, textBtn } from "./classes";
import { SourceList } from "./SourceLine";

/** Coloured dot + "pharmacy may vaccinate / doctor needed / …": the engine's permission code, never a UI decision. */
export function WhereLabel({ verdict, strong = true }: { verdict: VaccineVerdict; strong?: boolean }) {
  const t = useT();
  const meta = permissionMeta[verdict.permission];
  return (
    <span data-permission={verdict.permission} className="flex items-center gap-2" style={{ color: `var(${meta.token})` }}>
      <span aria-hidden="true" className="size-[7px] flex-none rounded-full bg-current" />
      <span className={strong ? "font-semibold" : "font-medium"}>{t(meta.key)}</span>
    </span>
  );
}

interface Props {
  verdict: VaccineVerdict;
  /** `ConsultationResult.followUps`: used to name the open questions listed in `verdict.followUpIds`. */
  followUps: FollowUpQuestion[];
  /** True when the card does not come from reviewed rule rows (example data). */
  example?: boolean;
  /** "detail" = inside the status list: the row above already shows name, status and where. */
  variant?: "full" | "detail";
}

/** One vaccine: Due? · Where · Why · Covered? · Sources disagree · Where to check · Source · Show calculation. */
export function VerdictBlock({ verdict, followUps, example = false, variant = "full" }: Props) {
  const t = useT();
  const { lang } = useAppState();
  const [calcOpen, setCalcOpen] = useState(false);
  const [quietOpen, setQuietOpen] = useState(false);
  const full = variant === "full";
  const impacting = verdict.conflicts.filter((item) => item.impactsThisPatient);
  const quiet = verdict.conflicts.filter((item) => !item.impactsThisPatient);
  const checks = [verdict.whereToCheck, ...impacting.map((item) => item.conflict.whereToCheck)]
    .filter((ref) => ref !== null)
    .map((ref) => render(ref, lang))
    .filter((text, i, all) => all.indexOf(text) === i);
  const open = verdict.followUpIds
    .map((id) => followUps.find((question) => question.id === id))
    .filter((question) => question !== undefined);

  return (
    <div data-verdict={verdict.vaccine}>
      {full && (
        <div className="mb-4 flex items-baseline gap-3">
          <h2 className="m-0 font-heading text-[20px] font-medium">{t(`vaccine.${verdict.vaccine}`)}</h2>
          {verdict.unreviewedRules && <span className="text-[12.5px] text-faint">{t("result.notReviewed")}</span>}
          {example && <span className="text-[12.5px] text-faint">{t("v3.example")}</span>}
        </div>
      )}
      <div className="grid grid-cols-[136px_minmax(0,1fr)] gap-x-4 gap-y-[14px] text-[16px]">
        {full && (
          <>
            <span className={rowLabel}>{t("v3.due")}</span>
            <div className="min-w-0"><p data-status={verdict.status} className="font-semibold">{t(statusMeta[verdict.status].key)}</p></div>
          </>
        )}
        {(full || verdict.doctorReasons.length > 0) && (
          <>
            <span className={rowLabel}>{t("v3.where")}</span>
            <div className="min-w-0">
              <WhereLabel verdict={verdict} />
              {verdict.doctorReasons.map((item, i) => (
                <p key={i} className="mt-1 text-[15px] text-muted-foreground">{render(item.reason, lang)}</p>
              ))}
            </div>
          </>
        )}
        <span className={rowLabel}>{t("v3.why")}</span>
        <div className="min-w-0">
          {verdict.reasons.map((reason, i) => <p key={i} className="mb-[2px]">{render(reason, lang)}</p>)}
        </div>
        <span className={rowLabel}>{t("v3.covered")}</span>
        <div className="min-w-0">
          <p data-coverage={verdict.insuranceCoverage.status}>{t(coverageMeta[verdict.insuranceCoverage.status].key)}</p>
          <p className="text-[15px] text-muted-foreground">{render(verdict.insuranceCoverage.reason, lang)}</p>
        </div>
        {(impacting.length > 0 || quiet.length > 0) && (
          <>
            <span className={rowLabel}>{t("v3.disagree")}</span>
            <div className="flex min-w-0 flex-col gap-3">
              {impacting.map((item) => <ConflictSides key={item.conflict.id} conflict={item} />)}
              {quiet.length > 0 && (
                <div>
                  <button type="button" className={textBtn} aria-expanded={quietOpen} onClick={() => setQuietOpen(!quietOpen)}>
                    {t("result.noImpact")}
                  </button>
                  {quietOpen && (
                    <div className="mt-3 flex flex-col gap-3">
                      {quiet.map((item) => <ConflictSides key={item.conflict.id} conflict={item} />)}
                    </div>
                  )}
                </div>
              )}
            </div>
          </>
        )}
        {checks.length > 0 && (
          <>
            <span className={rowLabel}>{t("v3.whereToCheck")}</span>
            <div className="min-w-0 break-words">{checks.map((text) => <p key={text}>{text}</p>)}</div>
          </>
        )}
        <span className={rowLabel}>{t("v3.source")}</span>
        <div className="min-w-0"><SourceList citations={verdict.citations} /></div>
      </div>
      {verdict.calculation.length > 0 && (
        <div className="ml-[152px] mt-[14px]">
          <button type="button" className={pill} aria-expanded={calcOpen} onClick={() => setCalcOpen(!calcOpen)}>
            {calcOpen ? t("v3.hideCalc") : t("result.calculation")}
          </button>
          {calcOpen && <div className="mt-3"><CalculationSteps steps={verdict.calculation} /></div>}
        </div>
      )}
      {!full && verdict.unreviewedRules && (
        <p className="ml-[152px] mt-[14px] text-[12.5px] text-faint">{t("result.notReviewed")}</p>
      )}
      {open.length > 0 && (
        <p data-open-questions className="ml-[152px] mt-[14px] text-[14px] text-muted-foreground">
          {open.length === 1 ? t("v3.moreQuestion1") : t("v3.moreQuestions", { n: open.length })}{" "}
          {open.map((question) => render(question.question, lang)).join(" ")}
        </p>
      )}
    </div>
  );
}
