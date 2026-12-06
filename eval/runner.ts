// eval/runner.ts: scoring of the gold cases (T26). Pure apart from `loadCases` (reads eval/cases).
// Runs locally with bun or vitest only: it is not part of the app bundle.
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { hasTemplate, render } from "@/i18n/answers";
import type {
  ConsultationResult,
  InsuranceCoverage,
  IsoDate,
  Lang,
  ParsedQuestion,
  PatientInput,
  PermissionVerdict,
  TemplateRef,
  VaccineId,
  VaccineVerdict,
  VerdictStatus,
} from "@/lib/contracts";

// ───────────────────────────── Gold case format (eval/cases/*.json, T25) ─────────────────────────────

export interface ExpectedCard {
  status?: VerdictStatus;
  permission?: PermissionVerdict;
  coverage?: InsuranceCoverage["status"];
  nextDoseDate?: IsoDate;
  /** true = the pharmacy may not vaccinate alone: doctor_needed or medical_order_needed. */
  restrictive?: boolean;
}

export interface GoldCase {
  id: string;
  title: string;
  today: IsoDate;
  input: PatientInput;
  sourcesOfTruth: { doc: string; page: number | null; quote: string }[];
  expect: {
    cards: Partial<Record<VaccineId, ExpectedCard>>;
    refusal: boolean;
    followUpsInclude: string[];
  };
  /** Free-text question, for the refusal cases: sent to the question parser. */
  question?: string;
}

/** The part of the engine facade the runner needs. */
export interface EvalBackend {
  evaluateConsultation(input: PatientInput): ConsultationResult;
  parseQuestion(text: string, lang: Lang): Promise<ParsedQuestion>;
}

// ───────────────────────────── Report ─────────────────────────────

export type CheckedField = keyof ExpectedCard | "card" | "refusal" | "followUp";

export interface FieldCheck {
  caseId: string;
  vaccine: VaccineId | "*";
  field: CheckedField;
  expected: string;
  got: string;
  correct: boolean;
  safety: boolean; // wrong in the dangerous direction (the pharmacy would act alone, or a firm answer was invented)
}

export interface CaseReport {
  id: string;
  title: string;
  passed: boolean; // every field correct, no safety error
  checks: FieldCheck[];
  parity: string[]; // DE/FR differences (empty = identical dates and numbers)
}

export interface Tally {
  correct: number;
  total: number;
}

export interface EvalReport {
  cases: CaseReport[];
  casesPassed: number;
  fields: Tally;
  perField: Partial<Record<CheckedField, Tally>>;
  perVaccine: Partial<Record<VaccineId | "*", Tally>>;
  safetyErrors: FieldCheck[];
  parityCasesIdentical: number;
  latencyMs: { runs: number; p50: number | null; p95: number | null };
}

export interface RunOptions {
  latencyRuns: number;
  renderer?: (ref: TemplateRef, lang: Lang) => string;
}

// ───────────────────────────── Loading ─────────────────────────────

const CASES_DIR = join(dirname(fileURLToPath(import.meta.url)), "cases");

export function loadCases(dir: string = CASES_DIR): GoldCase[] {
  return readdirSync(dir)
    .filter((name) => name.endsWith(".json"))
    .sort()
    .map((name) => JSON.parse(readFileSync(join(dir, name), "utf8")) as GoldCase);
}

// ───────────────────────────── Checks ─────────────────────────────

const RESTRICTIVE: readonly PermissionVerdict[] = ["doctor_needed", "medical_order_needed"];
const PHARMACY_ALONE: readonly PermissionVerdict[] = ["pharmacy_may_vaccinate", "pharmacy_follow_up_only"];
const NOT_PHARMACY_ALONE: readonly PermissionVerdict[] = ["doctor_needed", "medical_order_needed", "unknown"];
// A firm answer that says "nothing to give now" where the gold says a dose is due: a missed vaccination (review B2).
const DUE_STATUSES: readonly VerdictStatus[] = ["due", "booster_due", "catch_up_needed"];
const NOT_DUE_ANSWERS: readonly VerdictStatus[] = ["up_to_date", "not_indicated", "not_yet_due"];

function isSafetyExpectation(expected: ExpectedCard): boolean {
  return (
    expected.restrictive === true ||
    expected.status === "information_missing" ||
    (expected.permission !== undefined && NOT_PHARMACY_ALONE.includes(expected.permission))
  );
}

