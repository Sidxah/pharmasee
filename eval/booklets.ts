/**
 * booklets.ts: bench of the booklet reader (D6). Reads the photos of the gold booklets with the SAME
 * code the server ships (src/server/booklet-read.ts), scores every field against eval/gold/booklets,
 * and separates errors the pharmacist is warned about (flagged) from silent ones.
 *
 *   bun eval/booklets.ts --split tuning --model moonshotai/Kimi-K3 --extra '{"reasoning_effort":"low"}' --label kimi-low
 *   bun eval/booklets.ts --from eval/out/booklets/kimi-low.json        (re-score saved readings, no API call)
 *   bun eval/booklets.ts --from a.json --check-from b.json              (double read simulated from two saved runs)
 *   live double read: add --check-model <id> [--check-extra '{...}']
 *   bun eval/booklets.ts --selftest
 * Options: --split tuning|held-out|all, --booklets B1,B2, --images <dir> (resized copies, same file names).
 * Raw readings go to eval/out/booklets/ (git-ignored; name and address are blanked before saving). Run locally only.
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { fallbackReading, mergeReadings, readBookletImage, withDateChecks, type CallOutcome } from "@/server/booklet-read";
import type { BookletLine, BookletReading } from "@/lib/contracts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const GOLD_DIR = join(ROOT, "eval", "gold", "booklets");
const PHOTO_DIR = join(ROOT, "docs", "case", "data", "03_Vaccination_booklets");
const OUT_DIR = join(ROOT, "eval", "out", "booklets");

// $ per million tokens (input, output), Nebius Token Factory catalog read on 05.12.2026.
const PRICES: Record<string, [number, number]> = {
  "moonshotai/Kimi-K3": [3, 15],
  "moonshotai/Kimi-K3.1-Pro": [2, 10],
  "thinkingmachines/Inkling-2-Small": [0.3, 1],
  "Qwen/Qwen3.8-27B": [0.45, 3],
  "zai-org/GLM-5.3-Flash": [0.15, 0.5],
  "zai-org/GLM-5.4": [1.4, 4.4],
  "meta-models/muse-spark-open": [1.25, 4.25],
  "nvidia/Nemotron-3.5-Super-VL": [0.3, 0.9],
};

interface GoldEntry {
  id: string;
  page: number;
  section: string;
  dates: string[];
  product: string[];
  lot: string | null;
  lotUnclear?: boolean;
  exp?: string;
  note?: string;
  mustRead?: string;
  mustFlag?: boolean;
  columns?: string[];
  child?: boolean;
  trap?: string;
}
interface Gold {
  id: string;
  layout: "booklet" | "card";
  split: "tuning" | "held-out";
  real?: boolean;
  pages: string[]; // photo suffixes ("p1-2"); the file is <id>_<name>_<suffix>.jpg, resolved at run time
  header: { birthDate: string; postcode: string };
  entries: GoldEntry[];
}
interface PageRun {
  file: string;
  reading: BookletReading;
  usage: { promptTokens: number; completionTokens: number } | null;
  checkUsage?: { promptTokens: number; completionTokens: number } | null;
  calls?: CallOutcome[]; // per model: ok, late (past the deadline) or the fallback error
  ms: number;
}
interface BookletRun {
  id: string;
  wallMs: number;
  pages: PageRun[];
}
interface Run {
  label: string;
  model: string | null;
  extra: Record<string, unknown>;
  checkModel?: string | null;
  images: string;
  booklets: BookletRun[];
}

// ─── date matching (transcriptions stay raw: "19/11.16", "12. MRZ. 2024", "7.Mai76", "10.012023") ───

const MONTHS: [RegExp, number][] = [
  [/jan[a-z]*|janv[a-z]*|gen[a-z]*/i, 1],
  [/feb[a-z]*|f[eé]v[a-z]*/i, 2],
  [/m[aä]r[a-z]*|mrz/i, 3],
  [/apr[a-z]*|avr[a-z]*/i, 4],
  [/mai|may|mag[a-z]*/i, 5],
  [/jun[a-z]*|juin|giu[a-z]*/i, 6],
  [/jul[a-z]*|juil[a-z]*|lug[a-z]*/i, 7],
  [/aug[a-z]*|ao[uû]t|ago[a-z]*/i, 8],
  [/sep[a-z]*|set[a-z]*/i, 9],
  [/o[ck]t[a-z]*|ott[a-z]*/i, 10],
  [/nov[a-z]*/i, 11],
  [/de[zc][a-z]*|d[eé]c[a-z]*|dic[a-z]*/i, 12],
];

