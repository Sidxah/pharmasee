import { useCallback, useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAppState } from "@/components/app/AppState";
import { useT, type UiKey } from "@/i18n/ui";

/**
 * Local service of the knowledge-base agent (`bun run kb:agent`, pipeline/navkb/agent.py), listening on
 * this computer only. The page shows what the agent answers; it never decides whether a rule changed.
 * For a changed PDF a language model proposes rule rows (D38); the agent's validator has already checked
 * each one, and the page only shows the result: the files that were updated, the proposed rule changes,
 * what a human must re-read, and the signature that applies a proposal. It is written for a pharmacist:
 * vaccine and document names instead of rule ids and file codes, no model, token or version details.
 */
export const AGENT_URL = "http://127.0.0.1:8766";

type FileStatus = "unchanged" | "modified" | "missing" | "new";
export type Verdict = "unchanged" | "no_rule_change" | "proposal" | "review_needed";

export interface AgentFile {
  file: string;
  sourceId: string | null;
  kind: "pdf" | "table" | "metadata";
  status: FileStatus;
  sha256: string | null;
  knownSha256: string | null;
  citedBy: number;
}

interface GoldTests {
  passed: number;
  total: number;
  safetyErrors: number;
  safetyDetails: string[];
}

export interface AgentProposal {
  id: string;
  permissions: { key: string; labelBefore: string | null; labelAfter: string | null }[];
  conflictsAdded: string[];
  conflictsRemoved: string[];
  rules: string[];
  testsBefore: GoldTests;
  testsAfter: GoldTests;
  /** Each change on its own: a human accepts or rejects it (D38). */
  items?: AgentItem[] | undefined;
}

export interface ItemSource {
  docId: string | null;
  title: string | null;
  url: string | null;
  version: string | null;
}

interface ItemBase {
  id: string;
  sourceIds: string[];
  /** The reference cases with this change alone (null: tested with the whole selection when applied). */
  tests?: GoldTests | null | undefined;
}

export interface PermissionItem extends ItemBase {
  kind: "permission";
  key: string;
  labelBefore: string | null;
  labelAfter: string | null;
  minAgeBefore?: string | number | null | undefined;
  minAgeAfter?: string | number | null | undefined;
  source: ItemSource & { row: number | null; rowSources: ItemSource[]; rowDate: string | null };
}

export interface RuleItem extends ItemBase {
  kind: "rule";
  ruleId: string;
  action: "modify" | "add" | "retire";
  reason: AgentReason;
  quotesBefore: AgentQuote[];
  quotesAfter: AgentQuote[];
  sources: ItemSource[];
}

export type AgentItem = PermissionItem | RuleItem;

type Params = Record<string, unknown> | null;

export interface AgentQuote {
  docId: string | null;
  page: number | null;
  quote: string | null;
}

/** The model's one-line reason, in German and French (a plain string from an older agent serves both). */
export type AgentReason = string | { de: string; fr: string };

export interface AgentChange {
  action: "keep" | "modify" | "retire" | "add" | "review";
  ruleId: string;
  reason: AgentReason;
  accepted: boolean;
  messages: string[];
  before?: Params | undefined;
  after?: Params | undefined;
  quotesBefore?: AgentQuote[] | undefined;
  quotesAfter?: AgentQuote[] | undefined;
}

export interface AgentImpact {
  file: string;
  ruleId: string;
  page: number | null;
  quote: string;
  reason: AgentReason;
  verified: boolean;
}

export interface AgentLlm {
  model: string;
  calls: number;
  seconds: number;
  tokens: number;
}

export interface AgentScan {
  knowledgeVersion: string;
  files: AgentFile[];
  llmModel?: string | null | undefined;
}

