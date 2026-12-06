/** Server parser (T09): the request is checked, the model's answer goes through zod, a failure gives no fields. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { parseQuestionOnServer } from "./parse-question";

afterEach(() => vi.unstubAllGlobals());
const env = { NEBIUS_API_KEY: "test-key", NEBIUS_MODEL: "m" };
const reply = (content: string) =>
  vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content } }], usage: { prompt_tokens: 1, completion_tokens: 1 } }), { status: 200 }));

describe("parseQuestionOnServer", () => {
  it("rejects an empty or oversized question before any call", async () => {
    await expect(parseQuestionOnServer({ text: " ", uiLang: "fr" }, env)).rejects.toThrow();
    await expect(parseQuestionOnServer({ text: "x".repeat(1001), uiLang: "fr" }, env)).rejects.toThrow();
  });

  it("returns the fields of a valid answer", async () => {
    vi.stubEnv("NEBIUS_API_KEY", "test-key");
    vi.stubEnv("NEBIUS_MODEL", "m");
    const fields = { vaccines: ["influenza"], outOfScopeVaccineRaw: null, ageYears: 80, canton: "GE", pregnant: null, immunodeficiency: null, asksForBrand: false, types: ["is_due"] };
    vi.stubGlobal("fetch", reply(JSON.stringify(fields)));
    const result = await parseQuestionOnServer({ text: "grippe octogénaire genevois", uiLang: "fr" }, env);
    expect(result.fields).toEqual(fields);
  });

  it("an answer outside the enums gives no fields (fallback), never a guessed value", async () => {
    vi.stubEnv("NEBIUS_API_KEY", "test-key");
    vi.stubEnv("NEBIUS_MODEL", "m");
    vi.stubGlobal("fetch", reply(JSON.stringify({ vaccines: ["yellow_fever"], canton: "XX" })));
    const result = await parseQuestionOnServer({ text: "?", uiLang: "de" }, env);
    expect(result.fields).toBeNull();
    expect(result.model.fallbackUsed).toBe(true);
  });
});