function groupsOf(raw: string): string[] {
  let text = raw.replace(/\[\?\]/g, "?");
  for (const [pattern, month] of MONTHS) text = text.replace(new RegExp(`(?<![a-z])(${pattern.source})(?![a-z])`, "i"), `.${month}.`);
  return text.split(/[^0-9?]+/).filter(Boolean);
}

/** Does a raw transcription say the gold date ("YYYY-MM-DD", "YYYY-MM" or "YYYY")? */
export function dateMatches(raw: string | null, gold: string): boolean {
  if (!raw) return false;
  const [gy, gm, gd] = gold.split("-").map(Number) as [number, number?, number?];
  const groups = groupsOf(raw);
  const yearOk = (y: string) => (y.length === 4 ? Number(y) === gy : y.length === 2 && Number(y) === gy % 100);
  if (gm === undefined) return groups.length === 1 && yearOk(groups[0]!);
  if (gd === undefined) {
    const [m, y] = groups.slice(-2);
    return Boolean(m && y && Number(m) === gm && yearOk(y));
  }
  if (groups.length === 3) {
    const [d, m, y] = groups as [string, string, string];
    return Number(d) === gd && Number(m) === gm && yearOk(y);
  }
  // missing separators: compare the digits with every way of writing the gold date
  const digits = groups.join("");
  const ds = [String(gd), String(gd).padStart(2, "0")];
  const ms = [String(gm), String(gm).padStart(2, "0")];
  const ys = [String(gy), String(gy % 100).padStart(2, "0")];
  return ds.some((d) => ms.some((m) => ys.some((y) => d + m + y === digits)));
}

// ─── field matching ───

const squash = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[\s\-®™]/g, "");
const lotKey = (lot: string) => lot.toUpperCase().replace(/^(LOT|CH\.?-?B?\.?)[:\s]*/i, "").replace(/[\s:]/g, "").replace(/O/g, "0");
const expKey = (exp: string) => {
  const g = exp.match(/(\d{1,2})\D+(\d{2,4})/);
  return g ? `${Number(g[1])}.${g[2]!.slice(-2)}` : exp;
};
const textOf = (line: BookletLine) =>
  [line.productRaw, line.label?.brandRaw, line.label?.descriptorRaw].filter(Boolean).join(" ");
const warned = (line: BookletLine, field: string) => line.fieldWarnings.some((w) => w.field === field);
// Warnings that block until the pharmacist confirms; a lot warning is shown but does not block (no verdict uses the lot).
const BLOCKING = new Set(["date", "product", "doseNote", "section"]);
const blocking = (line: BookletLine) => line.fieldWarnings.some((w) => BLOCKING.has(w.field));
const lineDateOk = (line: BookletLine, gold: GoldEntry) => gold.dates.some((d) => dateMatches(line.dateRaw, d));
const anyReadingOk = (line: BookletLine, gold: GoldEntry) =>
  gold.dates.some((d) => [line.dateRaw, ...line.dateReadingsRaw].some((r) => dateMatches(r, d)));
const productOk = (line: BookletLine, gold: GoldEntry) => gold.product.every((k) => squash(textOf(line)).includes(squash(k)));

const COLUMN_SYNONYMS = [
  ["diphtherie", "diphtheria", "diph"],
  ["starrkrampf", "tetanus", "tetanos"],
  ["keuchhusten", "pertussis", "coqueluche"],
  ["kinderlahmung", "poliomyelitis", "polio"],
  ["zecken", "fsme", "tbe", "encephalite"],
];