export interface AgentCheck extends AgentScan {
  verdict: Verdict;
  newFiles: string[];
  changedPages: Record<string, number[]>;
  rulesOnChangedPages: string[];
  issues: { id: string; check: string; message: string }[];
  proposal: AgentProposal | null;
  changes?: AgentChange[];
  impacts?: AgentImpact[];
  llm?: AgentLlm | null;
  llmError?: string | null;
  seconds: number;
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

class AgentReplyError extends Error {}

async function call<T>(fetchImpl: FetchLike, path: string, body?: unknown): Promise<T> {
  const init =
    body === undefined
      ? undefined
      : {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        };
  const response = await fetchImpl(`${AGENT_URL}${path}`, init);
  const data = (await response.json()) as T & { error?: string };
  if (!response.ok) throw new AgentReplyError(data.error ?? String(response.status));
  return data;
}

type State =
  | { kind: "idle" }
  | { kind: "checking" }
  | { kind: "offline" }
  | { kind: "error"; message: string }
  | { kind: "done"; result: AgentCheck };

/** Rule id prefix -> the vaccine it is about (same ids as the rest of the app). */
const VACCINE_OF_PREFIX: Record<string, string> = {
  COV: "covid19",
  DTP: "dtp_booster",
  FLU: "influenza",
  MEN: "meningococcal",
  PNC: "pneumococcal",
  RSV: "rsv",
  TBE: "tbe",
  ZOS: "zoster",
};

/** Rule id prefix -> topic of the rules that are not about one vaccine. */
const TOPIC_OF_PREFIX: Record<string, UiKey> = {
  COADMIN: "kbAgent.topic.coadmin",
  MO: "kbAgent.topic.medicalOrder",
  OKP: "kbAgent.topic.coverage",
  PP: "kbAgent.topic.pharmacy",
};

const PERMISSION_LABELS: Record<string, UiKey> = {
  Allowed: "kbAgent.perm.allowed",
  "Not in cantonal list": "kbAgent.perm.notListed",
  "Follow-up doses only": "kbAgent.perm.followUp",
};

type T = ReturnType<typeof useT>;

/** What a rule is about, in words a pharmacist reads: "Zona (herpès zoster)", "Ordonnance médicale". */
function topic(t: T, ruleId: string): string {
  const prefix = ruleId.split(".")[0] ?? "";
  const vaccine = VACCINE_OF_PREFIX[prefix];
  if (vaccine) return t(`vaccine.${vaccine}` as UiKey);
  const key = TOPIC_OF_PREFIX[prefix];
  return key ? t(key) : ruleId;
}

function canton(t: T, code: string): string {
  const key = `canton.${code}` as UiKey;
  try {
    return t(key);
  } catch {
    return code;
  }
}

/** A cantonal row key "NE|pneumococcal" read as "Neuchâtel · Pneumocoques". */
function permissionTitle(t: T, key: string): string {
  const [code = "", vaccine = ""] = key.split("|");
  const name = VACCINE_OF_PREFIX[vaccine.toUpperCase()] ?? vaccine;
  let vaccineLabel: string;
  try {
    vaccineLabel = t(`vaccine.${name}` as UiKey);
  } catch {
    vaccineLabel = vaccine;
  }
  return `${canton(t, code)} · ${vaccineLabel}`;
}

function permissionLabel(t: T, label: string | null): string | null {
  if (label === null) return null;
  const key = PERMISSION_LABELS[label];
  return key ? t(key) : label;
}

/** "01_Official_documents/BAG_Schweizerischer_Impfplan_2026_DE.pdf" -> "BAG Schweizerischer Impfplan 2026 DE". */
function documentName(file: string): string {
  return (file.split("/").pop() ?? file).replace(/\.[a-z0-9]+$/i, "").replace(/_/g, " ");
}

function reasonText(reason: AgentReason, lang: "de" | "fr"): string {
  return typeof reason === "string" ? reason : reason[lang] || reason.de || reason.fr || "";
}

/** Document names by source id (D01 -> its file name), so quotes cite a document, not a code. */
function documentsById(files: AgentFile[]): Record<string, string> {
  return Object.fromEntries(
    files.filter((f) => f.sourceId).map((f) => [f.sourceId as string, documentName(f.file)]),
  );
}

const statusVariant: Record<FileStatus, "outline" | "secondary" | "destructive" | "default"> = {
  unchanged: "outline",
  modified: "default",
  missing: "destructive",
  new: "secondary",
};

/** Left accent of the verdict: green when nothing is to do, brick when a human must act. */
const verdictAccent: Record<Verdict, string> = {
  unchanged: "border-status-ok",
  no_rule_change: "border-status-ok",
  proposal: "border-foreground",
  review_needed: "border-conflict",
};

export function KbAgentPanel({ fetchImpl = fetch }: { fetchImpl?: FetchLike }) {
  const t = useT();
  const [scan, setScan] = useState<AgentScan | null>(null);
  const [state, setState] = useState<State>({ kind: "idle" });
  const [approver, setApprover] = useState("");
  const [applied, setApplied] = useState(false);

  const fail = useCallback((error: unknown) => {
    setState(
      error instanceof AgentReplyError
        ? { kind: "error", message: error.message }
        : { kind: "offline" },
    );
  }, []);

  const refresh = useCallback(() => {
    call<AgentScan>(fetchImpl, "/scan").then(setScan, fail);
  }, [fetchImpl, fail]);

  useEffect(refresh, [refresh]);

  async function runCheck() {
    setState({ kind: "checking" });
    setApplied(false);
    try {
      const result = await call<AgentCheck>(fetchImpl, "/check", {});
      setScan(result);
      setState({ kind: "done", result });
    } catch (error) {
      fail(error);
    }
  }

  async function applyProposal(id: string, accepted: string[]) {
    try {
      await call<{ version: string }>(fetchImpl, "/apply", { id, by: approver.trim(), accepted });
      setApplied(true);
      setState({ kind: "idle" });
      refresh();
    } catch (error) {
      fail(error);
    }
  }

  return (
    <section className="mx-auto w-full max-w-[960px] px-4 py-6 lg:px-6">
      <h1 className="text-[26px] font-semibold leading-tight">{t("page.kbAgent")}</h1>
      <p className="mt-2 max-w-[760px] text-muted-foreground">{t("kbAgent.intro")}</p>

      <Button className="mt-4" onClick={runCheck} disabled={state.kind === "checking"}>
        {state.kind === "checking" ? t("kbAgent.checking") : t("kbAgent.check")}
      </Button>

      {state.kind === "offline" && (
        <p role="alert" className="mt-4 border-l-2 border-conflict pl-3 font-medium">
          {t("kbAgent.offline")}
        </p>
      )}
      {state.kind === "error" && (
        <p role="alert" className="mt-4 border-l-2 border-conflict pl-3 font-medium">
          {t("kbAgent.error", { message: state.message })}
        </p>
      )}
      {applied && (
        <p role="status" className="mt-4 border-l-2 border-status-ok pl-3 font-medium">
          {t("kbAgent.applied")}
        </p>
      )}

      {state.kind === "done" ? (
        <Result
          result={state.result}
          approver={approver}
          onApprover={setApprover}
          onApply={applyProposal}
        />
      ) : (
        scan && <UpdatedFiles files={scan.files} changedPages={{}} />
      )}
    </section>
  );
}

type Decision = "accept" | "reject";

/** A change with a safety error on the reference cases cannot be accepted. */
function isBlocked(item: AgentItem): boolean {
  return (item.tests?.safetyErrors ?? 0) > 0;
}

function Result({
  result,
  approver,
  onApprover,
  onApply,
}: {
  result: AgentCheck;
  approver: string;
  onApprover: (name: string) => void;
  onApply: (id: string, accepted: string[]) => void;
}) {
  const t = useT();
  const [decisions, setDecisions] = useState<Record<string, Decision>>({});
  const kept = (result.changes ?? []).filter((c) => c.action === "keep").length;
  const documents = documentsById(result.files);
  const items = result.proposal?.items ?? [];
  const decide = (id: string, decision: Decision) =>
    setDecisions((previous) => ({ ...previous, [id]: decision }));
  return (
    <div className="mt-6 space-y-6" data-verdict={result.verdict}>
      <p className={`border-l-2 pl-3 font-medium ${verdictAccent[result.verdict]}`}>
        {t(`kbAgent.verdict.${result.verdict}` as UiKey)}
      </p>

      <UpdatedFiles files={result.files} changedPages={result.changedPages} />

      {items.length > 0 && (
        <div>
          <h2 className="text-lg font-semibold">{t("kbAgent.suggestions")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t("kbAgent.decideEach")}</p>
          <div className="mt-3 space-y-3">
            {items.map((item) => (
              <ItemCard
                key={item.id}
                item={item}
                documents={documents}
                decision={decisions[item.id]}
                onDecide={(decision) => decide(item.id, decision)}
              />
            ))}
          </div>
          {kept > 0 && (
            <p className="mt-3 text-xs text-muted-foreground">{t("kbAgent.kept", { n: kept })}</p>
          )}
        </div>
      )}

      <ToReview result={result} />

      {result.proposal && items.length > 0 && (
        <Signature
          proposalId={result.proposal.id}
          items={items}
          decisions={decisions}
          approver={approver}
          onApprover={onApprover}
          onApply={onApply}
        />
      )}
    </div>
  );
}

/** One change, decided on its own: what changes, its source, its check on the reference cases, accept or reject. */
function ItemCard({
  item,
  documents,
  decision,
  onDecide,
}: {
  item: AgentItem;
  documents: Record<string, string>;
  decision: Decision | undefined;
  onDecide: (decision: Decision) => void;
}) {
  const t = useT();
  const blocked = isBlocked(item);
  const title = item.kind === "permission" ? permissionTitle(t, item.key) : topic(t, item.ruleId);
  return (
    <article
      className={`rounded-xl border p-4 ${decision === "reject" ? "opacity-70" : ""}`}
      data-testid="kb-suggestion"
      data-decision={decision ?? "none"}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{title}</span>
        {item.kind === "rule" && <Badge>{t(`kbAgent.action.${item.action}` as UiKey)}</Badge>}
      </div>
      {item.kind === "permission" ? (
        <PermissionChange item={item} />
      ) : (
        <RuleChange item={item} documents={documents} />
      )}
      <ItemSource item={item} />
      {item.tests && (
        <p
          className={`mt-3 text-xs ${blocked ? "font-medium text-conflict" : "text-muted-foreground"}`}
        >
          {blocked
            ? t("kbAgent.itemBlocked", { n: item.tests.safetyErrors })
            : t("kbAgent.itemTests", { passed: item.tests.passed, total: item.tests.total })}
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label={title}>
        <Button
          size="sm"
          variant={decision === "accept" ? "default" : "outline"}
          aria-pressed={decision === "accept"}
          disabled={blocked}
          onClick={() => onDecide("accept")}
        >
          {t("kbAgent.accept")}
        </Button>
        <Button
          size="sm"
          variant={decision === "reject" ? "default" : "outline"}
          aria-pressed={decision === "reject"}
          onClick={() => onDecide("reject")}
        >
          {t("kbAgent.reject")}
        </Button>
      </div>
    </article>
  );
}

function PermissionChange({ item }: { item: PermissionItem }) {
  const t = useT();
  const age = (value: string | number | null | undefined) =>
    value === null || value === undefined || value === ""
      ? ""
      : ` (${t("kbAgent.minAge", { age: value })})`;
  return (
    <p className="mt-2 text-sm">
      <span className="text-muted-foreground line-through">
        {permissionLabel(t, item.labelBefore) ?? "—"}
        {age(item.minAgeBefore)}
      </span>
      {" → "}
      <span className="font-medium">
        {permissionLabel(t, item.labelAfter) ?? "—"}
        {age(item.minAgeAfter)}
      </span>
    </p>
  );
}

/** A rule change: the model's summary and the quotes that prove it
 * (current text struck through, new text found verbatim in the new document). */
function RuleChange({ item, documents }: { item: RuleItem; documents: Record<string, string> }) {
  const t = useT();
  const { lang } = useAppState();
  const removed = item.quotesBefore.filter(
    (q) => !item.quotesAfter.some((a) => a.quote === q.quote),
  );
  const added = item.quotesAfter.filter((q) => !item.quotesBefore.some((b) => b.quote === q.quote));
  const reason = reasonText(item.reason, lang);
  const where = (q: AgentQuote) => ({
    doc: (q.docId && documents[q.docId]) ?? q.docId ?? "?",
    page: q.page ?? "?",
  });
  return (
    <>
      {reason && (
        <p className="mt-2 text-sm">
          <span className="text-muted-foreground">{t("kbAgent.reasonLabel")} </span>
          {reason}
        </p>
      )}
      {(removed.length > 0 || added.length > 0) && (
        <div className="mt-3 space-y-2 text-sm">
          {removed.map((q) => (
            <figure key={`old-${q.quote}`} className="border-l-2 border-conflict pl-3">
              <figcaption className="text-xs text-muted-foreground">
                {t("kbAgent.quoteOld", where(q))}
              </figcaption>
              <blockquote className="text-muted-foreground line-through">{q.quote}</blockquote>
            </figure>
          ))}
          {added.map((q) => (
            <figure key={`new-${q.quote}`} className="border-l-2 border-status-ok pl-3">
              <figcaption className="text-xs text-muted-foreground">
                {t("kbAgent.quoteNew", where(q))}
              </figcaption>
              <blockquote>{q.quote}</blockquote>
            </figure>
          ))}
        </div>
      )}
    </>
  );
}

function SourceLink({ source }: { source: ItemSource }) {
  const name = source.title ?? source.docId ?? "?";
  const version = source.version ? ` (${source.version})` : "";
  return source.url ? (
    <a href={source.url} target="_blank" rel="noreferrer" className="underline underline-offset-2">
      {name}
      {version}
    </a>
  ) : (
    <span>
      {name}
      {version}
    </span>
  );
}

/** Where the change comes from: the documents and pages of a rule, or the table row and what it cites. */
function ItemSource({ item }: { item: AgentItem }) {
  const t = useT();
  if (item.kind === "permission") {
    const { source } = item;
    return (
      <div
        className="mt-3 border-t pt-2 text-xs text-muted-foreground"
        data-testid="kb-item-source"
      >
        <p>
          {t("kbAgent.sourceLabel")} <SourceLink source={source} />
          {source.row ? `, ${t("kbAgent.tableRow", { row: source.row })}` : ""}
        </p>
        {source.rowSources.length > 0 && (
          <p className="mt-0.5">
            {t("kbAgent.rowCites")}{" "}
            {source.rowSources.map((s, i) => (
              <span key={`${s.docId}-${i}`}>
                {i > 0 && ", "}
                <SourceLink source={s} />
              </span>
            ))}
            {source.rowDate ? ` · ${source.rowDate}` : ""}
          </p>
        )}
      </div>
    );
  }
  const pages = (docId: string | null) =>
    [...new Set(item.quotesAfter.filter((q) => q.docId === docId).map((q) => q.page))]
      .filter((p) => p !== null)
      .join(", ");
  return (
    <div className="mt-3 border-t pt-2 text-xs text-muted-foreground" data-testid="kb-item-source">
      {item.sources.map((source, i) => (
        <p key={`${source.docId}-${i}`}>
          {t("kbAgent.sourceLabel")} <SourceLink source={source} />
          {pages(source.docId)
            ? `, ${t("kbAgent.pagesShort", { pages: pages(source.docId) })}`
            : ""}
        </p>
      ))}
    </div>
  );
}

/** Only the documents that changed (or are new or missing), by name, with their changed pages. */
function UpdatedFiles({
  files,
  changedPages,
}: {
  files: AgentFile[];
  changedPages: Record<string, number[]>;
}) {
  const t = useT();
  const updated = files.filter((file) => file.status !== "unchanged");
  if (updated.length === 0) {
    return (
      <div className="mt-4 text-sm text-muted-foreground">
        <p>{t("kbAgent.tracked")}</p>
        <ul className="mt-1 list-disc pl-5">
          {files.map((file) => (
            <li key={file.file}>{documentName(file.file)}</li>
          ))}
        </ul>
      </div>
    );
  }
  return (
    <div className="mt-4">
      <h2 className="text-lg font-semibold">{t("kbAgent.updatedFiles")}</h2>
      <ul className="mt-2 divide-y rounded-xl border">
        {updated.map((file) => {
          const pages = file.sourceId ? changedPages[file.sourceId] : undefined;
          return (
            <li key={file.file} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5">
              <Badge variant={statusVariant[file.status]}>
                {t(`kbAgent.status.${file.status}` as UiKey)}
              </Badge>
              <span className="text-sm">{documentName(file.file)}</span>
              {pages && pages.length > 0 && (
                <span className="text-xs text-muted-foreground">
                  {t("kbAgent.pages", { pages: pages.join(", ") })}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** What a human must read: proposals the check rejected, "review" answers, recommendations on changed
 * pages without an automatic reading, passages no longer found, and what a new document would change. */
function ToReview({ result }: { result: AgentCheck }) {
  const t = useT();
  const { lang } = useAppState();
  const changes = (result.changes ?? []).filter(
    (c) => c.action === "review" || (!c.accepted && c.action !== "keep"),
  );
  const verified = (result.impacts ?? []).filter((impact) => impact.verified);
  const onPages = result.llm ? [] : result.rulesOnChangedPages;
  const unique = (ids: string[]) => [...new Set(ids.map((id) => topic(t, id)))];
  const topicsOnPages = unique(onPages);
  // "assemble": a changed document could not be read at all (e.g. a table whose sheets disagree);
  // the other issues are rules whose passage is no longer in the new text.
  const unreadable = result.issues.filter((issue) => issue.check === "assemble");
  const topicsNotFound = unique(
    result.issues.filter((issue) => issue.check !== "assemble").map((issue) => issue.id),
  );
  const newFiles = result.newFiles;
  const nothing =
    changes.length === 0 &&
    verified.length === 0 &&
    topicsOnPages.length === 0 &&
    topicsNotFound.length === 0 &&
    unreadable.length === 0 &&
    newFiles.length === 0 &&
    !result.llmError;
  if (nothing) return null;
  return (
    <div>
      <h2 className="text-lg font-semibold">{t("kbAgent.toReview")}</h2>
      <div className="mt-3 space-y-3 text-sm">
        {result.llmError && (
          <p role="alert" className="border-l-2 border-conflict pl-3">
            {t("kbAgent.llm.error")}
          </p>
        )}
        {changes.map((change, i) => {
          const reason = reasonText(change.reason, lang);
          return (
            <div key={`${change.ruleId}-${i}`} className="border-l-2 border-conflict pl-3">
              <p className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{topic(t, change.ruleId)}</span>
                <Badge variant="outline">{t(`kbAgent.action.${change.action}` as UiKey)}</Badge>
              </p>
              {reason && <p className="mt-1">{reason}</p>}
              {change.action !== "review" && (
                <p className="mt-1 text-xs text-muted-foreground">{t("kbAgent.change.rejected")}</p>
              )}
            </div>
          );
        })}
        {topicsOnPages.length > 0 && (
          <div className="border-l-2 border-conflict pl-3">
            <p>{t("kbAgent.rulesOnPages")}</p>
            <p className="mt-1">{topicsOnPages.join(", ")}</p>
          </div>
        )}
        {unreadable.length > 0 && (
          <div role="alert" className="border-l-2 border-conflict pl-3">
            <p className="font-medium">{t("kbAgent.unreadable")}</p>
            <ul className="mt-1 list-disc pl-5 text-xs text-muted-foreground">
              {unreadable.map((issue, i) => (
                <li key={`${issue.id}-${i}`}>{issue.message}</li>
              ))}
            </ul>
          </div>
        )}
        {topicsNotFound.length > 0 && (
          <div className="border-l-2 border-conflict pl-3">
            <p>{t("kbAgent.issues")}</p>
            <p className="mt-1">{topicsNotFound.join(", ")}</p>
          </div>
        )}
        {newFiles.map((file) => (
          <p key={file} className="border-l-2 border-muted-foreground pl-3">
            {t("kbAgent.newFile", { file: documentName(file) })}
          </p>
        ))}
        {verified.length > 0 && (
          <div className="border-l-2 border-conflict pl-3" data-testid="kb-impacts">
            <p>{t("kbAgent.impacts")}</p>
            <ul className="mt-2 space-y-2">
              {verified.map((impact, i) => (
                <li key={`${impact.ruleId}-${i}`}>
                  <span className="font-medium">{topic(t, impact.ruleId)}</span>:{" "}
                  {reasonText(impact.reason, lang)}{" "}
                  <span className="text-xs text-muted-foreground">
                    ({t("kbAgent.impact.verified", { page: impact.page ?? "?" })})
                  </span>
                  <blockquote className="mt-0.5 text-xs italic">{impact.quote}</blockquote>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}

/** The decisions, then the name of the person who approves: only the accepted changes are applied. */
function Signature({
  proposalId,
  items,
  decisions,
  approver,
  onApprover,
  onApply,
}: {
  proposalId: string;
  items: AgentItem[];
  decisions: Record<string, Decision>;
  approver: string;
  onApprover: (name: string) => void;
  onApply: (id: string, accepted: string[]) => void;
}) {
  const t = useT();
  const accepted = items.filter((item) => decisions[item.id] === "accept").map((item) => item.id);
  const rejected = items.filter((item) => decisions[item.id] === "reject").length;
  const open = items.length - accepted.length - rejected;
  const ready = open === 0 && accepted.length > 0 && approver.trim() !== "";
  return (
    <div className="rounded-xl border p-4">
      <h2 className="text-lg font-semibold">{t("kbAgent.signature")}</h2>
      <p className="mt-2 text-sm" data-testid="kb-decisions">
        {t("kbAgent.decisionCount", { accepted: accepted.length, rejected, open })}
      </p>
      {open > 0 && <p className="mt-1 text-sm text-muted-foreground">{t("kbAgent.decideAll")}</p>}
      {open === 0 && accepted.length === 0 && (
        <p className="mt-1 text-sm text-muted-foreground">{t("kbAgent.noneAccepted")}</p>
      )}
      {rejected > 0 && (
        <p className="mt-1 text-xs text-muted-foreground">{t("kbAgent.rejectedNote")}</p>
      )}
      <p className="mt-3 text-xs text-muted-foreground">{t("kbAgent.signatureNote")}</p>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <label className="text-sm font-medium" htmlFor="kb-agent-approver">
          {t("kbAgent.approver")}
        </label>
        <Input
          id="kb-agent-approver"
          className="w-56"
          value={approver}
          onChange={(event) => onApprover(event.target.value)}
        />
        <Button onClick={() => onApply(proposalId, accepted)} disabled={!ready}>
          {t("kbAgent.apply", { n: accepted.length })}
        </Button>
      </div>
    </div>
  );
}
