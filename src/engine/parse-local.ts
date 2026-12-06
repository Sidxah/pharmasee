/**
 * parse-local.ts: the question bar's first parser (T09). Keyword matching only: no model, no network.
 * It fills structured fields; the answer always comes from the engine and the i18n templates.
 * Holds words only, never a medical number. When it is unsure (`confidence: "low"` or `unparsed`),
 * the facade asks the server parser (`/api/parse`) to fill the empty fields.
 */
import {
  CANTON_CODES,
  type CantonCode,
  type KnowledgeBase,
  type Lang,
  type LlmCallMeta,
  type ParsedQuestion,
  type QuestionType,
  type QuestionTypeName,
  type Refusal,
  type SituationFlag,
  type TriState,
  type VaccineId,
} from "@/lib/contracts";
import { ref } from "@/i18n/answers";

const NO_MODEL: LlmCallMeta = { provider: "none", model: null, latencyMs: null, retries: 0, fallbackUsed: false, error: null };

/** Question types in their numeric order (type = index + 1). */
export const QUESTION_TYPE_NAMES: QuestionTypeName[] = [
  "is_due",
  "which_vaccines",
  "pharmacy_allowed_in_canton",
  "doctor_or_medical_order_needed",
  "next_dose_date",
  "okp_covered",
  "why",
  "booklet_status",
  "explain_to_patient",
  "coadministration",
];

export function questionType(name: QuestionTypeName): { type: QuestionType; name: QuestionTypeName } {
  return { type: (QUESTION_TYPE_NAMES.indexOf(name) + 1) as QuestionType, name };
}

