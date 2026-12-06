/**
 * passages.ts: a cited passage in the language of the screen (display only).
 *
 * The engine keeps the stored citation (checked verbatim by the pipeline). Just before showing it, the
 * screen asks for the same passage in its language: the official text in that language when one exists
 * (e.g. the French vaccination plan for a passage of the German one), else our translation, else the
 * stored passage itself. No sentence is written here: every text comes from `knowledge.json`.
 */
import type { Citation, KnowledgeBase, Lang, QuoteVariant } from "./contracts";

export interface Passage {
  /** What the screen shows. For an official text: its own document, page, version and date. */
  shown: Citation;
  /** "original": the stored passage; "official": an official text in `lang`; "translated": our translation. */
  kind: "original" | "official" | "translated";
  /** The stored citation when `shown` is another text (one click away on screen), else null. */
  original: Citation | null;
}

const keyOf = (docId: string, page: number | null, quote: string, lang: Lang): string =>
  [docId, page ?? "", lang, quote].join("\u0000");

const indexes = new WeakMap<KnowledgeBase, Map<string, QuoteVariant>>();

function indexOf(kb: KnowledgeBase): Map<string, QuoteVariant> {
  let index = indexes.get(kb);
  if (!index) {
    index = new Map((kb.quoteVariants ?? []).map((v) => [keyOf(v.of.docId, v.of.page, v.of.quote, v.lang), v]));
    indexes.set(kb, index);
  }
  return index;
}

/**
 * A cell text of the cantonal table (status label, note) in `lang`, for the places that show the bare
 * value without its citation (the value of a conflict side). The text itself when no passage exists.
 */
export function tableTextIn(kb: KnowledgeBase, text: string, lang: Lang): string {
  return indexOf(kb).get(keyOf("T01", null, text, lang))?.quote ?? text;
}

/** The passage of `citation` to show in `lang`, read from `kb.quoteVariants`. */
export function passageIn(kb: KnowledgeBase, citation: Citation, lang: Lang): Passage {
  if (citation.quoteLang === lang) return { shown: citation, kind: "original", original: null };
  const variant = indexOf(kb).get(keyOf(citation.docId, citation.page, citation.quote, lang));
  if (!variant) return { shown: citation, kind: "original", original: null };
  if (variant.official && variant.citation) return { shown: variant.citation, kind: "official", original: citation };
  return { shown: { ...citation, quote: variant.quote, quoteLang: lang }, kind: "translated", original: citation };
}