// ─── scoring ───

type Outcome = "ok" | "flagged" | "silent";
const outcome = (correct: boolean, flagged: boolean): Outcome => (correct ? "ok" : flagged ? "flagged" : "silent");

interface Tally {
  [key: string]: number;
}
const bump = (t: Tally, key: string, n = 1) => (t[key] = (t[key] ?? 0) + n);

function scoreBooklet(gold: Gold, run: BookletRun, t: Tally, details: string[]) {
  const lines = run.pages.flatMap((p) => p.reading.lines);
  const partialPages = new Set(run.pages.flatMap((p, i) => (p.reading.status === "ok" ? [] : [i])));
  // greedy pairing on the same photo: date (any reading) counts 2, product 1
  const pairs: [number, number, number][] = [];
  gold.entries.forEach((g, gi) =>
    lines.forEach((l, li) => {
      if (l.imageIndex !== g.page) return;
      const score = (anyReadingOk(l, g) ? 2 : 0) + (productOk(l, g) ? 1 : 0);
      if (score > 0) pairs.push([score, gi, li]);
    }),
  );
  pairs.sort((a, b) => b[0] - a[0]);
  const goldTaken = new Map<number, number>();
  const lineTaken = new Set<number>();
  for (const [, gi, li] of pairs) if (!goldTaken.has(gi) && !lineTaken.has(li)) (goldTaken.set(gi, li), lineTaken.add(li));

  gold.entries.forEach((g, gi) => {
    bump(t, "entries");
    const li = goldTaken.get(gi);
    if (li === undefined) {
      const o = partialPages.has(g.page) ? "flagged" : "silent";
      bump(t, `missed_${o}`);
      details.push(`${g.id} missed (${o})`);
      return;
    }
    const line = lines[li]!;
    bump(t, "found");
    const dateCorrect = lineDateOk(line, g) && (!g.mustFlag || warned(line, "date"));
    const checks: [string, boolean, boolean][] = [
      ["date", dateCorrect, warned(line, "date") || (anyReadingOk(line, g) && line.dateReadingsRaw.length > 0)],
      ["product", productOk(line, g), warned(line, "product")],
      ["section", line.sectionType === g.section, false],
    ];
    if (!g.lotUnclear) {
      const lot = line.lotRaw ?? line.label?.lotRaw ?? null;
      checks.push(["lot", g.lot === null ? lot === null : lot !== null && lotKey(lot) === lotKey(g.lot), warned(line, "lot")]);
    }
    if (g.exp) checks.push(["exp", line.label?.expRaw ? expKey(line.label.expRaw) === expKey(g.exp) : false, warned(line, "lot")]);
    if (g.note) checks.push(["note", squash(`${line.doseNoteRaw ?? ""} ${textOf(line)}`).includes(squash(g.note)), warned(line, "doseNote")]);
    if (g.mustRead) checks.push(["mustRead", squash(`${textOf(line)} ${line.doseNoteRaw ?? ""}`).includes(squash(g.mustRead)), warned(line, "product")]);
    if (g.columns) {
      const marked = line.markedColumnsRaw.map((c) => squash(c));
      // a card header is bilingual ("Starrkrampf - Tetanus"): either language names the same column
      const names = (c: string) => [squash(c), ...(COLUMN_SYNONYMS.find((group) => group.includes(squash(c))) ?? [])];
      const ok = marked.length === g.columns.length && g.columns.every((c) => marked.some((m) => names(c).some((n) => m.includes(n))));
      checks.push(["columns", ok, warned(line, "product")]); // column disagreements are flagged on the product field
    }
    if (g.mustFlag) checks.push(["mustFlag", warned(line, "date"), false]);
    for (const [field, correct, flagged] of checks) {
      const o = outcome(correct, flagged);
      bump(t, `${field}_${o}`);
      if (o !== "ok") details.push(`${g.id} ${field} ${o}: read "${field === "date" ? line.dateRaw : field === "columns" ? line.markedColumnsRaw.join("|") : field === "lot" ? line.lotRaw : textOf(line)}"`);
    }
    const allOk = checks.every(([, correct]) => correct);
    const justified = Boolean(g.trap || g.mustFlag || g.dates.length > 1);
    if (blocking(line)) bump(t, "warned_lines");
    if (allOk && blocking(line) && !justified) bump(t, "false_alerts");
  });

  lines.forEach((line, li) => {
    if (lineTaken.has(li)) return;
    const o = blocking(line) ? "flagged" : "silent";
    bump(t, `invented_${o}`);
    details.push(`extra line ${line.id} (${o}): "${line.dateRaw}" "${textOf(line)}"`);
  });

  // header: each field from the first photo that shows it (a card shows the postcode on one side only)
  const firstWith = (key: "birthDateRaw" | "postcodeRaw") => run.pages.find((p) => p.reading.header[key])?.reading;
  const birthPage = firstWith("birthDateRaw");
  const postPage = firstWith("postcodeRaw");
  const birth = outcome(
    dateMatches(birthPage?.header.birthDateRaw ?? null, gold.header.birthDate),
    Boolean(birthPage ? birthPage.headerWarnings.some((w) => w.field === "birthDate") : partialPages.size),
  );
  const postcode = outcome(
    (postPage?.header.postcodeRaw ?? "").replace(/\D/g, "") === gold.header.postcode,
    Boolean(postPage ? postPage.headerWarnings.some((w) => w.field === "postcode") : partialPages.size),
  );
  bump(t, `birthDate_${birth}`);
  bump(t, `postcode_${postcode}`);
  if (birth !== "ok") details.push(`header birthDate ${birth}: "${birthPage?.header.birthDateRaw ?? null}"`);
  if (postcode !== "ok") details.push(`header postcode ${postcode}: "${postPage?.header.postcodeRaw ?? null}"`);

  for (const p of run.pages) {
    bump(t, "pages");
    if (p.reading.model.fallbackUsed) bump(t, "fallback_pages");
    if (p.reading.model.retries) bump(t, "retried_pages");
    (p.calls ?? []).forEach((c, i) => bump(t, `call${i}_${c}`));
  }
}

