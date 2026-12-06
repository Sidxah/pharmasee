import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readOnePage } from "./booklet";

const image = { name: "page.jpg", mimeType: "image/jpeg" as const, dataBase64: "AAAA" };

const page = (over: Record<string, unknown> = {}) => ({
  formLanguage: "fr",
  coverage: "complete",
  photoQuality: "good",
  header: { nameRaw: null, addressRaw: null, birthDateRaw: null, sexRaw: null, postcodeRaw: null, allergiesRaw: null, remarksRaw: null },
  headerConfidence: { birthDate: "low", postcode: "low" },
  sections: [{ headingRaw: "Grippe", pageNumber: 3, rows: 1 }],
  lines: [
    {
      sectionHeadingRaw: "Grippe",
      rowIndex: 0,
      dateRaw: "03.11.2025",
      productRaw: "Comirnaty",
      lotRaw: null,
      entrySource: "handwritten",
      confidence: { date: "high", product: "high", lot: "n/a", overall: "high" },
    },
  ],
  ...over,
});

const answer = (body: unknown) =>
  new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(body) } }] }), { status: 200 });

let fetchMock: ReturnType<typeof vi.fn>;
const env = { NEBIUS_MODEL: "moonshotai/Kimi-K3" };
beforeEach(() => {
  vi.stubEnv("NEBIUS_API_KEY", "test-key");
  vi.stubEnv("NEBIUS_MODEL", "moonshotai/Kimi-K3");
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("readBookletPage", () => {
  it("rejects a request with 2 images (one page per call)", async () => {
    await expect(readOnePage({ images: [image, image] }, env)).rejects.toThrow();
    await expect(readOnePage({ images: [{ ...image, dataBase64: "not base64!" }] }, env)).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects a reading with an unknown key (strict schema -> fallback, no lines)", async () => {
    fetchMock.mockImplementation(async () => answer({ ...page(), verdict: "due" }));
    const reading = await readOnePage({ images: [image] }, env);
    expect(reading.model.fallbackUsed).toBe(true);
    expect(reading.lines).toEqual([]);
  });

  it("keeps null fields as null and the COVID line in the flu section as written", async () => {
    fetchMock.mockResolvedValueOnce(answer(page()));
    const reading = await readOnePage({ images: [image] }, env);
    expect(reading.header.birthDateRaw).toBeNull();
    expect(reading.lines[0]).toMatchObject({ sectionType: "influenza", productRaw: "Comirnaty", lotRaw: null });
  });

  it("returns status timeout with no lines on fallback", async () => {
    fetchMock.mockRejectedValue(new DOMException("timed out", "TimeoutError"));
    const reading = await readOnePage({ images: [image] }, env);
    expect(reading).toMatchObject({ status: "timeout", lines: [], model: { fallbackUsed: true } });
  });

  it("sends each model its measured reasoning setting and re-reads with the check model", async () => {
    fetchMock.mockImplementation(async () => answer(page()));
    const reading = await readOnePage({ images: [image] }, { ...env, NEBIUS_MODEL_CHECK: "thinkingmachines/Inkling-2-Small" });
    const bodies = fetchMock.mock.calls.map(([, init]) => JSON.parse((init as { body: string }).body));
    expect(bodies.map((b) => [b.model, b.reasoning_effort])).toEqual([
      ["moonshotai/Kimi-K3", "low"],
      ["thinkingmachines/Inkling-2-Small", "none"],
    ]);
    expect(reading.lines[0]!.fieldWarnings).toEqual([]); // both read the same
  });
});
