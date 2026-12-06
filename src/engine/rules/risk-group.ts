/**
 * risk_group: an indication that depends on a situation or condition, optionally inside an age band.
 * Sentence parameters: { situations } = the matched situation flags, comma-separated.
 * Citation convention: when a single-tier rule has one more citation than conditions, citations[0]
 * introduces the list and citations[i + 1] is the passage of anyOf[i]; only matched passages are cited.
 */
import type { Citation, RecommendationLevel, RiskGroupRule, TemplateRef } from "@/lib/contracts";
import { ageInBand, anyOf, type Tri } from "../conditions";
import { sentence, step, type EngineContext, type RuleOutcome } from "../types";

export interface RiskGroupValue {
  level: RecommendationLevel | null;
  referToDoctor: boolean;
  matched: string[];
  reason: TemplateRef;
}

export function evaluateRiskGroup(rule: RiskGroupRule, context: EngineContext): RuleOutcome<RiskGroupValue> {
  let applies: Tri = 0;
  let level: RecommendationLevel | null = null;
  let referToDoctor = false;
  const matched: string[] = [];
  const matchedCitations: Citation[] = [];
  const tiers = rule.params.tiers;

  for (const tier of tiers) {
    const band = ageInBand(context.age, tier.minAgeYears, tier.maxAgeYearsExclusive);
    if (band === 0) continue;
    const conditions = tier.anyOf === "all" ? null : tier.anyOf;
    const summary = conditions === null ? null : anyOf(conditions, context.facts);
    const holds: Tri = summary === null ? 1 : summary.result;
    if (band === 1 && holds === 1) {
      applies = 1;
      level = level ?? tier.level;
      referToDoctor = referToDoctor || tier.referToDoctor;
      if (conditions !== null && summary !== null) {
        const aligned = tiers.length === 1 && rule.citations.length === conditions.length + 1;
        for (const condition of summary.matched) {
          if (!matched.includes(condition.fact)) matched.push(condition.fact);
          const citation = aligned ? rule.citations[conditions.indexOf(condition) + 1] : undefined;
          if (citation) matchedCitations.push(citation);
        }
      }
    } else if (applies !== 1 && holds !== 0) {
      applies = -1;
    }
  }

  const header = rule.citations[0];
  const citations =
    applies === 1 && matchedCitations.length > 0 && header ? [header, ...matchedCitations] : rule.citations;
  const reason = sentence(rule.templateKey, { situations: matched.join(",") });
  const steps =
    applies === 1 ? [step("select_rule", reason, { ruleId: rule.id, citation: citations[1] ?? citations[0] ?? null })] : [];
  return { ruleId: rule.id, applies, value: { level, referToDoctor, matched, reason }, steps, citations };
}
