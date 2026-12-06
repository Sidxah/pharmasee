/**
 * A cited passage in the language of the screen, read from knowledge.json (pipeline/translations/quotes.jsonl).
 * The engine is not involved: these tests only prove which text the screen is given.
 */
import { describe, expect, it } from "vitest";

import knowledge from "@/knowledge/knowledge.json";
import type { Citation, KnowledgeBase } from "@/lib/contracts";
import { passageIn } from "@/lib/passages";

const kb = knowledge as unknown as KnowledgeBase;

function citations(of: KnowledgeBase): Citation[] {
  const found: Citation[] = [];
  const walk = (value: unknown): void => {
    if (Array.isArray(value)) value.forEach(walk);
    else if (value && typeof value === "object") {
      const row = value as Record<string, unknown>;
      if (typeof row["quote"] === "string" && "docId" in row && "quoteLang" in row) found.push(row as unknown as Citation);
      Object.values(row).forEach(walk);
    }
  };
  walk({ ...of, quoteVariants: [] });
  return found;
}

const digits = (text: string) => (text.match(/\d+/g) ?? []).sort().join(" ");

describe("passageIn", () => {
  const plan = citations(kb).filter((citation) => citation.docId === "D01");

  it("gives every passage of the German plan from the official French plan, same page", () => {
    expect(plan.length).toBeGreaterThan(0);
    for (const stored of plan) {
      const passage = passageIn(kb, stored, "fr");
      expect(passage.kind).toBe("official");
      expect(passage.original).toBe(stored);
      expect(passage.shown.docId).toBe("D06");
      expect(passage.shown.quoteLang).toBe("fr");
      expect(passage.shown.page).toBe(stored.page);
    }
  });

  it("the French passages carry the numbers of the German ones, apart from the differences listed by the validator", () => {
    const different = plan.filter((stored) => digits(passageIn(kb, stored, "fr").shown.quote) !== digits(stored.quote));
    // "32 + 0 / 7" for "32+0" (D06 p10) and "cet âge" for "65 Jahren" (D06 p15): the official wording, read by a person
    expect(new Set(different.map((stored) => `p${stored.page}`))).toEqual(new Set(["p10", "p15"]));
  });

  it("gives the stored passage itself in its own language", () => {
    const stored = plan[0]!;
    expect(passageIn(kb, stored, "de")).toEqual({ shown: stored, kind: "original", original: null });
  });

  it("falls back to the stored passage when the knowledge base holds no passage in that language", () => {
    const stored = plan[0]!;
    expect(passageIn(kb, stored, "it")).toEqual({ shown: stored, kind: "original", original: null });
    expect(passageIn({ ...kb, quoteVariants: [] }, stored, "fr").kind).toBe("original");
    const { quoteVariants: _none, ...without } = kb;
    expect(passageIn(without, stored, "fr").kind).toBe("original");
  });

  it("a translation keeps the document, page, version and date of the stored passage", () => {
    const stored = citations(kb).find((citation) => citation.docId === "T01")!;
    const withTranslation: KnowledgeBase = {
      ...kb,
      quoteVariants: [{ of: { docId: stored.docId, page: stored.page, quote: stored.quote }, lang: "fr", quote: "texte traduit", official: false, citation: null }],
    };
    const passage = passageIn(withTranslation, stored, "fr");
    expect(passage.kind).toBe("translated");
    expect(passage.shown).toEqual({ ...stored, quote: "texte traduit", quoteLang: "fr" });
    expect(passage.original).toBe(stored);
  });
});