const pct = (q: number[], p: number) => {
  if (!q.length) return NaN;
  const s = [...q].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)]!;
};

function report(run: Run, golds: Gold[]) {
  const groups: Record<string, Tally> = {};
  const all: Tally = {};
  console.log(`\n${run.label}  model=${run.model}  extra=${JSON.stringify(run.extra)}  images=${run.images}`);
  for (const b of run.booklets) {
    const gold = golds.find((g) => g.id === b.id)!;
    const t: Tally = {};
    const details: string[] = [];
    scoreBooklet(gold, b, t, details);
    const group = gold.real ? "real" : gold.layout === "card" ? "card" : "booklet";
    for (const target of [all, (groups[group] ??= {})]) for (const [k, v] of Object.entries(t)) bump(target, k, v);
    const silent = Object.entries(t).filter(([k]) => k.endsWith("_silent")).reduce((s, [, v]) => s + v, 0);
    console.log(`  ${b.id.padEnd(4)} ${String(t["found"] ?? 0).padStart(2)}/${t["entries"]} found, silent errors ${silent}, wall ${(b.wallMs / 1000).toFixed(1)} s`);
    for (const d of details) console.log(`       ${d}`);
  }
  const pageMs = run.booklets.flatMap((b) => b.pages.map((p) => p.ms));
  const wallMs = run.booklets.map((b) => b.wallMs);
  const costOf = (model: string | null | undefined, pick: (p: PageRun) => PageRun["usage"] | undefined) => {
    const price = model ? PRICES[model] : undefined;
    const usage = run.booklets.flatMap((b) => b.pages.map(pick)).filter(Boolean) as NonNullable<PageRun["usage"]>[];
    return price ? usage.reduce((s, u) => s + (u.promptTokens * price[0] + u.completionTokens * price[1]) / 1e6, 0) : NaN;
  };
  const cost = costOf(run.model, (p) => p.usage) + (run.checkModel ? costOf(run.checkModel, (p) => p.checkUsage) : 0);
  const anyLate = run.booklets.some((b) => b.pages.some((p) => p.calls?.includes("late")));
  const calls = (i: number) =>
    Object.entries(all).filter(([k]) => k.startsWith(`call${i}_`)).map(([k, v]) => `${k.slice(6)} ${v}`).join(", ") || "not recorded";
  const fields = ["date", "product", "section", "lot", "exp", "note", "mustRead", "columns", "mustFlag", "birthDate", "postcode", "missed", "invented"];
  for (const [name, t] of [...Object.entries(groups), ["ALL", all] as const]) {
    const cells = fields
      .filter((f) => (t[`${f}_ok`] ?? 0) + (t[`${f}_flagged`] ?? 0) + (t[`${f}_silent`] ?? 0) > 0)
      .map((f) => `${f} ${t[`${f}_ok`] ?? 0}/${t[`${f}_flagged`] ?? 0}/${t[`${f}_silent`] ?? 0}`);
    console.log(`  [${name}] found ${t["found"] ?? 0}/${t["entries"]}; ok/flagged/SILENT: ${cells.join(", ")}`);
    console.log(`  [${name}] false alerts (blocking) ${t["false_alerts"] ?? 0}/${t["found"] ?? 0}, lines with a blocking warning ${t["warned_lines"] ?? 0}`);
  }
  console.log(
    `  pages ${all["pages"]}, fallback ${all["fallback_pages"] ?? 0}, retried ${all["retried_pages"] ?? 0}; ` +
      `page p50 ${(pct(pageMs, 50) / 1000).toFixed(1)} s p95 ${(pct(pageMs, 95) / 1000).toFixed(1)} s; ` +
      `booklet (pages in parallel) p50 ${(pct(wallMs, 50) / 1000).toFixed(1)} s p95 ${(pct(wallMs, 95) / 1000).toFixed(1)} s; ` +
      `cost ${Number.isNaN(cost) ? "n/a" : `${anyLate ? ">= " : ""}$${cost.toFixed(4)} total, ${((cost / all["pages"]!) * 100).toFixed(2)} US ct/page`}`,
  );
  console.log(`  calls per photo: ${run.model} [${calls(0)}]${run.checkModel ? `; ${run.checkModel} [${calls(1)}]` : ""}`);
}

