/**
 * schema.ts: zod mirror of `KnowledgeBase` (src/lib/contracts.ts) and of all its sub-types.
 *
 * - contracts.ts is the source of truth. This file must never add or rename a field.
 * - Every object is strict: an unknown key is rejected, so a typo in knowledge.json fails `kb:check`.
 * - The mirror is checked in BOTH directions at compile time (see `_mirrorIsExact` at the bottom):
 *   if contracts.ts and this file drift apart, `tsc` fails.
 * - Unions that have no runtime list in contracts.ts (SituationFlag, Antigen, ...) are listed here.
 * - Pure module: no I/O, no fetch, no env access.
 */
import { z } from "zod";
import {
  CANTON_CODES,
  RULE_TYPES,
  VACCINE_IDS,
  type CantonPermission,
  type Citation,
  type Conflict,
  type KnowledgeBase,
  type LocalizedText,
  type PatientExplainer,
  type Rule,
  type TemplateRef,
} from "@/lib/contracts";

// ───────────────────────────── Scalars ─────────────────────────────

/** "YYYY-MM-DD" */
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "expected YYYY-MM-DD");
/** "YYYY", "YYYY-MM" or "YYYY-MM-DD" */
const partialIsoDate = z
  .string()
  .regex(/^\d{4}(-\d{2}(-\d{2})?)?$/, "expected YYYY, YYYY-MM or YYYY-MM-DD");

const lang = z.enum(["de", "fr", "en", "it"]);
const datePrecision = z.enum(["day", "month", "year", "unknown"]);
const vaccineId = z.enum(VACCINE_IDS);
const cantonCode = z.enum(CANTON_CODES);

const templateParams = z.record(
  z.string(),
  z.union([z.string(), z.number(), z.boolean(), z.null()]),
);
const templateRef = z.strictObject({ key: z.string().min(1), params: templateParams });

const localizedText = z.strictObject({
  de: z.string().min(1),
  fr: z.string().min(1),
  en: z.string().exactOptional(),
  it: z.string().exactOptional(),
});

export const SITUATION_FLAGS = [
  "pregnant",
  "postpartum_lt_4_weeks",
  "immunodeficiency",
  "immunosuppressive_therapy",
  "hiv",
  "cancer_active_treatment",
  "lymphoma_leukemia_myeloma",
  "transplant_sot",
  "transplant_hsct",
  "autoimmune_disease",
  "asplenia",
  "complement_deficiency",
  "chronic_heart_disease",
  "chronic_lung_disease",
  "copd",
  "asthma_severe",
  "diabetes",
  "chronic_kidney_disease",
  "chronic_liver_disease",
  "neuromuscular_disease",
  "obesity_bmi_ge_35",
  "obesity_bmi_ge_40",
  "trisomy_21",
  "celiac_disease",
  "cochlear_implant",
  "csf_leak_or_skull_base_fracture",
  "frail",
  "nursing_home_resident",
  "healthcare_worker",
  "contact_infant_lt_6_months",
  "contact_high_risk_person",
  "poultry_or_wild_bird_contact",
  "lives_or_stays_in_tbe_risk_area",
  "tick_exposure",
  "travel_planned",
  "post_exposure",
  "injury_wound",
  "anaphylaxis_prior_vaccine",
  "acute_severe_illness",
  "active_zoster",
] as const;
const situationFlag = z.enum(SITUATION_FLAGS);

export const CLINICAL_KEYS = [
  "nyhaClass",
  "goldStage",
  "gfrMlMin",
  "cd4PerMicroL",
  "bmi",
  "hba1cPercent",
  "prednisoloneMgPerDay",
] as const;

export const ANTIGENS = [
  "diphtheria",
  "tetanus",
  "pertussis",
  "polio",
  "hib",
  "hepatitis_a",
  "hepatitis_b",
  "influenza",
  "covid19",
  "tbe",
  "zoster",
  "pneumococcal_conjugate",
  "pneumococcal_polysaccharide",
  "meningococcal_acwy",
  "meningococcal_b",
  "meningococcal_c",
  "rsv",
  "measles",
  "mumps",
  "rubella",
  "varicella",
  "hpv",
  "other",
] as const;
const antigen = z.enum(ANTIGENS);

// ───────────────────────────── Sources and citations ─────────────────────────────

const docId = z.union([
  z.enum(["D01", "D02", "D03", "D04", "D05", "D06", "D07", "T01", "L01", "L02", "L03", "L04", "S01", "F02", "F03"]),
  z.templateLiteral(["CANTON_", cantonCode]),
]);

