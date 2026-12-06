/**
 * question-client.ts: the question bar's parser (T09). The local parser answers first; only when it is
 * unsure does the browser ask /api/parse, and the model's fields fill what the local parser left empty.
 * The model never writes a sentence (refusals are templates) and its failure leaves the local result.
 */
import type { KnowledgeBase, Lang, ParsedQuestion, SituationFlag, TriState } from "@/lib/contracts";
import { parseLocal, questionType, refusalFor } from "@/engine/parse-local";
import type { ParseQuestionResponse } from "@/server/parse-question";

export const PARSE_ROUTE = "/api/parse";
/** The server makes at most two 20 s attempts (src/server/llm.ts, D22); 5 s more for the network. */
const TIMEOUT_MS = 45_000;

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** Local fields win; the model fills only the empty ones. */
export function mergeParsed(local: ParsedQuestion, server: ParseQuestionResponse, kb: KnowledgeBase): ParsedQuestion {
  const fields = server.fields;
  if (!fields) return { ...local, model: server.model };
  const situations: Partial<Record<SituationFlag, TriState>> = { ...local.situations };
  // Only a stated "yes" is taken from the model: its "false" may be a default, and a guessed "no"
  // would silence the engine's follow-up question on a safety fact.
  const fill = (flag: SituationFlag, value: boolean | null) => {
    if (situations[flag] === undefined && value === true) situations[flag] = "yes";
  };
  fill("pregnant", fields.pregnant);
  fill("immunodeficiency", fields.immunodeficiency);

  const outOfScope = local.outOfScopeVaccineRaw ?? fields.outOfScopeVaccineRaw;
  const refusal =
    local.refusal ??
    (fields.asksForBrand ? refusalFor("brand_choice", kb) : outOfScope ? refusalFor("out_of_scope_vaccine", kb, outOfScope) : null);
  const vaccines = local.vaccines.length > 0 ? local.vaccines : fields.vaccines;
  const ageYears = local.ageYears ?? fields.ageYears;
  const canton = local.canton ?? fields.canton;
  const understood = [ageYears !== null, canton !== null, vaccines.length > 0].filter(Boolean).length;
  return {
    ...local,
    types: local.confidence === "low" && fields.types.length > 0 ? fields.types.map((name) => questionType(name as never)) : local.types,
    vaccines,
    outOfScopeVaccineRaw: outOfScope,
    ageYears,
    canton,
    situations,
    refusal,
    confidence: refusal ? "high" : understood === 3 ? "high" : understood === 0 ? "low" : "medium",
    parser: "llm",
    model: server.model,
  };
}

export async function parseQuestionWithFallback(text: string, lang: Lang, kb: KnowledgeBase, fetchImpl: FetchLike = fetch): Promise<ParsedQuestion> {
  const local = parseLocal(text, lang, kb);
  if (local.confidence !== "low" && local.unparsed.length === 0) return local;
  try {
    const response = await fetchImpl(PARSE_ROUTE, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text, uiLang: lang }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) return local;
    const body = (await response.json()) as Partial<ParseQuestionResponse> | null;
    if (!body || typeof body !== "object" || !body.model || typeof body.model !== "object" || !("fields" in body)) return local;
    return mergeParsed(local, body as ParseQuestionResponse, kb);
  } catch {
    return local; // the chips stay editable; nothing is guessed
  }
}