// ─── run ───

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
}

function loadGolds(): Gold[] {
  return readdirSync(GOLD_DIR)
    .filter((f) => f.endsWith(".json"))
    .map((f) => JSON.parse(readFileSync(join(GOLD_DIR, f), "utf8")) as Gold)
    .sort((a, b) => a.id.localeCompare(b.id, "en", { numeric: true }));
}

function selftest() {
  const yes: [string, string][] = [
    ["19/11.16", "2016-11-19"],
    ["12. MRZ. 2024", "2024-03-12"],
    ["7.Mai76", "1976-05-07"],
    ["10.012023", "2023-01-10"],
    ["2210.92", "1992-10-22"],
    ["1977", "1977"],
    ["[?].06.2013", "2013-06"],
    ["30.03.75", "1975-03-30"],
  ];
  const no: [string, string][] = [
    ["19/1.16", "2016-11-19"],
    ["03.09.2008", "2008-07-03"],
    ["1978", "1977"],
    ["5.1.93", "1993-11-05"],
  ];
  for (const [raw, iso] of yes) if (!dateMatches(raw, iso)) throw new Error(`should match: ${raw} ${iso}`);
  for (const [raw, iso] of no) if (dateMatches(raw, iso)) throw new Error(`should not match: ${raw} ${iso}`);
  if (lotKey("Lot: AZOSE09AC") !== lotKey("AZ0SE09AC")) throw new Error("lot O/0");
  if (expKey("EXP: 06.2010") !== expKey("06.2010")) throw new Error("exp");
  console.log("selftest ok");
}