const provenance = z.strictObject({
  file: z.string().min(1),
  sheet: z.string().nullable(),
  row: z.number().int().positive().nullable(),
  page: z.number().int().positive().nullable(),
});

const sourceDate = z.strictObject({
  raw: z.string(),
  date: partialIsoDate.nullable(),
  precision: datePrecision,
  inForce: isoDate.nullable(),
  version: z.string().nullable(),
  checkedOn: isoDate.nullable(),
});

const source = z.strictObject({
  id: docId,
  title: z.string().min(1),
  publisher: z.string().nullable(),
  type: z.string().nullable(),
  language: z.string().nullable(),
  dateVersionRaw: z.string(),
  versionDate: partialIsoDate.nullable(),
  file: z.string().nullable(),
  sha256: z.string().nullable(),
  url: z.string().nullable(),
  usedFor: z.string().nullable(),
  retrievedOn: isoDate.nullable(),
  origin: z.enum(["metadata", "synthesized_from_cantons_sheet", "downloaded"]),
  provenance,
});

const citation = z.strictObject({
  docId,
  title: z.string().min(1),
  page: z.number().int().positive().nullable(),
  section: z.string().nullable(),
  quote: z.string().min(1),
  quoteLang: lang,
  version: z.string().min(1),
  date: partialIsoDate.nullable(),
  url: z.string().nullable(),
  provenance: provenance.nullable(),
});

const quoteVariant = z.strictObject({
  of: z.strictObject({ docId, page: z.number().int().positive().nullable(), quote: z.string().min(1) }),
  lang,
  quote: z.string().min(1),
  official: z.boolean(),
  citation: citation.nullable(),
});

// ───────────────────────────── Rules ─────────────────────────────

const recommendationLevel = z.enum([
  "basic",
  "complementary",
  "risk_group",
  "catch_up",
  "not_recommended",
]);

const duration = z.strictObject({
  years: z.number().exactOptional(),
  months: z.number().exactOptional(),
  weeks: z.number().exactOptional(),
  days: z.number().exactOptional(),
});

const ruleCondition = z.strictObject({
  fact: z.union([
    situationFlag,
    z.enum(CLINICAL_KEYS),
    z.enum(["ageYears", "pharmacyCanton", "residenceCanton", "indication", "hasVaccinationRecord"]),
  ]),
  op: z.enum([">=", "<", "==", "!=", "in", "not_in"]),
  value: z.union([z.number(), z.string(), z.boolean(), z.array(z.string())]),
});

/** Fields shared by every rule row (RuleBase without `type`). */
const ruleBaseShape = {
  id: z.string().min(1),
  layer: z.enum([
    "recommendation",
    "coverage",
    "permission",
    "medical_order",
    "safety",
    "coadministration",
  ]),
  vaccine: z.union([vaccineId, z.literal("*")]),
  validFrom: isoDate.nullable(),
  validTo: isoDate.nullable(),
  citations: z.array(citation).min(1, "a rule needs at least one citation"),
  templateKey: z.string().min(1),
  reviewStatus: z.enum(["proposed", "validated", "approved", "rejected", "needs_mentor"]),
  reviewedBy: z.string().nullable(),
  reviewedAt: isoDate.nullable(),
  notes: z.string().nullable(),
};

const nullableAge = z.number().nullable();

const ageRangeRule = z.strictObject({
  ...ruleBaseShape,
  type: z.literal("age_range"),
  params: z.strictObject({
    scope: z.enum(["recommendation", "insurance", "pharmacy"]),
    minAgeYears: nullableAge,
    maxAgeYearsExclusive: nullableAge,
    level: recommendationLevel,
  }),
});

const riskGroupRule = z.strictObject({
  ...ruleBaseShape,
  type: z.literal("risk_group"),
  params: z.strictObject({
    tiers: z.array(
      z.strictObject({
        minAgeYears: nullableAge,
        maxAgeYearsExclusive: nullableAge,
        anyOf: z.union([z.array(ruleCondition), z.literal("all")]),
        level: recommendationLevel,
        referToDoctor: z.boolean(),
      }),
    ),
  }),
});

const exposureRule = z.strictObject({
  ...ruleBaseShape,
  type: z.literal("exposure"),
  params: z.strictObject({
    exposure: situationFlag,
    excludedCantons: z.array(cantonCode),
    minAgeYears: nullableAge,
    lookbackYears: z.number().nullable(),
  }),
});

const seasonalWindowRule = z.strictObject({
  ...ruleBaseShape,
  type: z.literal("seasonal_window"),
  params: z.strictObject({
    preferredStart: z.string(),
    preferredEnd: z.string(),
    hardEnd: z.string().nullable(),
    dosesPerSeason: z.number(),
  }),
});

