/**
 * Question parser of the mock backend: the local parser (src/engine/parse-local.ts, T09) on the mock
 * knowledge base. No model, no network.
 */
import type { Lang, ParsedQuestion } from "@/lib/contracts";
import { parseLocal } from "@/engine/parse-local";
import { mockKnowledgeBase } from "./knowledge";

export function mockParseQuestion(text: string, lang: Lang): Promise<ParsedQuestion> {
  return Promise.resolve(parseLocal(text, lang, mockKnowledgeBase));
}
