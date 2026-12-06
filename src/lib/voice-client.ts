/**
 * voice-client.ts: asks the server to read the patient explainer aloud (T10). The browser sends vaccine
 * ids and the language only; the server speaks the stored text (src/server/voice.ts). A failure of any
 * kind is "not available": the sheet stays readable, nothing else depends on the audio.
 */
import type { MandatoryLang, VaccineId } from "@/lib/contracts";

export const TTS_ROUTE = "/api/tts";
/** The server waits 20 s for ElevenLabs; 10 s more for the download of the audio. */
const TIMEOUT_MS = 30_000;

export type ReadAloudResult = { ok: true; audio: Blob } | { ok: false };

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export async function requestReadAloud(vaccines: readonly VaccineId[], lang: MandatoryLang, fetchImpl: FetchLike = fetch): Promise<ReadAloudResult> {
  if (vaccines.length === 0) return { ok: false };
  try {
    const response = await fetchImpl(TTS_ROUTE, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ vaccines, lang }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok || !(response.headers.get("content-type") ?? "").startsWith("audio/")) return { ok: false };
    const audio = await response.blob();
    return audio.size > 0 ? { ok: true, audio } : { ok: false };
  } catch {
    return { ok: false };
  }
}
