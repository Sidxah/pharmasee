// eval/run.ts: `bun run eval` (T26). Runs every gold case of eval/cases/ through the real engine
// (src/engine, all eight vaccines, no mock cards), renders every sentence in DE and FR, and writes
//   eval/out/report.json, eval/out/report.md   (gitignored: they hold the latency of this laptop)
//   eval/out/test-score.json                   (committed: KnowledgeBase.testScore of the next kb:build)
// Exit 1 if any safety error. Optional: KB_PATH=<knowledge.json> to evaluate another knowledge base.
// Local only (bun): not part of the app bundle.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import official from "@/knowledge/knowledge.json";
import fixture from "@/engine/__fixtures__/kb.min.json";
import type { KnowledgeBase } from "@/lib/contracts";
import { createRealBackend, mergeKnowledge } from "@/lib/engine";
import { exitCode, loadCases, reportMarkdown, runCases, testScoreOf } from "./runner";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = process.env["EVAL_OUT_DIR"] ?? join(root, "eval", "out"); // the update agent (T24) writes elsewhere
const latencyRuns = Number(process.env["EVAL_LATENCY_RUNS"] ?? 100);

const base: KnowledgeBase = process.env["KB_PATH"]
  ? (JSON.parse(readFileSync(process.env["KB_PATH"], "utf8")) as KnowledgeBase)
  : (official as unknown as KnowledgeBase);
const knowledge = mergeKnowledge(base, fixture as unknown as KnowledgeBase);
const backend = createRealBackend(knowledge);

const cases = loadCases(process.env["EVAL_CASES_DIR"] || undefined); // the update agent (T24) can pass updated gold cases
const report = await runCases(cases, backend, { latencyRuns });
const runAt = new Date().toISOString().slice(0, 10);
const markdown = reportMarkdown(report, { knowledgeVersion: knowledge.knowledgeVersion, runAt });

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "report.json"), `${JSON.stringify({ knowledgeVersion: knowledge.knowledgeVersion, runAt, ...report }, null, 2)}\n`);
writeFileSync(join(outDir, "report.md"), `${markdown}\n`);
writeFileSync(join(outDir, "test-score.json"), `${JSON.stringify(testScoreOf(report, runAt), null, 2)}\n`);

console.log(
  [
    `cases passed:   ${report.casesPassed}/${report.cases.length}`,
    `fields correct: ${report.fields.correct}/${report.fields.total}`,
    `safety errors:  ${report.safetyErrors.length}`,
    `DE/FR identical: ${report.parityCasesIdentical}/${report.cases.length} cases`,
    `latency:        p50 ${report.latencyMs.p50?.toFixed(2) ?? "-"} ms, p95 ${report.latencyMs.p95?.toFixed(2) ?? "-"} ms (${report.latencyMs.runs} runs)`,
    `report:         eval/out/report.md`,
  ].join("\n"),
);
for (const error of report.safetyErrors) {
  console.error(`SAFETY ${error.caseId} ${error.vaccine} ${error.field}: expected ${error.expected}, got ${error.got}`);
}
process.exit(exitCode(report));
