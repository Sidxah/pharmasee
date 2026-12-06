/**
 * kb:check — final gate of pipeline 1: `src/knowledge/knowledge.json` must satisfy the zod mirror of
 * `KnowledgeBase` (src/knowledge/schema.ts). Run with `bun run kb:check [path]`. Exit code 1 on error.
 * Build tool only: never imported by the app.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { knowledgeBaseSchema } from "../src/knowledge/schema";

const MAX_ISSUES = 40;
const target = resolve(process.argv[2] ?? "src/knowledge/knowledge.json");

let raw: string;
try {
  raw = readFileSync(target, "utf8");
} catch {
  console.error(`kb:check FAILED: cannot read ${target} (run \`bun run kb:build\` first)`);
  process.exit(1);
}

let json: unknown;
try {
  json = JSON.parse(raw);
} catch (error) {
  console.error(`kb:check FAILED: ${target} is not valid JSON: ${String(error)}`);
  process.exit(1);
}

const result = knowledgeBaseSchema.safeParse(json);
if (!result.success) {
  const issues = result.error.issues;
  console.error(`kb:check FAILED: ${issues.length} issue(s) in ${target}`);
  for (const issue of issues.slice(0, MAX_ISSUES)) {
    console.error(`  ${issue.path.join(".") || "(root)"}: ${issue.message}`);
  }
  if (issues.length > MAX_ISSUES) console.error(`  ... and ${issues.length - MAX_ISSUES} more`);
  process.exit(1);
}

const kb = result.data;
console.log(
  `kb:check OK: knowledge ${kb.knowledgeVersion}, ${kb.sources.length} sources, ${kb.rules.length} rules, ` +
    `${Object.keys(kb.cantonPermissions).length} cantonal permissions, ${Object.keys(kb.cantons).length} cantons, ` +
    `${kb.nationalRules.length} national rules, ${kb.conflicts.length} conflicts`,
);