async function main() {
  if (process.argv.includes("--selftest")) return selftest();
  const golds = loadGolds();
  const from = arg("from");
  if (from) {
    const run = JSON.parse(readFileSync(from, "utf8")) as Run;
    const checkFrom = arg("check-from");
    if (!checkFrom) return report(run, golds);
    const check = JSON.parse(readFileSync(checkFrom, "utf8")) as Run;
    const year = 2026; // reference "today" of the case (05.12.2026)
    const DEADLINE = 20_000; // same as the shipped double read: a call past it is ignored
    const late = (p: PageRun) =>
      fallbackReading(p.file, { provider: "nebius", model: null, latencyMs: null, retries: 0, fallbackUsed: true, error: "timeout" });
    const outcomeOf = (p: PageRun): CallOutcome =>
      p.ms > DEADLINE ? "late" : p.reading.model.fallbackUsed ? (p.reading.model.error ?? "http_error") : "ok";
    const merged: Run = {
      ...run,
      label: `${run.label} + ${check.label}`,
      checkModel: check.model,
      booklets: run.booklets.map((b) => {
        const c = check.booklets.find((x) => x.id === b.id)!;
        const pages = b.pages.map((p, i) => {
          const q = c.pages[i]!;
          const a = p.ms > DEADLINE ? late(p) : p.reading;
          const b = q.ms > DEADLINE ? late(q) : q.reading;
          return {
            ...p,
            reading: withDateChecks(mergeReadings(a, b), year),
            checkUsage: q.usage,
            calls: [outcomeOf(p), outcomeOf(q)],
            ms: Math.min(Math.max(p.ms, q.ms), DEADLINE),
          };
        });
        return { ...b, wallMs: Math.min(Math.max(b.wallMs, c.wallMs), DEADLINE), pages };
      }),
    };
    return report(merged, golds);
  }

  const split = arg("split") ?? "tuning";
  const only = arg("booklets")?.split(",");
  const chosen = golds.filter((g) => (only ? only.includes(g.id) : split === "all" || g.split === split));
  const model = arg("model") ?? process.env["NEBIUS_MODEL"] ?? null;
  const extra = JSON.parse(arg("extra") ?? "{}") as Record<string, unknown>;
  const checkModel = arg("check-model");
  const check = checkModel ? { model: checkModel, extraBody: JSON.parse(arg("check-extra") ?? "{}") as Record<string, unknown> } : undefined;
  const images = arg("images") ?? PHOTO_DIR;
  const label = arg("label") ?? `${(model ?? "default").replace(/\//g, "__")}-${split}`;
  const run: Run = { label, model, extra, checkModel: checkModel ?? null, images, booklets: [] };

  for (const gold of chosen) {
    const started = Date.now();
    const pages = await Promise.all(
      gold.pages.map(async (suffix, imageIndex): Promise<PageRun> => {
        const file = readdirSync(images).find((f) => f.startsWith(`${gold.id}_`) && f.endsWith(`_${suffix}.jpg`));
        if (!file) throw new Error(`no photo ${gold.id} ${suffix} in ${images}`);
        const dataBase64 = readFileSync(join(images, file)).toString("base64");
        const mimeType = file.endsWith(".png") ? "image/png" : "image/jpeg";
        const t0 = Date.now();
        const { reading, usage, checkUsage, calls } = await readBookletImage(
          { name: file, mimeType, dataBase64 },
          { model: model ?? undefined, extraBody: extra, imageIndex, check, todayYear: 2026 },
        );
        // privacy: the bench never keeps names or addresses
        return { file, reading: { ...reading, header: { ...reading.header, nameRaw: null, addressRaw: null } }, usage, checkUsage, calls, ms: Date.now() - t0 };
      }),
    );
    run.booklets.push({ id: gold.id, wallMs: Date.now() - started, pages });
    console.log(`read ${gold.id} in ${((Date.now() - started) / 1000).toFixed(1)} s`);
  }
  mkdirSync(OUT_DIR, { recursive: true });
  const out = join(OUT_DIR, `${label}.json`);
  writeFileSync(out, JSON.stringify(run, null, 1));
  console.log(`saved ${out}`);
  report(run, chosen);
}

await main();