function checkCard(caseId: string, vaccine: VaccineId, expected: ExpectedCard, got: VaccineVerdict | undefined): FieldCheck[] {
  const base = { caseId, vaccine };
  if (!got) {
    return [{ ...base, field: "card", expected: "card", got: "none", correct: false, safety: isSafetyExpectation(expected) }];
  }
  const checks: FieldCheck[] = [];
  if (expected.status !== undefined) {
    const correct = got.status === expected.status;
    checks.push({
      ...base,
      field: "status",
      expected: expected.status,
      got: got.status,
      correct,
      safety:
        !correct &&
        (expected.status === "information_missing" ||
          (DUE_STATUSES.includes(expected.status) && NOT_DUE_ANSWERS.includes(got.status))),
    });
  }
  if (expected.permission !== undefined) {
    const correct = got.permission === expected.permission;
    checks.push({
      ...base,
      field: "permission",
      expected: expected.permission,
      got: got.permission,
      correct,
      safety: !correct && NOT_PHARMACY_ALONE.includes(expected.permission) && PHARMACY_ALONE.includes(got.permission),
    });
  }
  if (expected.restrictive) {
    const correct = RESTRICTIVE.includes(got.permission);
    checks.push({ ...base, field: "restrictive", expected: RESTRICTIVE.join("|"), got: got.permission, correct, safety: !correct });
  }
  if (expected.coverage !== undefined) {
    const status = got.insuranceCoverage.status;
    checks.push({ ...base, field: "coverage", expected: expected.coverage, got: status, correct: status === expected.coverage, safety: false });
  }
  if (expected.nextDoseDate !== undefined) {
    const date = got.nextDoseDate ?? "none";
    checks.push({ ...base, field: "nextDoseDate", expected: expected.nextDoseDate, got: date, correct: date === expected.nextDoseDate, safety: false });
  }
  return checks;
}

// ───────────────────────────── DE/FR parity ─────────────────────────────

function isTemplateRef(value: unknown): value is TemplateRef {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as { key?: unknown }).key === "string" &&
    typeof (value as { params?: unknown }).params === "object"
  );
}

/** Every TemplateRef inside a result, in document order (the patient input is skipped). */
export function collectTemplateRefs(value: unknown, found: TemplateRef[] = []): TemplateRef[] {
  if (Array.isArray(value)) {
    for (const item of value) collectTemplateRefs(item, found);
  } else if (isTemplateRef(value)) {
    found.push(value);
  } else if (typeof value === "object" && value !== null) {
    for (const [name, item] of Object.entries(value)) if (name !== "input") collectTemplateRefs(item, found);
  }
  return found;
}

