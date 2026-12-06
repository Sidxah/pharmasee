/**
 * The mock backend of the facade src/lib/engine.ts. The UI never imports this folder directly.
 * `knowledgeVersion` ends with "-mock": the UI shows a MOCK badge on every screen.
 */
import type { EngineBackend } from "@/lib/engine";
import { mockDemoBooklets, mockEvaluateBooklet, mockReadBooklet } from "./booklets";
import { mockEvaluateConsultation } from "./consultation";
import { mockKnowledgeBase } from "./knowledge";
import { mockParseQuestion } from "./questions";

export const mockBackend: EngineBackend = {
  knowledgeBase: mockKnowledgeBase,
  parseQuestion: mockParseQuestion,
  evaluateConsultation: mockEvaluateConsultation,
  getDemoBooklets: mockDemoBooklets,
  readBooklet: mockReadBooklet,
  evaluateBooklet: mockEvaluateBooklet,
};
