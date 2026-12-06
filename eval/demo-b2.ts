/**
 * demo-b2.ts: console demo of the narrow engine (B3) on booklet B2, in German then in French.
 * Run: bun run eval/demo-b2.ts
 * The booklet reading is the mock one (src/mocks/booklets.ts); rules = kb.min.json, permissions and
 * conflicts = the real knowledge.json. Nothing is sent anywhere.
 */
import real from "@/knowledge/knowledge.json";
import fixture from "@/engine/__fixtures__/kb.min.json";
import { evaluate, inputFromBooklet } from "@/engine";
import { render } from "@/i18n/answers";
import { mockDemoBooklets } from "@/mocks/booklets";
import type { KnowledgeBase, PatientInput } from "@/lib/contracts";

const kb = { ...(real as unknown as KnowledgeBase), rules: (fixture as unknown as KnowledgeBase).rules, glossary: (fixture as unknown as KnowledgeBase).glossary };
const empty: PatientInput = { referenceDate: "2026-12-05", ageYears: null, birthDate: null, pharmacyCanton: null, residenceCanton: null, situations: {}, clinical: {}, pregnancyWeek: null, expectedDueDate: null, indication: "routine", hasVaccinationRecord: "unknown", history: [], requestedVaccines: [], fromBookletId: null };
const b2 = mockDemoBooklets().find((b) => b.reading.bookletId === "B2")!;
const t0 = performance.now();
const result = evaluate(inputFromBooklet(b2, { ...empty, requestedVaccines: ["dtp_booster", "influenza"] }), kb, "2026-12-05");
console.log("ms", (performance.now() - t0).toFixed(2));
for (const lang of ["de", "fr"] as const) {
  console.log("\n=====", lang);
  for (const card of result.verdicts.slice(0, 2)) {
    console.log(`\n[${card.vaccine}] ${card.status} | ${card.permission} | OKP ${card.insuranceCoverage.status} | next ${card.nextDoseDate} | doctor ${card.needsDoctor} | unreviewed ${card.unreviewedRules}`);
    for (const r of card.reasons) console.log("  -", render(r, lang));
    for (const s of card.calculation) console.log(`   ${s.step}. ${render(s.text, lang)}${s.citation ? `  [${s.citation.docId} p${s.citation.page}]` : ""}${s.isResult ? "  <=" : ""}`);
    console.log("  OKP:", render(card.insuranceCoverage.reason, lang));
    for (const d of card.doctorReasons) console.log("  doctor:", render(d.reason, lang));
    for (const c of card.conflicts) console.log("  conflict:", c.conflict.id, c.impactsThisPatient, render(c.applied, lang), "|", c.valueLabels?.map((l) => render(l, lang)).join(" / "));
    console.log("  cites:", card.citations.map((c) => `${c.docId} p${c.page ?? "-"}${c.provenance ? " r" + c.provenance.row : ""}`).join(", "));
    if (card.whereToCheck) console.log("  check:", render(card.whereToCheck, lang));
  }
  console.log("followUps:", result.followUps.map((f) => `${f.field}→${f.affectsVaccines}`).join(" ; "));
  if (result.coadministration) console.log("coadmin:", render(result.coadministration.reason, lang));
  for (const w of result.generalWarnings) console.log("warn:", render(w, lang));
}
console.log("others:", result.verdicts.slice(2).map((c) => `${c.vaccine}:${c.status}/${c.permission}`).join(" "));
