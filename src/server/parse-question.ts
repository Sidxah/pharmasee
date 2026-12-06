/**
 * Question parser fallback (T09): asked only when the local parser is unsure. The model maps the
 * question to fixed fields (enums, one age); it writes no sentence. A slow, down or confused model
 * gives `fields: null` and the browser keeps the local result (D22). Nothing is logged.
 */
import { z } from "zod";
import { CANTON_CODES, LANGS, VACCINE_IDS, type LlmCallMeta, type ParseQuestionRequest } from "@/lib/contracts";
import { QUESTION_TYPE_NAMES } from "@/engine/parse-local";
import { callNebiusJson } from "./llm";
import { MODEL_SETTINGS } from "./booklet";

export const parseQuestionRequestSchema = z
  .object({ text: z.string().trim().min(1).max(1000), uiLang: z.enum([...LANGS, "en", "it"]) })
  .strict();

const fieldsSchema = z.object({
  vaccines: z.array(z.enum(VACCINE_IDS)),
  outOfScopeVaccineRaw: z.string().max(100).nullable(),
  ageYears: z.number().int().min(0).max(120).nullable(),
  canton: z.enum(CANTON_CODES).nullable(),
  pregnant: z.boolean().nullable(),
  immunodeficiency: z.boolean().nullable(),
  asksForBrand: z.boolean(),
  types: z.array(z.enum(QUESTION_TYPE_NAMES as [string, ...string[]])),
});
export type LlmQuestionFields = z.infer<typeof fieldsSchema>;

export interface ParseQuestionResponse {
  fields: LlmQuestionFields | null;
  model: LlmCallMeta;
}

const SYSTEM = `You map a Swiss pharmacist's question (German, French, Italian or English) to JSON fields. Answer the JSON object only:
{"vaccines": [ids among ${VACCINE_IDS.join(", ")}; dT/tetanus/diphtheria/pertussis booster = dtp_booster],
 "outOfScopeVaccineRaw": the vaccine named as written if it is none of these ids (e.g. yellow fever), else null,
 "ageYears": the patient's age in years if written, else null,
 "canton": two-letter Swiss canton code (${CANTON_CODES.join(", ")}) if a canton, town or postcode names one with certainty, else null,
 "pregnant": true/false if stated, else null,
 "immunodeficiency": true/false if stated, else null,
 "asksForBrand": true if the question asks to choose or compare brands,
 "types": what is asked, among ${QUESTION_TYPE_NAMES.join(", ")}}
Never guess: a field that is not written in the question is null or empty.`;

export async function parseQuestionOnServer(req: ParseQuestionRequest, env: Record<string, string | undefined> = process.env): Promise<ParseQuestionResponse> {
  const data = parseQuestionRequestSchema.parse(req);
  const model = env["NEBIUS_MODEL"];
  const answer = await callNebiusJson({
    system: SYSTEM,
    content: [{ type: "text", text: data.text }],
    schema: fieldsSchema,
    maxTokens: 400,
    extraBody: model ? MODEL_SETTINGS[model] : undefined,
  });
  return answer.ok ? { fields: answer.data, model: answer.meta } : { fields: null, model: answer.meta };
}