const intervalRule = z.strictObject({
  ...ruleBaseShape,
  type: z.literal("interval"),
  params: z.strictObject({
    sinceEvents: z.array(
      z.enum([
        "last_dose_same_vaccine",
        "confirmed_infection",
        "last_tetanus_dose",
        "prior_product",
      ]),
    ),
    priorProductClasses: z.array(z.string()),
    minInterval: duration,
    exceptionInterval: duration.nullable(),
  }),
});

const doseCountRule = z.strictObject({
  ...ruleBaseShape,
  type: z.literal("dose_count"),
  params: z.strictObject({
    doses: z.number(),
    scheduleMonths: z.array(z.union([z.number(), z.tuple([z.number(), z.number()])])),
    minIntervalDays: z.array(z.number()).nullable(),
    completeDoNotRestart: z.boolean(),
  }),
});

const boosterEveryNYearsRule = z.strictObject({
  ...ruleBaseShape,
  type: z.literal("booster_every_n_years"),
  params: z.strictObject({
    intervalYears: z.number().nullable(),
    byAgeAtLastDose: z.array(
      z.strictObject({
        fromAge: z.number(),
        toAgeExclusive: z.number().nullable(),
        years: z.number(),
      }),
    ),
    modifiers: z.array(z.strictObject({ if: situationFlag, years: z.number() })),
    catchUpMissedBoosters: z.boolean(),
    requiresPersistingRisk: z.boolean(),
  }),
});

const productTransitionRule = z.strictObject({
  ...ruleBaseShape,
  type: z.literal("product_transition"),
  params: z.strictObject({
    minAgeYears: nullableAge,
    transitions: z.array(
      z.strictObject({
        prior: z.string(),
        minInterval: duration.nullable(),
        next: z.array(z.string()),
      }),
    ),
  }),
});

const pregnancyWindowRule = z.strictObject({
  ...ruleBaseShape,
  type: z.literal("pregnancy_window"),
  params: z.strictObject({
    fromWeek: z.number(),
    idealUntilWeek: z.number().nullable(),
    toWeek: z.number().nullable(),
    scope: z.enum(["every_pregnancy", "once_ever"]),
    dueDateMonths: z.array(z.number()).nullable(),
  }),
});

const catchupMatrixRule = z.strictObject({
  ...ruleBaseShape,
  type: z.literal("catchup_matrix"),
  params: z.strictObject({
    rows: z.array(
      z.strictObject({
        ageBand: z.string(),
        ageAtFirstDose: z.string(),
        doseCount: z.string(),
        sinceLastDose: z.string(),
        action: z.string(),
      }),
    ),
    referByDefault: z.boolean(),
  }),
});

const medicalOrderRequiredRule = z.strictObject({
  ...ruleBaseShape,
  type: z.literal("medical_order_required"),
  params: z.strictObject({
    trigger: z.enum([
      "immunodeficiency",
      "unknown_status_no_record",
      "pregnancy",
      "live_vaccine",
      "post_exposure",
      "catch_up_basic_dtp_polio",
      "mpox",
    ]),
    whenAny: z.array(ruleCondition),
    exceptions: z.array(z.strictObject({ whenAll: z.array(ruleCondition), citation })),
  }),
});

const referToDoctorRule = z.strictObject({
  ...ruleBaseShape,
  type: z.literal("refer_to_doctor"),
  params: z.strictObject({
    whenAny: z.array(ruleCondition),
    effect: z.enum(["refer", "postpone", "contraindicated"]),
  }),
});

const coadministrationRule = z.strictObject({
  ...ruleBaseShape,
  type: z.literal("coadministration"),
  params: z.strictObject({
    vaccines: z.array(z.union([vaccineId, z.literal("*")])),
    sameDayAllowed: z.boolean(),
    minSpacingDays: z.number().nullable(),
    differentSites: z.boolean(),
  }),
});

const insuranceCoverageRule = z.strictObject({
  ...ruleBaseShape,
  type: z.literal("insurance_coverage"),
  params: z.strictObject({
    setting: z.enum(["pharmacy_without_order", "medical_order_only", "not_covered"]),
    whenAll: z.array(ruleCondition),
    schedule: z.string().nullable(),
    limitations: z.array(citation),
    slCheckRequired: z.boolean(),
  }),
});

const pharmacyPermissionRule = z.strictObject({
  ...ruleBaseShape,
  type: z.literal("pharmacy_permission"),
  params: z.strictObject({
    canton: cantonCode,
    excludedSituations: z.array(situationFlag),
    unlessPrescribed: z.array(situationFlag),
    assumedByTableAuthor: z.boolean(),
  }),
});