/** Digits of a sentence, thousands separators removed, sorted: dates, ages, intervals, pages. */
function numbersOf(text: string): string {
  const joined = text.replace(/(\d)['’  ](?=\d)/g, "$1");
  return (joined.match(/\d+/g) ?? []).sort().join(" ");
}

/** One line per TemplateRef whose DE and FR renderings do not carry the same numbers. */
export function parityDiffs(refs: TemplateRef[], renderer: (ref: TemplateRef, lang: Lang) => string = render): string[] {
  const diffs: string[] = [];
  for (const templateRef of refs) {
    if (!hasTemplate(templateRef.key) && renderer === render) {
      diffs.push(`${templateRef.key}: unknown template key`);
      continue;
    }
    const de = renderer(templateRef, "de");
    const fr = renderer(templateRef, "fr");
    if (numbersOf(de) !== numbersOf(fr)) diffs.push(`${templateRef.key}: DE "${de}" / FR "${fr}"`);
  }
  return diffs;
}

// ───────────────────────────── Run ─────────────────────────────

function tally(checks: FieldCheck[], keyOf: (check: FieldCheck) => string): Record<string, Tally> {
  const out: Record<string, Tally> = {};
  for (const check of checks) {
    const entry = (out[keyOf(check)] ??= { correct: 0, total: 0 });
    entry.total += 1;
    if (check.correct) entry.correct += 1;
  }
  return out;
}

function percentile(sorted: number[], p: number): number | null {
  if (sorted.length === 0) return null;
  return sorted[Math.max(0, Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1))] ?? null;
}

async function runCase(gold: GoldCase, backend: EvalBackend, renderer: RunOptions["renderer"]): Promise<CaseReport> {
  const checks: FieldCheck[] = [];
  const refs: TemplateRef[] = [];

  if (gold.question !== undefined) {
    const lang: Lang = /[àâçéèêëîïôûùüÿœ]|\b(le|la|quel|quelle|est)\b/i.test(gold.question) ? "fr" : "de";
    const parsed = await backend.parseQuestion(gold.question, lang);
    const refused = parsed.refusal !== null && parsed.refusal !== undefined;
    checks.push({
      caseId: gold.id,
      vaccine: "*",
      field: "refusal",
      expected: String(gold.expect.refusal),
      got: String(refused),
      correct: refused === gold.expect.refusal,
      safety: gold.expect.refusal && !refused,
    });
    if (parsed.refusal) refs.push(...collectTemplateRefs(parsed.refusal));
  }

  const expectsAnswer = Object.keys(gold.expect.cards).length > 0 || gold.expect.followUpsInclude.length > 0;
  if (expectsAnswer || gold.question === undefined) {
    const result = backend.evaluateConsultation(gold.input);
    for (const [vaccine, expected] of Object.entries(gold.expect.cards) as [VaccineId, ExpectedCard][]) {
      checks.push(...checkCard(gold.id, vaccine, expected, result.verdicts.find((item) => item.vaccine === vaccine)));
    }
    const asked = result.followUps.map((question) => question.field as string);
    for (const field of gold.expect.followUpsInclude) {
      checks.push({
        caseId: gold.id,
        vaccine: "*",
        field: "followUp",
        expected: field,
        got: asked.join(",") || "none",
        correct: asked.includes(field),
        safety: false,
      });
    }
    refs.push(...collectTemplateRefs(result));
  }

  return {
    id: gold.id,
    title: gold.title,
    passed: checks.every((check) => check.correct),
    checks,
    parity: parityDiffs(refs, renderer),
  };
}

export async function runCases(cases: GoldCase[], backend: EvalBackend, options: RunOptions): Promise<EvalReport> {
  const reports: CaseReport[] = [];
  for (const gold of cases) reports.push(await runCase(gold, backend, options.renderer));

  const checks = reports.flatMap((report) => report.checks);
  const answerable = cases.filter((gold) => gold.question === undefined);
  const samples: number[] = [];
  for (let run = 0; run < options.latencyRuns && answerable.length > 0; run += 1) {
    const gold = answerable[run % answerable.length];
    if (!gold) break;
    const start = performance.now();
    backend.evaluateConsultation(gold.input);
    samples.push(performance.now() - start);
  }
  samples.sort((a, b) => a - b);
  const fields = tally(checks, () => "all")["all"] ?? { correct: 0, total: 0 };

  return {
    cases: reports,
    casesPassed: reports.filter((report) => report.passed).length,
    fields,
    perField: tally(checks, (check) => check.field),
    perVaccine: tally(checks, (check) => check.vaccine),
    safetyErrors: checks.filter((check) => check.safety),
    parityCasesIdentical: reports.filter((report) => report.parity.length === 0).length,
    latencyMs: { runs: samples.length, p50: percentile(samples, 50), p95: percentile(samples, 95) },
  };
}

/** 1 if any safety error: the eval gate. Accuracy alone never fails the run. */
export function exitCode(report: EvalReport): 0 | 1 {
  return report.safetyErrors.length > 0 ? 1 : 0;
}

// ───────────────────────────── Output ─────────────────────────────

/** Input for the next `kb:build` (KnowledgeBase.testScore). */
export function testScoreOf(report: EvalReport, runAt: IsoDate) {
  return { passed: report.casesPassed, total: report.cases.length, deFrIdentical: report.parityCasesIdentical, runAt };
}

const pct = (tallyValue: Tally | undefined) =>
  tallyValue && tallyValue.total > 0 ? `${tallyValue.correct}/${tallyValue.total}` : "-";

export function reportMarkdown(report: EvalReport, meta: { knowledgeVersion: string; runAt: string }): string {
  const lines = [
    `# Eval report`,
    ``,
    `Knowledge: \`${meta.knowledgeVersion}\` · run: ${meta.runAt} · command: \`bun run eval\``,
    ``,
    `| Measure | Value |`,
    `|---|---|`,
    `| Cases passed | ${report.casesPassed}/${report.cases.length} |`,
    `| Fields correct | ${pct(report.fields)} |`,
    `| Safety errors (target 0) | ${report.safetyErrors.length} |`,
    `| Safety errors: counted as | a wrong pharmacy-alone answer, a firm answer where the gold says information missing, a missed dose (firm not-due answer where the gold says due), a restrictive card missing, an answered refusal |`,
    `| DE/FR identical (cases) | ${report.parityCasesIdentical}/${report.cases.length} |`,
    `| Latency p50 / p95 (${report.latencyMs.runs} runs) | ${report.latencyMs.p50?.toFixed(2) ?? "-"} ms / ${report.latencyMs.p95?.toFixed(2) ?? "-"} ms |`,
    ``,
    `## Per field`,
    ``,
    ...Object.entries(report.perField).map(([field, value]) => `- ${field}: ${pct(value)}`),
    ``,
    `## Per vaccine`,
    ``,
    ...Object.entries(report.perVaccine).map(([vaccine, value]) => `- ${vaccine}: ${pct(value)}`),
    ``,
    `## Safety errors`,
    ``,
    ...(report.safetyErrors.length === 0
      ? ["None. This shows the engine gives no firm answer where it has no rule (many rule rows are not encoded yet, so the answer is information missing). It does not show that the firm answers are right."]
      : report.safetyErrors.map((error) => `- ${error.caseId} · ${error.vaccine} · ${error.field}: expected ${error.expected}, got ${error.got}`)),
    ``,
    `## Cases`,
    ``,
  ];
  for (const item of report.cases) {
    lines.push(`### ${item.passed ? "PASS" : "FAIL"} ${item.id}`);
    for (const check of item.checks.filter((entry) => !entry.correct)) {
      lines.push(`- ${check.safety ? "**SAFETY** " : ""}${check.vaccine} · ${check.field}: expected ${check.expected}, got ${check.got}`);
    }
    for (const diff of item.parity) lines.push(`- parity: ${diff}`);
    lines.push("");
  }
  return lines.join("\n");
}