/** Lower case, accents removed: "Zürich" -> "zurich", "Neuchâtel" -> "neuchatel". */
function simplify(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

const VACCINE_WORDS: [VaccineId, RegExp][] = [
  ["influenza", /grippe|influenza|\bflu\b/],
  ["covid19", /covid|corona/],
  ["tbe", /fsme|zecken|tique|encephalite|\btbe\b/],
  ["zoster", /gurtelrose|zoster|zona\b|shingles/],
  ["dtp_booster", /starrkrampf|tetanus|tetanos|diphther|diphter|keuchhusten|coqueluche|pertussis/],
  ["pneumococcal", /pneumokokk|pneumocoq|pneumococc/],
  ["meningococcal", /meningokokk|meningocoq|meningococc/],
  ["rsv", /\brsv\b|\bvrs\b/],
];

/**
 * Listed in the order the answer screen shows them (GSK example: coadministration, covered, canton).
 * Tested on the lower-cased text WITH accents ("dû" must not match the article "du").
 */
const TYPE_WORDS: [QuestionTypeName, RegExp][] = [
  ["coadministration", /zusammen|gleichzeitig|ensemble|même jour|en même temps|together|same day/],
  ["okp_covered", /bezahlt|übernommen|krankenkasse|\bokp\b|rembours|pris en charge|prise en charge|covered/],
  ["pharmacy_allowed_in_canton", /kanton|canton|darf ich|darf die apotheke|puis-je|peut-elle|may i|am i allowed/],
  ["is_due", /fällig|dû|\bdue\b/],
  ["next_dose_date", /\bwann\b|\bquand\b|\bwhen\b/],
];

const CANTON_NAMES: [CantonCode, RegExp][] = [
  ["ZH", /\bzurich\b/],
  ["BE", /\bbern\b|\bberne\b/],
  ["LU", /\bluzern\b|\blucerne\b/],
  ["FR", /\bfreiburg\b|\bfribourg\b/],
  ["SO", /\bsolothurn\b|\bsoleure\b/],
  ["BS", /\bbasel-stadt\b|\bbale-ville\b/],
  ["BL", /\bbasel-landschaft\b|\bbaselland\b|\bbale-campagne\b/],
  ["SH", /\bschaffhausen\b|\bschaffhouse\b/],
  ["SG", /\bst\.? ?gallen\b|\bsaint-gall\b/],
  ["GR", /\bgraubunden\b|\bgrisons\b/],
  ["AG", /\baargau\b|\bargovie\b/],
  ["TG", /\bthurgau\b|\bthurgovie\b/],
  ["TI", /\btessin\b|\bticino\b/],
  ["VD", /\bwaadt\b|\bvaud\b/],
  ["VS", /\bwallis\b|\bvalais\b/],
  ["NE", /\bneuenburg\b|\bneuchatel\b/],
  ["GE", /\bgenf\b|\bgeneve\b/],
  ["JU", /\bjura\b/],
  ["SZ", /\bschwyz\b/],
  ["GL", /\bglarus\b|\bglaris\b/],
  ["ZG", /\bkanton zug\b|\bzoug\b/],
  ["OW", /\bobwalden\b|\bobwald\b/],
  ["NW", /\bnidwalden\b|\bnidwald\b/],
  ["UR", /\bkanton uri\b|\bcanton d'uri\b/],
  ["AR", /\bausserrhoden\b|\brhodes-exterieures\b/],
  ["AI", /\binnerrhoden\b|\brhodes-interieures\b/],
];

/** Vaccines outside the eight of the case: the tool says "I don't know" and where to check. */
const OUT_OF_SCOPE = /gelbfieber|fievre jaune|yellow fever|tollwut|\brage\b|rabies|typhus|typhoide/;

export function findCanton(original: string): CantonCode | null {
  // A canton code written in capitals ("Kanton ZH", "canton NE").
  for (const token of original.match(/\b[A-Z]{2}\b/g) ?? []) {
    const code = CANTON_CODES.find((item) => item === token);
    if (code) return code;
  }
  const simple = simplify(original);
  return CANTON_NAMES.find(([, pattern]) => pattern.test(simple))?.[0] ?? null;
}

/** Refusal shells: the message is always a template, whatever found the reason (this parser or the server's). */
export function refusalFor(reason: "brand_choice" | "diagnosis" | "out_of_scope_vaccine", kb: KnowledgeBase, raw = ""): Refusal {
  if (reason === "brand_choice") {
    const url = kb.sources.find((source) => source.id === "L02")?.url ?? null;
    return { reason, message: ref("refusal.brand_choice", {}), whereToCheck: url ? ref("check.product_information", { url }) : null };
  }
  if (reason === "diagnosis") return { reason, message: ref("refusal.diagnosis", {}), whereToCheck: null };
  return { reason, message: ref("refusal.out_of_scope_vaccine", { raw }), whereToCheck: ref("check.travel_medicine", {}) };
}

export function parseLocal(text: string, uiLang: Lang, kb: KnowledgeBase): ParsedQuestion {
  const simple = simplify(text);
  const vaccines = VACCINE_WORDS.filter(([, pattern]) => pattern.test(simple)).map(([id]) => id);
  const ageMatch = /\b(\d{1,3})\s*-?\s*(?:jahre|jahrig|ans\b|an\b|years|year-old|yo\b)/.exec(simple);
  const ageYears = ageMatch?.[1] ? Number(ageMatch[1]) : null;
  const canton = findCanton(text);

  const situations: Partial<Record<SituationFlag, TriState>> = {};
  if (/schwanger|enceinte|pregnan/.test(simple)) situations.pregnant = "yes";
  if (/immunschw|immunsuppr|immunodefici|immunodepr/.test(simple)) situations.immunodeficiency = "yes";

  const lower = text.toLowerCase();
  const matched = TYPE_WORDS.filter(([, pattern]) => pattern.test(lower)).map(([name]) => name);
  const names: QuestionTypeName[] = matched.length > 0 ? matched : vaccines.length > 0 ? ["is_due"] : ["which_vaccines"];

  const outOfScope = OUT_OF_SCOPE.exec(simple)?.[0] ?? null;
  const refusal = /\bmarken?\b|\bmarques?\b|\bbrands?\b/.test(simple)
    ? refusalFor("brand_choice", kb)
    : /diagnos/.test(simple)
      ? refusalFor("diagnosis", kb)
      : outOfScope
        ? refusalFor("out_of_scope_vaccine", kb, outOfScope)
        : null;
  const understood = [ageYears !== null, canton !== null, vaccines.length > 0].filter(Boolean).length;

  return {
    status: "ok",
    types: names.map(questionType),
    vaccines,
    outOfScopeVaccineRaw: outOfScope,
    ageYears,
    canton,
    situations,
    indication: null,
    questionLang: uiLang,
    refusal,
    // A refusal or an out-of-scope vaccine is a complete answer: no server call for it.
    confidence: refusal ? "high" : understood === 3 ? "high" : understood === 0 ? "low" : "medium",
    unparsed: [],
    parser: "local",
    model: NO_MODEL,
  };
}
