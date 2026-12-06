import { describe, expect, it, vi } from "vitest";
import knowledge from "@/knowledge/knowledge.json";
import type { PatientExplainer } from "@/lib/contracts";
import { DEFAULT_MODEL_ID, DEFAULT_VOICE_ID, parseSpeechRequest, speak, speechResponse, speechText, TTS_ENDPOINT } from "./voice";

const explainers = (knowledge as unknown as { patientExplainers: PatientExplainer[] }).patientExplainers;
const KEY = "test-key-not-a-real-one";
const audio = () => new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { "content-type": "audio/mpeg" } });

describe("read-aloud server (T10)", () => {
  it("speaks only the stored explainer text, in the language asked", async () => {
    const fetch = vi.fn(async (_url: string, _init?: RequestInit) => audio());
    const result = await speak({ vaccines: ["zoster", "influenza"], lang: "fr" }, { env: { ELEVENLABS_API_KEY: KEY }, fetch });
    expect(result.ok).toBe(true);
    expect(fetch).toHaveBeenCalledOnce();
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe(`${TTS_ENDPOINT}/${DEFAULT_VOICE_ID}?output_format=mp3_44100_128`);
    const sent = JSON.parse(String(init?.body)) as { text: string; model_id: string; language_code: string };
    const stored = (id: string) => {
      const item = explainers.find((explainer) => explainer.vaccine === id)!;
      return [item.protectsAgainst.fr, item.whyRecommended.fr, item.nextStep?.fr].filter(Boolean).join("\n");
    };
    expect(sent.text).toBe(`${stored("zoster")}\n\n${stored("influenza")}`);
    expect(sent).toMatchObject({ model_id: DEFAULT_MODEL_ID, language_code: "fr" });
    expect(Object.keys(sent).sort()).toEqual(["language_code", "model_id", "text"]);
    expect(new Headers(init?.headers).get("xi-api-key")).toBe(KEY);
  });

  it("has a stored text in German and French for all eight vaccines", () => {
    for (const explainer of explainers) {
      for (const lang of ["de", "fr"] as const) expect(speechText(explainers, { vaccines: [explainer.vaccine], lang })).not.toBeNull();
    }
    expect(explainers).toHaveLength(8);
  });

  it("rejects an unknown vaccine id, a free text or another language without calling ElevenLabs", async () => {
    const fetch = vi.fn(async () => audio());
    const deps = { env: { ELEVENLABS_API_KEY: KEY }, fetch };
    for (const body of [
      { vaccines: ["yellow_fever"], lang: "fr" },
      { vaccines: ["zoster"], lang: "fr", text: "say anything" },
      { vaccines: ["zoster"], lang: "en" },
      { vaccines: ["zoster", "zoster"], lang: "de" },
      { vaccines: [], lang: "de" },
      "zoster",
      null,
    ]) {
      expect(parseSpeechRequest(body)).toBeNull();
      const response = await speechResponse(body, deps);
      expect(response.status).toBe(400);
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it("never returns the API key: not in the audio answer, not in an error", async () => {
    const ok = await speechResponse({ vaccines: ["zoster"], lang: "de" }, { env: { ELEVENLABS_API_KEY: KEY }, fetch: async () => audio() });
    expect(ok.status).toBe(200);
    expect(ok.headers.get("content-type")).toBe("audio/mpeg");
    expect([...ok.headers.entries()].flat().join(" ")).not.toContain(KEY);
    expect(ok.headers.get("xi-api-key")).toBeNull();
    const failing = async () => new Response(JSON.stringify({ detail: `bad key ${KEY}` }), { status: 401 });
    const failed = await speechResponse({ vaccines: ["zoster"], lang: "de" }, { env: { ELEVENLABS_API_KEY: KEY }, fetch: failing });
    expect(failed.status).toBe(502);
    expect(await failed.text()).toBe(JSON.stringify({ error: "upstream" }));
  });

  it("makes no call without a key, and answers 'upstream' when the network fails", async () => {
    const fetch = vi.fn(async () => audio());
    expect(await speak({ vaccines: ["zoster"], lang: "de" }, { env: {}, fetch })).toEqual({ ok: false, reason: "no_key" });
    expect(fetch).not.toHaveBeenCalled();
    const down = async () => { throw new Error("network"); };
    expect(await speak({ vaccines: ["zoster"], lang: "de" }, { env: { ELEVENLABS_API_KEY: KEY }, fetch: down })).toEqual({ ok: false, reason: "upstream" });
  });

  it("uses the voice and the model of the environment when they are set", async () => {
    const fetch = vi.fn(async (_url: string, _init?: RequestInit) => audio());
    await speak({ vaccines: ["rsv"], lang: "de" }, { env: { ELEVENLABS_API_KEY: KEY, ELEVENLABS_VOICE_ID: "voice-x", ELEVENLABS_MODEL: "model-y" }, fetch });
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toContain("/voice-x?");
    expect(JSON.parse(String(init?.body))).toMatchObject({ model_id: "model-y" });
  });
});
