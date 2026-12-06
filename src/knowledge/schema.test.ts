import { describe, expect, it } from "vitest";

import type { KnowledgeBase } from "@/lib/contracts";
import { mockCantonPermissions, mockCantons } from "@/mocks/cantonal-rows";
import { Q, mockSource } from "@/mocks/citations";

import { knowledgeBaseSchema } from "./schema";

/** The smallest knowledge base that makes sense: one source, one rule, one cantonal row. */
function validKnowledgeBase(): KnowledgeBase {
  const row = mockCantonPermissions["ZH|tbe"];
  const canton = mockCantons.ZH;
  if (!row || !canton) throw new Error("fixture: cantonal row ZH|tbe not found");
  return structuredClone<KnowledgeBase>({
    schemaVersion: 1,
    knowledgeVersion: "0.0.0-test",
    sourcesSha256: "test",
    dataFreezeDate: "2026-12-02",
    defaultReferenceDate: "2026-12-05",
    sources: [mockSource("D01"), mockSource("T01"), mockSource("CANTON_ZH")],
    rules: [
      {
        id: "TBE.BOOST.10Y",
        type: "booster_every_n_years",
        layer: "recommendation",
        vaccine: "tbe",
        validFrom: null,
        validTo: null,
        citations: [...Q.tbeBoost],
        templateKey: "rule.booster_every_n_years",
        reviewStatus: "validated",
        reviewedBy: null,
        reviewedAt: null,
        notes: null,
        params: {
          intervalYears: 10,
          byAgeAtLastDose: [],
          modifiers: [],
          catchUpMissedBoosters: false,
          requiresPersistingRisk: false,
        },
      },
    ],
    cantonPermissions: { "ZH|tbe": row },
    cantons: { ZH: canton },
    nationalRules: [],
    conflicts: [],
    brandMappings: [],
    glossary: [],
    patientExplainers: [],
    changeLog: [],
    testScore: null,
  });
}

/** Paths of the issues, e.g. "cantonPermissions.ZH|tbe.canton". */
function issuePaths(value: unknown): string[] {
  const result = knowledgeBaseSchema.safeParse(value);
  return result.success ? [] : result.error.issues.map((issue) => issue.path.join("."));
}

describe("knowledgeBaseSchema", () => {
  it("accepts a valid knowledge base", () => {
    const result = knowledgeBaseSchema.safeParse(validKnowledgeBase());
    expect(result.success ? [] : result.error.issues).toEqual([]);
  });

  it("rejects an unknown canton code", () => {
    const kb = validKnowledgeBase() as unknown as {
      cantonPermissions: Record<string, { canton: string }>;
    };
    kb.cantonPermissions["ZH|tbe"]!.canton = "XX";
    expect(issuePaths(kb).some((path) => path.startsWith("cantonPermissions.ZH|tbe"))).toBe(true);
  });

  it("rejects a rule whose params do not match its type", () => {
    const kb = validKnowledgeBase() as unknown as { rules: { type: string }[] };
    kb.rules[0]!.type = "age_range"; // params stay those of booster_every_n_years
    expect(issuePaths(kb).some((path) => path.startsWith("rules.0.params"))).toBe(true);
  });

  it("rejects a citation without a quote", () => {
    const kb = validKnowledgeBase() as unknown as {
      rules: { citations: { quote?: string }[] }[];
    };
    delete kb.rules[0]!.citations[0]!.quote;
    expect(issuePaths(kb)).toContain("rules.0.citations.0.quote");
  });
});