const rule = z.discriminatedUnion("type", [
  ageRangeRule,
  riskGroupRule,
  exposureRule,
  seasonalWindowRule,
  intervalRule,
  doseCountRule,
  boosterEveryNYearsRule,
  productTransitionRule,
  pregnancyWindowRule,
  catchupMatrixRule,
  medicalOrderRequiredRule,
  referToDoctorRule,
  coadministrationRule,
  insuranceCoverageRule,
  pharmacyPermissionRule,
]);

// ───────────────────────────── Cantonal table ─────────────────────────────

const permissionCode = z.enum(["Y", "N", "F"]);
const permissionLabel = z.enum(["Allowed", "Not in cantonal list", "Follow-up doses only"]);

const cantonPermission = z
  .strictObject({
    key: z.string().min(1),
    canton: cantonCode,
    cantonName: z.string().min(1),
    vaccine: vaccineId,
    vaccineLabel: z.enum([
      "Influenza",
      "COVID-19",
      "TBE (FSME)",
      "Herpes zoster (shingles)",
      "Diphtheria-tetanus-pertussis booster (± polio)",
      "Pneumococcal",
      "Meningococcal",
      "RSV",
    ]),
    code: permissionCode,
    label: permissionLabel,
    firstDoseInPharmacy: z.boolean(),
    followUpInPharmacy: z.boolean(),
    minAge: z.number().nullable(),
    prescription: z.enum(["none_if_general_conditions", "doctor_only", "doctor_first_dose"]),
    prescriptionRaw: z.string(),
    note: z.string().nullable(),
    pharmasuisse: z.strictObject({
      code: permissionCode,
      label: permissionLabel,
      agrees: z.boolean(),
    }),
    evidence: z.enum([
      "cantonal_text",
      "cantonal_text+pharmasuisse",
      "pharmasuisse_only",
      "older_cantonal_text+pharmasuisse",
      "cantonal_text_prevails",
      "pharmasuisse_over_general_text",
    ]),
    statusRaw: z.string(),
    sourceIds: z.array(docId),
    sourceDate,
    conflictIds: z.array(z.string()),
    provenance,
  })
  .refine((row) => row.key === `${row.canton}|${row.vaccine}`, {
    message: "key must be `${canton}|${vaccine}`",
    path: ["key"],
  });

const cantonInfo = z.strictObject({
  canton: cantonCode,
  name: z.string().min(1),
  generalConditions: z.string(),
  flags: z.strictObject({ assumedConditions: z.boolean(), preReformStatement: z.boolean() }),
  status: z.string(),
  secondCheck: z.string(),
  sourceId: docId,
  sourceDate,
  provenance,
});

const nationalRule = z.strictObject({
  id: z.string().min(1),
  topic: z.string(),
  ruleText: z.string(),
  effectiveFrom: isoDate.nullable(),
  sourceId: docId,
  sourceRaw: z.string(),
  items: z.array(z.strictObject({ id: z.string(), text: z.string() })).nullable(),
  provenance,
});

// ───────────────────────────── Conflicts ─────────────────────────────

const conflict = z.strictObject({
  id: z.string().min(1),
  type: z.enum([
    "cantonal_vs_pharmasuisse_status",
    "cantonal_vs_pharmasuisse_age",
    "inferred_from_general_text",
    "follow_up_only",
    "component_excluded",
    "age_per_product",
    "single_secondary_source",
    "older_cantonal_text",
    "provenance_mismatch",
    "pre_reform_statement",
    "assumed_general_conditions",
    "allowed_but_not_reimbursed",
    "document_vs_document",
    "language_versions_differ",
  ]),
  severity: z.enum(["high", "medium", "info"]),
  key: z.string().nullable(),
  canton: cantonCode.nullable(),
  vaccine: vaccineId.nullable(),
  values: z.array(
    z.strictObject({
      sourceId: docId,
      field: z.string(),
      value: z.string(),
      citation: citation.nullable(),
    }),
  ),
  policy: z.enum([
    "most_restrictive",
    "cantonal_text_prevails",
    "official_document_prevails",
    "newer_document_prevails",
    "show_both_refer",
    "info_only",
  ]),
  resolution: z.string(),
  resolutionRule: z.string(),
  whereToCheck: templateRef,
  noteRaw: z.string().nullable(),
  status: z.enum(["open", "resolved_by_policy", "confirmed_by_mentor"]),
  provenance,
});

// ───────────────────────────── Booklet support tables ─────────────────────────────

