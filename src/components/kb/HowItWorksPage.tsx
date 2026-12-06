import { useCallback, useEffect, useState } from "react";
import { useAppState } from "@/components/app/AppState";
import { card, pill, textBtn } from "@/components/flow/classes";
import { formatDateCH } from "@/i18n/display";
import { useT, type UiKey } from "@/i18n/ui";
import type { ChangeLogEntry, KnowledgeBase } from "@/lib/contracts";
import { getKnowledgeBase, loadKnowledge } from "@/lib/engine";
import { KbConflicts } from "./KbConflicts";
import { KbRules } from "./KbRules";
import { KbSources } from "./KbSources";
import { Section } from "./parts";

const STEPS = [1, 2, 3, 4, 5] as const;
const GUARDRAILS = [1, 2, 3, 4, 5, 6] as const;

/** The measured score of the knowledge base, or "not measured yet": never a number that is not stored. */
function TestScore({ score }: { score: KnowledgeBase["testScore"] }) {
  const t = useT();
  if (score === null) {
    return <p data-test-score="none" className="text-[16px] font-semibold">{t("how.score.notMeasured")}</p>;
  }
  return (
    <div data-test-score="measured">
      <p className="text-[16px] font-semibold">{t("how.score.passed", { passed: score.passed, total: score.total })}</p>
      {score.deFrIdentical !== null && (
        <p className="mt-1 text-[15px]">{t("how.score.deFr", { n: score.deFrIdentical, total: score.total })}</p>
      )}
      <p className="mt-1 text-[14px] text-muted-foreground">{t("how.score.runAt", { date: formatDateCH(score.runAt) })}</p>
    </div>
  );
}

function ChangeLog({ entries }: { entries: ChangeLogEntry[] }) {
  const t = useT();
  const { lang } = useAppState();
  if (entries.length === 0) return <p className="text-[15px] text-muted-foreground">{t("how.changes.none")}</p>;
  return (
    <ul className="m-0 flex list-none flex-col gap-3 p-0">
      {entries.map((entry) => (
        <li key={`${entry.version}-${entry.date}`} data-change={entry.version} className={`${card} px-5 py-4`}>
          <p className="flex flex-wrap items-baseline gap-x-3 text-[14px]">
            <span className="font-mono font-semibold">{entry.version}</span>
            <span className="tabular-nums text-muted-foreground">{formatDateCH(entry.date)}</span>
            <span className="text-muted-foreground">
              {entry.approvedBy ? t("how.changes.approvedBy", { who: entry.approvedBy }) : t("how.changes.pending")}
            </span>
          </p>
          <p className="mt-[6px] text-[15px] leading-normal">{entry.summary[lang]}</p>
        </li>
      ))}
    </ul>
  );
}

/**
 * The whole page for one knowledge base (null = not loaded yet: only the static parts are shown).
 * Display only: versions, dates, counts, rules, passages and conflicts are read from `kb` and the
 * facade; the labels come from `src/i18n/ui.ts`.
 */
