/** Question bar fallback (T09): local first, server only when unsure, local result on any failure. */
import { describe, expect, it, vi } from "vitest";
import type { LlmCallMeta } from "@/lib/contracts";
import { mockKnowledgeBase as kb } from "@/mocks/knowledge";
import { parseQuestionWithFallback } from "./question-client";

const meta: LlmCallMeta = { provider: "nebius", model: "m", latencyMs: 900, retries: 0, fallbackUsed: false, error: null };
const fields = { vaccines: ["zoster"], outOfScopeVaccineRaw: null, ageYears: 70, canton: "VD", pregnant: null, immunodeficiency: false, asksForBrand: false, types: ["is_due"] };
const answer = (body: unknown, ok = true) => vi.fn(async () => new Response(JSON.stringify(body), { status: ok ? 200 : 500 }));

describe("parseQuestionWithFallback", () => {
  it("a complete local parse never calls the server", async () => {
    const fetcher = answer({ fields, model: meta });
    const parsed = await parseQuestionWithFallback("rappel tétanos, 67 ans, Neuchâtel", "fr", kb, fetcher);
    expect(fetcher).not.toHaveBeenCalled();
    expect(parsed.parser).toBe("local");
  });

  it("an unsure local parse is filled by the server's fields", async () => {
    const parsed = await parseQuestionWithFallback("Quoi pour ma voisine septuagénaire à Lausanne ?", "fr", kb, answer({ fields, model: meta }));
    expect(parsed.parser).toBe("llm");
    expect(parsed.vaccines).toEqual(["zoster"]);
    expect(parsed.ageYears).toBe(70);
    expect(parsed.canton).toBe("VD");
    expect(parsed.situations.immunodeficiency).toBeUndefined(); // the model's "false" is never kept: the engine still asks
  });

  it("the model asks for a brand: the refusal is the template, not model text", async () => {
    const parsed = await parseQuestionWithFallback("Lequel est le meilleur ?", "fr", kb, answer({ fields: { ...fields, asksForBrand: true }, model: meta }));
    expect(parsed.refusal?.message.key).toBe("refusal.brand_choice");
  });

  it("server down, error or no fields: the local result, nothing guessed", async () => {
    const text = "Was empfehlen Sie?";
    const local = await parseQuestionWithFallback(text, "de", kb, vi.fn(async () => { throw new Error("offline"); }));
    expect(local.parser).toBe("local");
    expect((await parseQuestionWithFallback(text, "de", kb, answer({}, false))).parser).toBe("local");
    expect((await parseQuestionWithFallback(text, "de", kb, answer({ unexpected: true }))).parser).toBe("local"); // malformed 200
    const empty = await parseQuestionWithFallback(text, "de", kb, answer({ fields: null, model: { ...meta, fallbackUsed: true, error: "timeout" } }));
    expect(empty.vaccines).toEqual([]);
    expect(empty.model.error).toBe("timeout");
  });
});