const brandMapping = z.strictObject({
  key: z.string().min(1),
  matchRaw: z.array(z.string()),
  labelDescriptorSeen: z.string().nullable(),
  antigens: z.array(antigen).nullable(),
  productClass: z.string().nullable(),
  isLiveVaccine: z.boolean().nullable(),
  status: z.enum(["TO_BE_SOURCED", "sourced", "label_descriptor", "do_not_resolve"]),
  citations: z.array(citation),
  notes: z.string().nullable(),
});

const glossaryEntry = z.strictObject({
  id: z.string().min(1),
  term: localizedText,
  patientTerm: localizedText.nullable(),
  citation: citation.nullable(),
  frVerified: z.boolean(),
});

const patientExplainer = z.strictObject({
  vaccine: vaccineId,
  protectsAgainst: localizedText,
  whyRecommended: localizedText,
  nextStep: localizedText.nullable(),
  sideEffects: localizedText.nullable(),
  citations: z.array(citation),
  status: z.enum(["draft", "reviewed"]),
  reviewedBy: z.string().nullable(),
  reviewedAt: isoDate.nullable(),
});

const changeLogEntry = z.strictObject({
  version: z.string().min(1),
  date: isoDate,
  summary: localizedText,
  ruleIdsChanged: z.array(z.string()),
  approvedBy: z.string().nullable(),
  testsPassed: z.number().nullable(),
  testsTotal: z.number().nullable(),
});

// ───────────────────────────── KnowledgeBase ─────────────────────────────

const knowledgeBase = z
  .strictObject({
    schemaVersion: z.literal(1),
    knowledgeVersion: z.string().min(1),
    sourcesSha256: z.string(),
    dataFreezeDate: isoDate,
    defaultReferenceDate: isoDate,
    sources: z.array(source),
    rules: z.array(rule),
    cantonPermissions: z.record(z.string(), cantonPermission),
    cantons: z.partialRecord(cantonCode, cantonInfo),
    nationalRules: z.array(nationalRule),
    conflicts: z.array(conflict),
    brandMappings: z.array(brandMapping),
    glossary: z.array(glossaryEntry),
    patientExplainers: z.array(patientExplainer),
    quoteVariants: z.array(quoteVariant).exactOptional(),
    changeLog: z.array(changeLogEntry),
    testScore: z
      .strictObject({
        passed: z.number(),
        total: z.number(),
        deFrIdentical: z.number().nullable(),
        runAt: isoDate,
      })
      .nullable(),
  })
  .superRefine((kb, ctx) => {
    for (const [key, row] of Object.entries(kb.cantonPermissions)) {
      if (row.key !== key) {
        ctx.addIssue({
          code: "custom",
          message: `record key "${key}" differs from row.key "${row.key}"`,
          path: ["cantonPermissions", key, "key"],
        });
      }
    }
    for (const [code, info] of Object.entries(kb.cantons)) {
      if (info && info.canton !== code) {
        ctx.addIssue({
          code: "custom",
          message: `record key "${code}" differs from canton "${info.canton}"`,
          path: ["cantons", code, "canton"],
        });
      }
    }
  });

// ───────────────────────────── Compile-time mirror check ─────────────────────────────

/** `true` only when A and B are assignable to each other. */
type Mutual<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;

/** Fails to compile as soon as contracts.ts and this file drift apart (either direction). */
const _mirrorIsExact: [
  Mutual<z.output<typeof knowledgeBase>, KnowledgeBase>,
  Mutual<z.output<typeof rule>, Rule>,
  Mutual<z.output<typeof citation>, Citation>,
  Mutual<z.output<typeof conflict>, Conflict>,
  Mutual<z.output<typeof cantonPermission>, CantonPermission>,
  Mutual<z.output<typeof patientExplainer>, PatientExplainer>,
  Mutual<z.output<typeof localizedText>, LocalizedText>,
  Mutual<z.output<typeof templateRef>, TemplateRef>,
  Mutual<(typeof RULE_TYPES)[number], z.output<typeof rule>["type"]>,
] = [true, true, true, true, true, true, true, true, true];
void _mirrorIsExact;

// ───────────────────────────── Exports ─────────────────────────────

export const knowledgeBaseSchema: z.ZodType<KnowledgeBase> = knowledgeBase;
export const ruleSchema: z.ZodType<Rule> = rule;
export const citationSchema: z.ZodType<Citation> = citation;
export const conflictSchema: z.ZodType<Conflict> = conflict;
export const cantonPermissionSchema: z.ZodType<CantonPermission> = cantonPermission;
export const patientExplainerSchema: z.ZodType<PatientExplainer> = patientExplainer;
export const localizedTextSchema: z.ZodType<LocalizedText> = localizedText;
export const templateRefSchema: z.ZodType<TemplateRef> = templateRef;