export function HowItWorksView({ kb, failed = false, onRetry }: { kb: KnowledgeBase | null; failed?: boolean; onRetry?: () => void }) {
  const t = useT();
  const released = kb?.changeLog.find((entry) => entry.version === kb.knowledgeVersion)?.date ?? null;
  const missing = <span className="text-faint">{t("v3.notStated")}</span>;
  const contents: [string, UiKey][] = [
    ["how-build", "how.build.title"],
    ...(kb
      ? ([
          ["how-sources", "how.sources.title"],
          ["how-rules", "how.rules.title"],
          ["how-conflicts", "how.conflicts.title"],
          ["how-score", "how.score.title"],
          ["how-changes", "how.changes.title"],
        ] satisfies [string, UiKey][])
      : []),
    ["how-guardrails", "how.guardrails.title"],
  ];

  return (
    <div data-how className="mx-auto flex w-full max-w-[920px] flex-col gap-10 px-6 pb-10 pt-10">
      <header>
        <h1 className="m-0">{t("page.howItWorks")}</h1>
        <p className="mt-3 max-w-[720px] text-[16px] leading-normal text-muted-foreground">{t("how.lead")}</p>
        {kb && (
          <dl data-kb-meta className="mt-5 grid grid-cols-2 gap-x-6 gap-y-3 text-[14px] sm:grid-cols-4">
            <div>
              <dt className="text-[13px] text-muted-foreground">{t("how.meta.version")}</dt>
              <dd className="m-0 font-mono font-semibold">{kb.knowledgeVersion}</dd>
            </div>
            <div>
              <dt className="text-[13px] text-muted-foreground">{t("how.meta.released")}</dt>
              <dd className="m-0 font-semibold tabular-nums">{released ? formatDateCH(released) : missing}</dd>
            </div>
            <div>
              <dt className="text-[13px] text-muted-foreground">{t("how.meta.freeze")}</dt>
              <dd className="m-0 font-semibold tabular-nums">{formatDateCH(kb.dataFreezeDate)}</dd>
            </div>
            <div>
              <dt className="text-[13px] text-muted-foreground">{t("how.meta.reference")}</dt>
              <dd className="m-0 font-semibold tabular-nums">{formatDateCH(kb.defaultReferenceDate)}</dd>
            </div>
          </dl>
        )}
        <nav aria-label={t("how.contents")} className="mt-5 flex flex-wrap gap-2">
          {contents.map(([id, key]) => <a key={id} href={`#${id}`} className={`${pill} no-underline`}>{t(key)}</a>)}
        </nav>
      </header>

      <Section id="how-build" title={t("how.build.title")}>
        <ol className="m-0 flex list-none flex-col gap-3 p-0">
          {STEPS.map((n) => (
            <li key={n} className="flex gap-4">
              <span aria-hidden="true" className="flex size-7 flex-none items-center justify-center rounded-full border border-border text-[13px] font-semibold tabular-nums">{n}</span>
              <div>
                <p className="text-[16px] font-semibold">{t(`how.build.step${n}.title`)}</p>
                <p className="text-[15px] leading-normal text-muted-foreground">{t(`how.build.step${n}.text`)}</p>
              </div>
            </li>
          ))}
        </ol>
        <div className="mt-5 rounded-[12px] bg-soft px-5 py-4">
          <p className="text-[15px] font-semibold">{t("how.privacy.title")}</p>
          <p className="mt-1 text-[15px] leading-normal">{t("how.privacy.text")}</p>
        </div>
      </Section>

      {kb ? (
        <>
          <Section id="how-sources" title={t("how.sources.title")}><KbSources sources={kb.sources} /></Section>
          <Section id="how-rules" title={t("how.rules.title")}><KbRules rules={kb.rules} /></Section>
          <Section id="how-conflicts" title={t("how.conflicts.title")}><KbConflicts conflicts={kb.conflicts} sources={kb.sources} /></Section>
          <Section id="how-score" title={t("how.score.title")}><TestScore score={kb.testScore} /></Section>
          <Section id="how-changes" title={t("how.changes.title")}><ChangeLog entries={kb.changeLog} /></Section>
        </>
      ) : failed ? (
        <div role="alert" className="flex flex-wrap items-center gap-4">
          <p className="text-[15px]">{t("how.loadFailed")}</p>
          {onRetry && <button type="button" className={textBtn} onClick={onRetry}>{t("common.retry")}</button>}
        </div>
      ) : (
        <p role="status" className="text-[15px] text-muted-foreground">{t("how.loading")}</p>
      )}

      <Section id="how-guardrails" title={t("how.guardrails.title")}>
        <ol className="m-0 grid list-none gap-3 p-0 sm:grid-cols-2">
          {GUARDRAILS.map((n) => (
            <li key={n} className={`${card} px-5 py-4`}>
              <p className="text-[15px] font-semibold">{t(`how.guardrails.g${n}.title`)}</p>
              <p className="mt-1 text-[14px] leading-normal text-muted-foreground">{t(`how.guardrails.g${n}.text`)}</p>
            </li>
          ))}
        </ol>
      </Section>

      {kb && (
        <p data-kb-version className="border-t border-border pt-4 text-[13px] text-faint">
          {t("how.footer.version", { version: kb.knowledgeVersion })}
        </p>
      )}
    </div>
  );
}

/**
 * The route component. The knowledge base is a lazy chunk: the first render (server and browser alike,
 * so no hydration mismatch) shows the static parts and a loading line, then the data once it is there.
 */
export function HowItWorksPage() {
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setState("loading");
    loadKnowledge()
      .then(() => { if (active) setState("ready"); })
      .catch(() => { if (active) setState("failed"); });
    return () => { active = false; };
  }, [attempt]);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return <HowItWorksView kb={state === "ready" ? getKnowledgeBase() : null} failed={state === "failed"} onRetry={retry} />;
}
