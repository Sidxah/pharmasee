/**
 * voice.ts: read-aloud of the patient explainer (Part A) through ElevenLabs text-to-speech (T10).
 *
 * - The browser sends vaccine ids and a language, never a text. The server looks the explainer up in
 *   knowledge.json and speaks exactly its stored sentences: nothing but the stored text can be voiced,
 *   and no consultation data (age, canton, history, "for you" line) reaches ElevenLabs.
 * - The API key stays here: it is sent in one request header and never returned, logged or put in an error.
 * - Worker-safe: `fetch` only. One call, no retry (a second paid generation for the same click is not wanted).
 */
import { VACCINE_IDS, type MandatoryLang, type PatientExplainer, type VaccineId } from "@/lib/contracts";

export const TTS_ENDPOINT = "https://api.elevenlabs.io/v1/text-to-speech";
/** Used when ELEVENLABS_VOICE_ID / ELEVENLABS_MODEL are not set (see the decision log for the choice). */
export const DEFAULT_VOICE_ID = "JBFqnCBsd6RMkjVDRZzb";
export const DEFAULT_MODEL_ID = "eleven_flash_v2_5";
const OUTPUT_FORMAT = "mp3_44100_128";
const TIMEOUT_MS = 20_000;
const LANGS: readonly MandatoryLang[] = ["de", "fr"];

export interface SpeechRequest {
  vaccines: VaccineId[];
  lang: MandatoryLang;
}

export type SpeechResult =
  | { ok: true; audio: ReadableStream<Uint8Array>; contentType: string }
  | { ok: false; reason: "bad_request" | "no_text" | "no_key" | "upstream" };

type Env = Record<string, string | undefined>;
type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** Strict shape: known vaccine ids (each once, order kept) and one of the two screen languages. */
export function parseSpeechRequest(body: unknown): SpeechRequest | null {
  if (typeof body !== "object" || body === null) return null;
  const { vaccines, lang, ...rest } = body as Record<string, unknown>;
  if (Object.keys(rest).length > 0) return null;
  if (!Array.isArray(vaccines) || vaccines.length === 0 || vaccines.length > VACCINE_IDS.length) return null;
  if (!vaccines.every((id): id is VaccineId => typeof id === "string" && (VACCINE_IDS as readonly string[]).includes(id))) return null;
  if (new Set(vaccines).size !== vaccines.length) return null;
  if (typeof lang !== "string" || !(LANGS as readonly string[]).includes(lang)) return null;
  return { vaccines, lang: lang as MandatoryLang };
}

/** The sentences spoken for one explainer, exactly as stored (same fields as the sheet, without the side-effects line). */
export function explainerSentences(explainer: PatientExplainer, lang: MandatoryLang): string[] {
  return [explainer.protectsAgainst[lang], explainer.whyRecommended[lang], explainer.nextStep?.[lang]].filter(
    (text): text is string => typeof text === "string" && text.trim() !== "",
  );
}

/** The text to speak: the stored sentences of each requested vaccine, in the order asked. null when one has no text. */
export function speechText(explainers: readonly PatientExplainer[], request: SpeechRequest): string | null {
  const parts: string[] = [];
  for (const vaccine of request.vaccines) {
    const explainer = explainers.find((item) => item.vaccine === vaccine);
    const sentences = explainer ? explainerSentences(explainer, request.lang) : [];
    if (sentences.length === 0) return null;
    parts.push(sentences.join("\n"));
  }
  return parts.join("\n\n");
}

async function storedExplainers(): Promise<readonly PatientExplainer[]> {
  const knowledge = (await import("@/knowledge/knowledge.json")).default as unknown as { patientExplainers: PatientExplainer[] };
  return knowledge.patientExplainers;
}

export interface SpeakDeps {
  env?: Env;
  fetch?: FetchLike;
  explainers?: () => Promise<readonly PatientExplainer[]>;
}

/** Speaks the stored explainer text. Never throws; never puts the key or the upstream body in the result. */
export async function speak(body: unknown, deps: SpeakDeps = {}): Promise<SpeechResult> {
  const request = parseSpeechRequest(body);
  if (!request) return { ok: false, reason: "bad_request" };
  const text = speechText(await (deps.explainers ?? storedExplainers)(), request);
  if (text === null) return { ok: false, reason: "no_text" };
  const env = deps.env ?? (process.env as Env);
  const key = env["ELEVENLABS_API_KEY"];
  if (!key) return { ok: false, reason: "no_key" };
  const voice = env["ELEVENLABS_VOICE_ID"] || DEFAULT_VOICE_ID;
  const model = env["ELEVENLABS_MODEL"] || DEFAULT_MODEL_ID;
  try {
    const response = await (deps.fetch ?? fetch)(`${TTS_ENDPOINT}/${encodeURIComponent(voice)}?output_format=${OUTPUT_FORMAT}`, {
      method: "POST",
      headers: { "xi-api-key": key, "content-type": "application/json", accept: "audio/mpeg" },
      body: JSON.stringify({ text, model_id: model, language_code: request.lang }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok || !response.body) return { ok: false, reason: "upstream" };
    return { ok: true, audio: response.body, contentType: response.headers.get("content-type") ?? "audio/mpeg" };
  } catch {
    return { ok: false, reason: "upstream" };
  }
}

const STATUS: Record<Exclude<SpeechResult, { ok: true }>["reason"], number> = { bad_request: 400, no_text: 404, no_key: 503, upstream: 502 };

/** The HTTP answer of POST /api/tts: the audio, or a short JSON error. Nothing is logged or cached. */
export async function speechResponse(body: unknown, deps: SpeakDeps = {}): Promise<Response> {
  const result = await speak(body, deps);
  if (!result.ok) return Response.json({ error: result.reason }, { status: STATUS[result.reason], headers: { "cache-control": "no-store" } });
  return new Response(result.audio, { status: 200, headers: { "content-type": result.contentType, "cache-control": "no-store" } });
}
