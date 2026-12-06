/**
 * contracts.ts: the shared data contracts of the Trusted Vaccine Navigator (GSK case).
 *
 * SINGLE SOURCE OF TRUTH for every type shared by the pipeline, the engine, the server functions and the UI.
 * - Types only (plus a few `as const` lists). No imports, no runtime dependency, no zod.
 *   The zod mirror lives in src/knowledge/schema.ts and must satisfy `z.ZodType<KnowledgeBase>`.
 * - src/knowledge/knowledge.json (written by pipeline 1, Python, pipeline/navkb/) must match `KnowledgeBase` exactly.
 * - The engine (src/engine/, pure TS, runs in the browser) reads `KnowledgeBase` + `PatientInput`
 *   and returns `ConsultationResult`. It never returns rendered text: only `TemplateRef`, rendered by
 *   src/i18n/answers.ts (`render(ref, lang)`), so DE and FR come from the same result.
 * - Server functions (src/server/) only return `BookletReading`, `ParsedQuestion` and `VoiceTokenResponse`.
 * - The UI imports this file and the facade src/lib/engine.ts, never src/engine/ or src/mocks/ directly.
 * - Field names are camelCase; code values copied from the data pack keep their exact spelling
 *   (e.g. "Allowed", "Y" | "N" | "F").
 * - Owner: tech lead. Front end (Lovable) imports, never edits.
 */

// ───────────────────────────── Basic scalars ─────────────────────────────

/** Languages that every sentence MUST have (compile-time check in src/i18n/answers.ts). */
export const LANGS = ["de", "fr"] as const;

/** A mandatory language (DE, FR). */
export type MandatoryLang = (typeof LANGS)[number];

/** UI and template language. DE and FR are mandatory, EN and IT are a bonus. */
export type Lang = MandatoryLang | "en" | "it";

/** Text in every mandatory language (DE + FR), bonus languages optional. */
export type LocalizedText = { de: string; fr: string; en?: string; it?: string };

/** ISO calendar date "YYYY-MM-DD" (display is always dd.mm.yyyy, Swiss format). */
export type IsoDate = string;

/** Partial ISO date: "YYYY", "YYYY-MM" or "YYYY-MM-DD" (booklets and source dates are often partial). */
export type PartialIsoDate = string;

/** Precision of a parsed date. */
export type DatePrecision = "day" | "month" | "year" | "unknown";

/** Three-valued answer: "unknown" means not asked yet or the patient does not know. */
export type TriState = "yes" | "no" | "unknown";

/**
 * Result of a rule function (decision of Sat 09:20, T04): -1 undefined (a fact it needs is missing),
 * 0 false, 1 true. A card decided by -1 is "information missing" or asks a follow-up, never a firm status.
 */
export type Tri = -1 | 0 | 1;

/** The pharmacist's yes / no / unknown answer as a rule result. */
export function triOf(state: TriState): Tri {
  return state === "yes" ? 1 : state === "no" ? 0 : -1;
}

/** Confidence level used by the booklet reader and the question parser. */
export type Confidence = "high" | "medium" | "low";

/** Parameters passed to a sentence template (no free text produced by an LLM). */
export type TemplateParams = Record<string, string | number | boolean | null>;

/** Key of a hand-written sentence template, e.g. "verdict.booster_due" (registry in src/i18n/answers.ts). */
export type TemplateKey = string;

/** A reference to one template sentence with its parameters. Rendered by `render(ref, lang)`. */
export interface TemplateRef {
  key: TemplateKey;
  params: TemplateParams;
}

// ───────────────────────────── Vaccines, antigens, cantons ─────────────────────────────

/** The 8 mandatory vaccines (00_README p1; ids match the cantonal table mapping). */
export const VACCINE_IDS = [
  "influenza",
  "covid19",
  "tbe",
  "zoster",
  "dtp_booster",
  "pneumococcal",
  "meningococcal",
  "rsv",
] as const;

/** One of the 8 mandatory vaccines. */
export type VaccineId = (typeof VACCINE_IDS)[number];

/** Exact vaccine labels used in 02_Cantonal_table.xlsx (Rules col D and Overview headers). */
export type CantonalVaccineLabel =
  | "Influenza"
  | "COVID-19"
  | "TBE (FSME)"
  | "Herpes zoster (shingles)"
  | "Diphtheria-tetanus-pertussis booster (± polio)"
  | "Pneumococcal"
  | "Meningococcal"
  | "RSV";

/** Antigens counted from booklet entries (combined products count every component). */
export type Antigen =
  | "diphtheria"
  | "tetanus"
  | "pertussis"
  | "polio"
  | "hib"
  | "hepatitis_a"
  | "hepatitis_b"
  | "influenza"
  | "covid19"
  | "tbe"
  | "zoster"
  | "pneumococcal_conjugate"
  | "pneumococcal_polysaccharide"
  | "meningococcal_acwy"
  | "meningococcal_b"
  | "meningococcal_c"
  | "rsv"
  | "measles"
  | "mumps"
  | "rubella"
  | "varicella"
  | "hpv"
  | "other";

/** The 26 canton codes used in the cantonal table (alphabetical, same order as the Rules sheet). */
export const CANTON_CODES = [
  "AG", "AI", "AR", "BE", "BL", "BS", "FR", "GE", "GL", "GR", "JU", "LU", "NE",
  "NW", "OW", "SG", "SH", "SO", "SZ", "TG", "TI", "UR", "VD", "VS", "ZG", "ZH",
] as const;

/** One of the 26 cantons. */
export type CantonCode = (typeof CANTON_CODES)[number];

// ───────────────────────────── Sources and citations ─────────────────────────────

/** Source ids: D01-D05 and T01 from 04_Sources_metadata.xlsx, L01-L04 live links, CANTON_xx synthesized. */
export type DocId =
  | "D01"
  | "D02"
  | "D03"
  | "D04"
  | "D05"
  | "D06" // French version of D01 (official BAG translation)
  | "D07" // Italian version of D01 (official BAG translation)
  | "T01"
  | "L01"
  | "L02"
  | "L03"
  | "L04"
  | "S01" // Swissmedic list of authorised vaccines (brand -> ATC), downloaded by hand, outside the pack (#52)
  | "F02" // official French version of D02 (OFSP), downloaded by hand, outside the pack: passages shown in French only
  | "F03" // official French version of D03 (OFSP), downloaded by hand, outside the pack: passages shown in French only
  | `CANTON_${CantonCode}`;

/** Where a fact was read: file + sheet/row for spreadsheets, page for PDFs. */
export interface Provenance {
  file: string;
  sheet: string | null;
  row: number | null; // Excel row number (row 1 = header)
  page: number | null; // PDF page index, base 1 (equals printed page for D01, D02, D03)
}

/** Parsed "Source date" cell (formats vary: "dd.mm.yyyy", "05.2026", "06.2026 (v5.0)", "2024", "Undated page (checked 02.12.2026)"). */
export interface SourceDate {
  raw: string;
  date: PartialIsoDate | null;
  precision: DatePrecision;
  inForce: IsoDate | null;
  version: string | null;
  checkedOn: IsoDate | null;
}

/** One source document or link (metadata row, or synthesized from the Cantons sheet). */
export interface Source {
  id: DocId;
  title: string;
  publisher: string | null;
  type: string | null;
  language: string | null; // as in metadata, e.g. "DE"
  dateVersionRaw: string; // exact metadata string, e.g. "Stand Februar 2026"
  versionDate: PartialIsoDate | null; // normalised, e.g. "2026-02" for "Stand Februar 2026"
  file: string | null; // path inside docs/case/data/
  sha256: string | null; // for the update agent
  url: string | null;
  usedFor: string | null;
  retrievedOn: IsoDate | null;
  origin: "metadata" | "synthesized_from_cantons_sheet" | "downloaded"; // downloaded: saved by hand under pipeline/sources/
  provenance: Provenance;
}

/** A citation shown on a source chip: the verbatim passage with document, page, version, date and link. */
export interface Citation {
  docId: DocId;
  title: string; // short document title, copied from Source.title
  page: number | null;
  section: string | null; // e.g. "4.17", "Tabelle 4", "5a"
  quote: string; // VERBATIM from the source text (checked by pipeline/navkb/validate.py)
  quoteLang: Lang; // language of the quote (official PDFs in the pack are DE)
  version: string; // exact version string, e.g. "Version vom 1. Januar 2027"
  date: PartialIsoDate | null; // version date
  url: string | null;
  provenance: Provenance | null; // for spreadsheet citations (sheet + row)
}

/**
 * The same passage in another language, for display only. The engine never reads it: it keeps the
 * stored citation, and the screen asks the facade for the passage in its language (`passageFor`).
 */
export interface QuoteVariant {
  of: { docId: DocId; page: number | null; quote: string }; // the stored citation this passage corresponds to
  lang: Lang;
  quote: string;
  official: boolean; // true: verbatim from an official document in that language (citation below); false: our translation of the stored passage
  citation: Citation | null; // official only: document, page, version, date and link of the passage in that language
}

// ───────────────────────────── Patient situations ─────────────────────────────

/** Situations and conditions that can change an answer (from D01 risk lists, D02 indications, D03 medical-order triggers, Cantons col C). */
export type SituationFlag =
  // pregnancy and postpartum
  | "pregnant"
  | "postpartum_lt_4_weeks"
  // immune system
  | "immunodeficiency"
  | "immunosuppressive_therapy"
  | "hiv"
  | "cancer_active_treatment"
  | "lymphoma_leukemia_myeloma"
  | "transplant_sot"
  | "transplant_hsct"
  | "autoimmune_disease"
  | "asplenia"
  | "complement_deficiency"
  // chronic conditions
  | "chronic_heart_disease"
  | "chronic_lung_disease"
  | "copd"
  | "asthma_severe"
  | "diabetes"
  | "chronic_kidney_disease"
  | "chronic_liver_disease"
  | "neuromuscular_disease"
  | "obesity_bmi_ge_35"
  | "obesity_bmi_ge_40"
  | "trisomy_21"
  | "celiac_disease"
  | "cochlear_implant"
  | "csf_leak_or_skull_base_fracture"
  | "frail"
  // living situation, contacts, exposure
  | "nursing_home_resident"
  | "healthcare_worker"
  | "contact_infant_lt_6_months"
  | "contact_high_risk_person"
  | "poultry_or_wild_bird_contact"
  | "lives_or_stays_in_tbe_risk_area"
  | "tick_exposure"
  | "travel_planned"
  | "post_exposure"
  | "injury_wound"
  // safety flags (contraindication / postpone)
  | "anaphylaxis_prior_vaccine"
  | "acute_severe_illness"
  | "active_zoster";

/** Cluster ID for grouped follow-up questions (e.g. chronic diseases). */
export type FollowUpClusterId = "chronic_diseases" | "immunocompromise" | "genetic_rare" | "other_risk_factors";

/** Configuration for clustered follow-up questions to reduce pharmacist time. */
export const FOLLOWUP_CLUSTERS: Record<FollowUpClusterId, { conditions: readonly SituationFlag[] }> = {
  chronic_diseases: {
    conditions: ["chronic_heart_disease", "chronic_lung_disease", "chronic_kidney_disease", "chronic_liver_disease", "diabetes", "asthma_severe", "copd"],
  },
  immunocompromise: {
    conditions: ["immunodeficiency", "immunosuppressive_therapy", "cancer_active_treatment", "transplant_sot", "transplant_hsct"],
  },
  genetic_rare: {
    conditions: ["trisomy_21", "asplenia", "complement_deficiency"],
  },
  other_risk_factors: {
    conditions: ["obesity_bmi_ge_35", "neuromuscular_disease"],
  },
};

/** Optional clinical values that set risk thresholds (NYHA, GOLD, GFR, CD4...). Never required: unknown -> refer or ask. */
export interface ClinicalValues {
  nyhaClass?: 1 | 2 | 3 | 4;
  goldStage?: 1 | 2 | 3 | 4;
  gfrMlMin?: number;
  cd4PerMicroL?: number;
  bmi?: number;
  hba1cPercent?: number;
  prednisoloneMgPerDay?: number;
}

/** Reason for the vaccination (D02 p2: no OKP coverage for occupational or travel indications). */
export type IndicationType = "routine" | "occupational" | "travel" | "post_exposure";

/** Where a history entry comes from. Precedence: pharmacist correction > booklet > patient memory. */
export type HistorySource = "booklet" | "pharmacist_entry" | "patient_reported";

/** One past vaccination as used by the engine (after booklet interpretation and pharmacist review). */
export interface HistoryEntry {
  id: string;
  antigens: Antigen[];
  vaccine: VaccineId | null; // null for bonus vaccines outside the 8
  productClass: string | null; // generic class only, e.g. "dTpa", "PCV13", "PPV23", "adjuvanted_subunit_zoster"
  date: PartialIsoDate | null;
  datePrecision: DatePrecision;
  dateAlternatives: IsoDate[]; // ambiguous reading, e.g. ["2016-01-19", "2016-11-19"]
  doseNumber: number | null; // e.g. 1 for "1re dose" or "1/2"
  source: HistorySource;
  bookletLineId: string | null;
  confirmedByPharmacist: boolean;
  documented: boolean; // false for "lt. Pat." / unsigned / copied entries (TO VERIFY with mentors how they count)
}

/** Everything the engine needs about the person. Kept in React memory only, never stored or sent to the server. */
export interface PatientInput {
  referenceDate: IsoDate; // "today"; 2026-12-05 per 00_README
  ageYears: number | null; // completed years (birthday-based, D01 p8, D02 p3)
  birthDate: IsoDate | null; // if given, the engine computes ageYears (the UI never does)
  pharmacyCanton: CantonCode | null; // canton where the pharmacy vaccinates (cantonal permission)
  residenceCanton: CantonCode | null; // optional, e.g. TBE risk area (all of CH except TI, D01 p22)
  situations: Partial<Record<SituationFlag, TriState>>;
  clinical: ClinicalValues;
  pregnancyWeek: number | null;
  expectedDueDate: IsoDate | null;
  indication: IndicationType;
  hasVaccinationRecord: TriState; // D03 p3: no record at all -> unknown status -> medical order
  history: HistoryEntry[];
  requestedVaccines: VaccineId[]; // empty = check all 8
  fromBookletId: string | null; // set when the input comes from the booklet flow
}

// ───────────────────────────── Rules (data rows) ─────────────────────────────

/** The closed list of generic rule types. Each rule is a data row of one type, with its verbatim source. Adding a type = code change + review. */
export type RuleType =
  | "age_range" // min / max age for a recommendation, a coverage or a pharmacy permission
  | "risk_group" // condition-based indication, optionally age-tiered
  | "exposure" // residence, occupation, contact or travel based indication
  | "seasonal_window" // yearly vaccination window (flu, COVID-19, RSV)
  | "interval" // minimum interval since an event (last dose, infection, other product)
  | "dose_count" // primary series: number of doses and spacing
  | "booster_every_n_years" // recurring booster, interval may depend on age at last dose
  | "product_transition" // what to give next given prior product classes (pneumococcal, zoster)
  | "pregnancy_window" // gestational-week window (dTpa, RSV maternal...)
  | "catchup_matrix" // lookup table (dT(pa)-IPV, D01 Tabelle 4)
  | "medical_order_required" // OKP coverage only on medical order (D03, Art. 4a Abs. 1bis KLV)
  | "refer_to_doctor" // contraindication, postpone, specialist case
  | "coadministration" // allowed together / minimum spacing between different vaccines
  | "insurance_coverage" // OKP indication from D02
  | "pharmacy_permission"; // canton-level general conditions (exclusions) on top of CantonPermission rows

/** The list form of RuleType (validator and How-it-works filter). */
export const RULE_TYPES = [
  "age_range",
  "risk_group",
  "exposure",
  "seasonal_window",
  "interval",
  "dose_count",
  "booster_every_n_years",
  "product_transition",
  "pregnancy_window",
  "catchup_matrix",
  "medical_order_required",
  "refer_to_doctor",
  "coadministration",
  "insurance_coverage",
  "pharmacy_permission",
] as const satisfies readonly RuleType[];

/** Review status of a rule row in the pipeline. Only "approved" rows drive verdicts; "validated" rows are shown as "not reviewed". */
export type RuleReviewStatus = "proposed" | "validated" | "approved" | "rejected" | "needs_mentor";

/** Which independent layer of the answer a rule feeds. */
export type RuleLayer = "recommendation" | "coverage" | "permission" | "medical_order" | "safety" | "coadministration";

/** What a rule says about recommendation strength (D01 vocabulary). */
export type RecommendationLevel = "basic" | "complementary" | "risk_group" | "catch_up" | "not_recommended";

/** A time span used in intervals. */
export interface Duration {
  years?: number;
  months?: number;
  weeks?: number;
  days?: number;
}

/** Fields shared by every rule row. */
export interface RuleBase {
  id: string; // e.g. "DTP.BOOST.AGE_AT_DOSE"
  type: RuleType;
  layer: RuleLayer;
  vaccine: VaccineId | "*";
  validFrom: IsoDate | null;
  validTo: IsoDate | null;
  citations: Citation[]; // at least one; every quote verbatim; every number in params appears in a quote
  templateKey: TemplateKey; // sentence used to explain this rule (src/i18n/answers.ts)
  reviewStatus: RuleReviewStatus;
  reviewedBy: string | null; // team role, never a patient
  reviewedAt: IsoDate | null;
  notes: string | null; // e.g. the mentor question for "needs_mentor"
}

/** Condition test on one fact (shown in the calculation trace). */
export interface RuleCondition {
  fact: SituationFlag | keyof ClinicalValues | "ageYears" | "pharmacyCanton" | "residenceCanton" | "indication" | "hasVaccinationRecord";
  op: ">=" | "<" | "==" | "!=" | "in" | "not_in";
  value: number | string | boolean | string[];
}

/** age_range: e.g. influenza recommended from 65 (D01 p15). maxAgeYearsExclusive follows the birthday rule. */
export interface AgeRangeRule extends RuleBase {
  type: "age_range";
  params: {
    scope: "recommendation" | "insurance" | "pharmacy";
    minAgeYears: number | null;
    maxAgeYearsExclusive: number | null;
    level: RecommendationLevel;
  };
}

/** risk_group: any of the conditions (with optional thresholds) within an age band; tiers allowed (zoster, RSV). */
export interface RiskGroupRule extends RuleBase {
  type: "risk_group";
  params: {
    tiers: {
      minAgeYears: number | null;
      maxAgeYearsExclusive: number | null;
      anyOf: RuleCondition[] | "all"; // "all" = whole age band (e.g. RSV >= 75, D05 p6)
      level: RecommendationLevel;
      referToDoctor: boolean;
    }[];
  };
}

/** exposure: e.g. TBE risk area = all of Switzerland except TI (D01 p22, D02 p14). */
export interface ExposureRule extends RuleBase {
  type: "exposure";
  params: {
    exposure: SituationFlag;
    excludedCantons: CantonCode[];
    minAgeYears: number | null;
    lookbackYears: number | null; // e.g. last pertussis dose > 10 years (infant contact, D01 p26)
  };
}

/** seasonal_window: preferred window as MM-DD; hard end is null when the source gives none. */
export interface SeasonalWindowRule extends RuleBase {
  type: "seasonal_window";
  params: {
    preferredStart: string; // "MM-DD"
    preferredEnd: string; // "MM-DD", or "start_of_flu_wave" (no fixed date in D01 p25)
    hardEnd: string | null;
    dosesPerSeason: number;
  };
}

/** interval: minimum time since an event (COVID-19: 6 months since last dose or confirmed infection, D01 p30). */
export interface IntervalRule extends RuleBase {
  type: "interval";
  params: {
    sinceEvents: ("last_dose_same_vaccine" | "confirmed_infection" | "last_tetanus_dose" | "prior_product")[];
    priorProductClasses: string[];
    minInterval: Duration;
    exceptionInterval: Duration | null;
  };
}

/** dose_count: primary series, e.g. TBE 0, 1, 6-12 months (D01 p22); zoster 0 and 2 months (D01 p15). */
export interface DoseCountRule extends RuleBase {
  type: "dose_count";
  params: {
    doses: number;
    scheduleMonths: (number | [number, number])[]; // [6, 12] = between 6 and 12 months
    minIntervalDays: number[] | null;
    completeDoNotRestart: boolean; // e.g. zoster: complete the series later (D01 p24)
  };
}

/** booster_every_n_years: e.g. dT 10/20/10 years by age at last dose (D01 p7, p14-15); TBE 10 years (D01 p22). */
export interface BoosterEveryNYearsRule extends RuleBase {
  type: "booster_every_n_years";
  params: {
    intervalYears: number | null;
    byAgeAtLastDose: { fromAge: number; toAgeExclusive: number | null; years: number }[];
    modifiers: { if: SituationFlag; years: number }[];
    catchUpMissedBoosters: boolean; // false for dT (D01 p19 footnote 5)
    requiresPersistingRisk: boolean; // meningococcal 5-year booster (D01 p26)
  };
}

/** product_transition: next product class given prior classes, e.g. pneumococcal >= 65 (D01 p16). */
export interface ProductTransitionRule extends RuleBase {
  type: "product_transition";
  params: {
    minAgeYears: number | null;
    transitions: {
      prior: string; // "none" | "PCV13_only" | "PCV15" | "PPV23_only" | "live_zoster" ...
      minInterval: Duration | null;
      next: string[]; // generic classes, [] = nothing more
    }[];
  };
}

/** pregnancy_window: gestational-week window and scope (every pregnancy vs once in a lifetime). */
export interface PregnancyWindowRule extends RuleBase {
  type: "pregnancy_window";
  params: {
    fromWeek: number;
    idealUntilWeek: number | null;
    toWeek: number | null;
    scope: "every_pregnancy" | "once_ever";
    dueDateMonths: number[] | null; // RSV maternal: Oct-Mar (D01 p10)
  };
}

/** catchup_matrix: lookup rows (age band x age at first dose x dose count x time since last dose -> action). */
export interface CatchupMatrixRule extends RuleBase {
  type: "catchup_matrix";
  params: {
    rows: {
      ageBand: string;
      ageAtFirstDose: string;
      doseCount: string;
      sinceLastDose: string;
      action: string; // e.g. "1x dT", "0", "2x dT-IPV"
    }[];
    referByDefault: boolean; // incomplete / unknown status -> doctor in v1
  };
}

/** medical_order_required: OKP pays a pharmacy vaccination only on medical order (D03 p3-4). */
export interface MedicalOrderRequiredRule extends RuleBase {
  type: "medical_order_required";
  params: {
    trigger:
      | "immunodeficiency"
      | "unknown_status_no_record"
      | "pregnancy"
      | "live_vaccine"
      | "post_exposure"
      | "catch_up_basic_dtp_polio"
      | "mpox";
    whenAny: RuleCondition[];
    exceptions: { whenAll: RuleCondition[]; citation: Citation }[];
  };
}

/** refer_to_doctor: contraindication, postponement or specialist case (D01 p43, p24, p30...). */
export interface ReferToDoctorRule extends RuleBase {
  type: "refer_to_doctor";
  params: {
    whenAny: RuleCondition[];
    effect: "refer" | "postpone" | "contraindicated";
  };
}

/** coadministration: e.g. inactivated vaccines need no minimum spacing (D01 p43); RSV with flu/COVID-19 (D05 p7). */
export interface CoadministrationRule extends RuleBase {
  type: "coadministration";
  params: {
    vaccines: (VaccineId | "*")[];
    sameDayAllowed: boolean;
    minSpacingDays: number | null;
    differentSites: boolean;
  };
}

/** insurance_coverage: an OKP indication from D02 (valid from 2027-01-01). */
export interface InsuranceCoverageRule extends RuleBase {
  type: "insurance_coverage";
  params: {
    setting: "pharmacy_without_order" | "medical_order_only" | "not_covered";
    whenAll: RuleCondition[];
    schedule: string | null; // verbatim schedule cell, e.g. "2 Dosen im Abstand von 2 Monaten"
    limitations: Citation[]; // e.g. "Kostenübernahme nur bei Verwendung des adjuvantierten Subunit-Impfstoffs" (D02 p19)
    slCheckRequired: boolean; // Spezialitätenliste is not in the pack
  };
}

/** pharmacy_permission: canton general conditions (Cantons col C) as exclusions, keyword-tagged then human-reviewed. */
export interface PharmacyPermissionRule extends RuleBase {
  type: "pharmacy_permission";
  params: {
    canton: CantonCode;
    excludedSituations: SituationFlag[]; // e.g. ZH: pregnancy (unless prescribed), immunodeficiency, autoimmune disease (Cantons row 27)
    unlessPrescribed: SituationFlag[];
    assumedByTableAuthor: boolean; // AI, JU, NW, OW, SH, VD: "not checked: assume healthy, non-pregnant persons"
  };
}

/** One rule row (discriminated on `type`). */
export type Rule =
  | AgeRangeRule
  | RiskGroupRule
  | ExposureRule
  | SeasonalWindowRule
  | IntervalRule
  | DoseCountRule
  | BoosterEveryNYearsRule
  | ProductTransitionRule
  | PregnancyWindowRule
  | CatchupMatrixRule
  | MedicalOrderRequiredRule
  | ReferToDoctorRule
  | CoadministrationRule
  | InsuranceCoverageRule
  | PharmacyPermissionRule;

// ───────────────────────────── Cantonal table ─────────────────────────────

/** Code letters from 00_README p1 (Overview): Y allowed, N not in cantonal list, F follow-up doses only. */
export type PermissionCode = "Y" | "N" | "F";

/** Exact labels found in the xlsx (Rules col E and col I). */
export type PermissionLabel = "Allowed" | "Not in cantonal list" | "Follow-up doses only";

/** Normalised Rules col G. */
export type PrescriptionCode = "none_if_general_conditions" | "doctor_only" | "doctor_first_dose";

/** Normalised Rules col J (evidence behind the row). */
export type EvidenceCode =
  | "cantonal_text"
  | "cantonal_text+pharmasuisse"
  | "pharmasuisse_only"
  | "older_cantonal_text+pharmasuisse"
  | "cantonal_text_prevails"
  | "pharmasuisse_over_general_text";

/** One row of the Rules sheet (26 cantons x 8 vaccines = 208 rows). Key = `${canton}|${vaccine}`. */
export interface CantonPermission {
  key: string;
  canton: CantonCode;
  cantonName: string;
  vaccine: VaccineId;
  vaccineLabel: CantonalVaccineLabel;
  code: PermissionCode;
  label: PermissionLabel;
  firstDoseInPharmacy: boolean; // code === "Y"
  followUpInPharmacy: boolean; // code === "Y" || code === "F"
  minAge: number | null; // col F is text ("16", "65" or empty)
  prescription: PrescriptionCode;
  prescriptionRaw: string;
  note: string | null; // col H "Vaccine-specific note"
  pharmasuisse: { code: PermissionCode; label: PermissionLabel; agrees: boolean }; // col I vs col E
  evidence: EvidenceCode;
  statusRaw: string;
  sourceIds: DocId[]; // add "D04" when evidence is pharmaSuisse-only but the URL points to a cantonal text
  sourceDate: SourceDate;
  conflictIds: string[];
  provenance: Provenance;
}

/** One row of the Cantons sheet. */
export interface CantonInfo {
  canton: CantonCode;
  name: string;
  generalConditions: string; // Cantons col C, verbatim
  flags: { assumedConditions: boolean; preReformStatement: boolean };
  status: string;
  secondCheck: string;
  sourceId: DocId;
  sourceDate: SourceDate;
  provenance: Provenance;
}

/** One row of the National_2027 sheet. */
export interface NationalRule {
  id: string; // e.g. "N-medical-order"
  topic: string;
  ruleText: string; // col B verbatim
  effectiveFrom: IsoDate | null; // "2027-01-01", or the "Since dd.mm.yyyy" date
  sourceId: DocId;
  sourceRaw: string; // col C verbatim
  items: { id: string; text: string }[] | null; // row 5 split on "; "
  provenance: Provenance;
}

// ───────────────────────────── Conflicts ─────────────────────────────

/** Kind of disagreement detected by the pipeline (never resolved silently). */
export type ConflictType =
  | "cantonal_vs_pharmasuisse_status"
  | "cantonal_vs_pharmasuisse_age"
  | "inferred_from_general_text"
  | "follow_up_only"
  | "component_excluded"
  | "age_per_product"
  | "single_secondary_source"
  | "older_cantonal_text"
  | "provenance_mismatch"
  | "pre_reform_statement"
  | "assumed_general_conditions"
  | "allowed_but_not_reimbursed" // not a real conflict: a combination flag (RSV allowed in 11 cantons, not covered, D02 p21)
  | "document_vs_document" // e.g. tetanus after injury D02 p4 vs D03 p4; RSV age bands D01 p1 vs D05 p6
  | "language_versions_differ"; // DE vs FR version of the same text

/** How the engine resolves it (the answer is always shown with both passages). */
export type ConflictPolicy =
  | "most_restrictive"
  | "cantonal_text_prevails" // README sheet row 16
  | "official_document_prevails" // metadata Notes row 6
  | "newer_document_prevails" // only RSV adult age bands, TO VERIFY with mentors
  | "show_both_refer"
  | "info_only";

/** A detected conflict, ambiguity or weak-evidence flag (lives in the knowledge base). */
export interface Conflict {
  id: string; // e.g. "C-NE-pneumococcal-status"
  type: ConflictType;
  severity: "high" | "medium" | "info";
  key: string | null; // `${canton}|${vaccine}` when it concerns one cantonal row
  canton: CantonCode | null;
  vaccine: VaccineId | null;
  values: { sourceId: DocId; field: string; value: string; citation: Citation | null }[]; // value as written in the source
  policy: ConflictPolicy;
  resolution: string; // what the engine uses, e.g. "N (doctor only)"
  resolutionRule: string; // where that policy is written
  whereToCheck: TemplateRef; // "check X" sentence
  noteRaw: string | null;
  status: "open" | "resolved_by_policy" | "confirmed_by_mentor";
  provenance: Provenance;
}

// ───────────────────────────── Booklet support tables ─────────────────────────────

/** Brand name seen in a booklet -> antigens (deterministic table; brands are never recommended, only read). */
export interface BrandMapping {
  key: string; // e.g. "tdpur"
  matchRaw: string[]; // spellings seen in booklets
  labelDescriptorSeen: string | null; // second label line, e.g. "dTpa"
  antigens: Antigen[] | null; // null until sourced
  productClass: string | null; // generic class, e.g. "dTpa", "PPV23", "adjuvanted_subunit_zoster"
  isLiveVaccine: boolean | null;
  status: "TO_BE_SOURCED" | "sourced" | "label_descriptor" | "do_not_resolve";
  citations: Citation[];
  notes: string | null;
}

/** Glossary term taken from official documents, with its translation in each language. */
export interface GlossaryEntry {
  id: string; // e.g. "booster"
  term: LocalizedText; // e.g. { de: "Auffrischimpfung", fr: "rappel" } (FR: TO VERIFY, no FR document in the pack)
  patientTerm: LocalizedText | null; // plain-language version for Part A
  citation: Citation | null; // where the DE term is used
  frVerified: boolean;
}

/** Part A text for one vaccine, drafted at pipeline-1 time and reviewed (never generated at the counter). */
export interface PatientExplainer {
  vaccine: VaccineId;
  protectsAgainst: LocalizedText;
  whyRecommended: LocalizedText;
  nextStep: LocalizedText | null; // generic; the personal date comes from the ConsultationResult
  sideEffects: LocalizedText | null; // null until a source is agreed (not in D01-D05)
  citations: Citation[];
  status: "draft" | "reviewed";
  reviewedBy: string | null;
  reviewedAt: IsoDate | null;
}

/** One entry of the public change log ("How it works" page). */
export interface ChangeLogEntry {
  version: string;
  date: IsoDate;
  summary: LocalizedText;
  ruleIdsChanged: string[];
  approvedBy: string | null; // team role; null = pending approval
  testsPassed: number | null;
  testsTotal: number | null;
}

/** Proposal from the update agent: a diff + test rerun, waiting for human approval. Never auto-applied. */
export interface UpdateProposal {
  id: string;
  detectedAt: IsoDate;
  sourceId: DocId;
  changeKind: "new_version" | "changed_passage" | "new_row" | "removed_row";
  diff: { ruleId: string; before: Rule | null; after: Rule | null }[];
  testsBefore: { passed: number; total: number };
  testsAfter: { passed: number; total: number };
  status: "proposed" | "approved" | "rejected";
}

/** The whole src/knowledge/knowledge.json (versioned in the repo, read by the engine in the browser). */
export interface KnowledgeBase {
  schemaVersion: 1;
  knowledgeVersion: string; // e.g. "2026-12-05.3"
  sourcesSha256: string; // hash of all source files (no build timestamp: builds are deterministic)
  dataFreezeDate: IsoDate; // "2026-12-02" (case_definition)
  defaultReferenceDate: IsoDate; // "2026-12-05" (00_README)
  sources: Source[];
  rules: Rule[];
  cantonPermissions: Record<string, CantonPermission>; // key `${canton}|${vaccine}`
  cantons: Partial<Record<CantonCode, CantonInfo>>;
  nationalRules: NationalRule[];
  conflicts: Conflict[];
  brandMappings: BrandMapping[];
  glossary: GlossaryEntry[];
  patientExplainers: PatientExplainer[];
  quoteVariants?: QuoteVariant[]; // cited passages in the other languages (pipeline/translations/quotes.jsonl)
  changeLog: ChangeLogEntry[];
  testScore: { passed: number; total: number; deFrIdentical: number | null; runAt: IsoDate } | null; // null = not measured yet
}

// ───────────────────────────── Engine output ─────────────────────────────

/** Status of one vaccine. The first five come from the case; the last two are engine refinements (TO CONFIRM, DECISIONS D9). */
export type VerdictStatus =
  | "due"
  | "up_to_date"
  | "booster_due"
  | "catch_up_needed"
  | "information_missing"
  | "not_indicated" // no recommendation applies to this person
  | "not_yet_due"; // next dose scheduled in the future (e.g. minimum interval not reached)

/** Who may vaccinate, combining CantonPermission, canton general conditions and medical-order triggers.
 * Most restrictive first: doctor_needed > medical_order_needed > unknown > pharmacy_follow_up_only > pharmacy_may_vaccinate. */
export type PermissionVerdict =
  | "pharmacy_may_vaccinate"
  | "pharmacy_follow_up_only" // code F and this is a follow-up dose
  | "doctor_needed" // code N, first dose under F, canton exclusion, contraindication, under 16
  | "medical_order_needed" // OKP coverage needs a medical order (D03)
  | "unknown";

/** OKP coverage answer (separate question from the canton permission). */
export interface InsuranceCoverage {
  status: "covered" | "covered_with_medical_order" | "not_covered" | "unknown";
  evaluatedAt: IsoDate; // date the rules were evaluated for (reference date or 2027-01-01: open mentor question)
  effectiveFrom: IsoDate | null; // D02 valid from 2027-01-01
  slCheckRequired: boolean;
  reason: TemplateRef;
  citations: Citation[];
}

/** One line of "Show calculation". */
export interface CalculationStep {
  step: number; // 1-based
  operation: "read_input" | "select_rule" | "compare" | "add_interval" | "select_latest" | "lookup" | "branch_on_alternative" | "conclude";
  text: TemplateRef;
  ruleId: string | null;
  inputDate: PartialIsoDate | null;
  outputDate: IsoDate | null;
  citation: Citation | null;
  isResult: boolean; // highlighted step (e.g. the next-dose date)
  result?: Tri; // what the step found: 1 yes, 0 no, -1 unknown (rendered by the template "calc.tri")
}

/** Follow-up question, asked only when its answer can change at least one verdict. */
export interface FollowUpQuestion {
  id: string;
  field: SituationFlag | keyof ClinicalValues | "ageYears" | "birthDate" | "pharmacyCanton" | "residenceCanton" | "indication" | "hasVaccinationRecord" | "pregnancyWeek" | "historyDate";
  question: TemplateRef;
  answerType: "yes_no_unknown" | "number" | "date" | "choice" | "canton";
  choices: { value: string; label: TemplateRef }[] | null;
  whyAsked: TemplateRef; // e.g. "changes the answer for: pneumococcal, RSV"
  affectsVaccines: VaccineId[];
  priority: number; // 1 = ask first
}

/** A knowledge-base conflict as applied to this patient. */
export interface AppliedConflict {
  conflict: Conflict;
  impactsThisPatient: boolean; // computed by the engine, never by the UI
  applied: TemplateRef; // e.g. "doctor needed (most restrictive answer)"
  /** Readable name of the source of each `conflict.values[i]` (same order), e.g. "Kanton Neuenburg (NE)".
   * Optional: when absent, the screen falls back to `values[i].sourceId`. */
  valueLabels?: TemplateRef[];
}

/** The answer for one vaccine (one result card). */
export interface VaccineVerdict {
  vaccine: VaccineId;
  requested: boolean;
  status: VerdictStatus;
  permission: PermissionVerdict;
  cantonPermission: CantonPermission | null;
  insuranceCoverage: InsuranceCoverage;
  nextDoseDate: IsoDate | null;
  nextDoseDateAlternatives: IsoDate[]; // when a history date is ambiguous
  productClass: string | null; // generic only, e.g. "high-dose influenza vaccine" (no brand)
  reasons: TemplateRef[]; // first item = one-line reason on the card
  citations: Citation[];
  calculation: CalculationStep[];
  conflicts: AppliedConflict[];
  needsDoctor: boolean;
  doctorReasons: { reason: TemplateRef; citation: Citation | null }[];
  whereToCheck: TemplateRef | null; // "I don't know, check X" (information_missing / unknown)
  followUpIds: string[]; // ids of ConsultationResult.followUps that can change this card
  ruleIdsFired: string[];
  unreviewedRules: boolean; // true if a "validated" (not yet approved) rule was used -> badge
}

/** Why a question is refused. */
export type RefusalReason = "diagnosis" | "brand_choice" | "out_of_scope_vaccine" | "non_vaccination_topic";

/** A refusal: never a partial answer. */
export interface Refusal {
  reason: RefusalReason;
  message: TemplateRef;
  whereToCheck: TemplateRef | null; // e.g. travel -> healthytravel.ch (D01 p38 §3.3a); product -> Swissmedicinfo (L02)
}

/** "Allowed together?" (question type 10). */
export interface CoadministrationAnswer {
  vaccines: VaccineId[];
  allowed: boolean | null; // null = the pack does not say -> "check X"
  reason: TemplateRef;
  citations: Citation[];
}

/** Result of one consultation (computed in the browser). Language-independent: render with src/i18n/answers.ts. */
export interface ConsultationResult {
  referenceDate: IsoDate;
  coverageEvaluationDate: IsoDate; // shown on screen
  knowledgeVersion: string;
  input: PatientInput;
  verdicts: VaccineVerdict[]; // already ordered by the engine
  followUps: FollowUpQuestion[]; // sorted by priority, only answer-changing questions
  coadministration: CoadministrationAnswer | null;
  refusal: Refusal | null;
  generalWarnings: TemplateRef[]; // e.g. "OKP pharmacy rules apply from 01.01.2027"
  computedInMs: number; // always 0 from the facade (results stay deeply equal); measured time: lastEvaluationMs() in src/lib/engine.ts
}

// ───────────────────────────── Booklet reader (server function + engine) ─────────────────────────────

/**
 * Section type, classified from the printed heading (never from the page number).
 * "basic": the "Basisimpfungen / Vaccinations de base" grid of the official card, where the antigens
 * of a row are the columns marked with an X (BookletLine.markedColumnsRaw).
 */
export type BookletSectionType = "dtp_polio" | "mmr" | "tbe" | "influenza" | "basic" | "other" | "unknown";

/** Visual flags raised while transcribing or interpreting. */
export type BookletFlag =
  | "two_digit_year"
  | "year_only"
  | "faint_or_missing_separator"
  | "ambiguous_date"
  | "cursive"
  | "blurred"
  | "obscured_by_stamp"
  | "misplaced_section"
  | "no_stamp"
  | "no_signature"
  | "patient_reported"
  | "copied_entry"
  | "no_lot"
  | "truncated_text";

/** Field of a booklet line that a warning points at (header fields: BookletHeaderWarning). */
export type BookletWarningField = "date" | "product" | "lot" | "doseNote" | "section";

/**
 * Why a field needs a look.
 * - Transcription reasons (set by the server). They are DERIVED by the server code from the field's
 *   text ([?]), `confidence` (low) and `dateReadingsRaw` (alternatives), never written by the model,
 *   so they cannot contradict those fields.
 * - Interpretation reasons (set in the browser; the server never sees the brand table or the birth date).
 */
export type BookletWarningReason =
  | "unreadable_chars" // transcription: the field contains [?]
  | "low_confidence" // transcription: the field's confidence is "low"
  | "multiple_readings" // transcription: dateReadingsRaw holds alternatives (date only)
  | "unknown_section" // interpretation: printed heading not recognised (DE/FR/IT)
  | "misplaced_section" // interpretation: the product does not belong to the printed section (e.g. COVID-19 in the influenza section)
  | "copied_or_no_stamp" // interpretation: "(recopié)", "lt. Pat.", no stamp or signature; counted as a documented dose from T07 on (#7 amendment (c), mentor question 9 open)
  | "century_conflict" // interpretation: label EXP and birth date give a different century for a 2-digit year
  | "unknown_brand"; // interpretation: product not recognised (brand only, kb.brandMappings empty): no vaccine, no antigens, needs confirmation (D27; replaces #7 amendment (d) until #52)

/** One warning on one field. `needsPharmacistConfirmation` stays the single gate; warnings say why. */
export interface BookletFieldWarning {
  field: BookletWarningField;
  reason: BookletWarningReason;
}

/** Header field of the booklet (birth date and postcode set the age and canton of every card). */
export type BookletHeaderField = "name" | "address" | "birthDate" | "sex" | "postcode" | "allergies" | "remarks";

/** One warning on one header field: transcription reasons from the server, century_conflict from the interpretation. */
export interface BookletHeaderWarning {
  field: BookletHeaderField;
  reason: "unreadable_chars" | "low_confidence" | "multiple_readings" | "century_conflict";
}

/** One booklet line as TRANSCRIBED by the vision model: raw strings only, null when unreadable, no interpretation. */
export interface BookletLine {
  id: string; // e.g. "B1-12"
  imageIndex: number; // index into BookletReading.images
  pageNumber: number | null; // printed page number
  sectionHeadingRaw: string | null;
  sectionType: BookletSectionType; // classified from the heading text
  rowIndex: number;
  bbox: { x: number; y: number; w: number; h: number } | null; // fractions 0..1 of the image, for the crop; null -> the UI shows the full page
  dateRaw: string | null; // exactly as written, unreadable characters as [?]
  dateReadingsRaw: string[]; // alternative readings when ambiguous, e.g. ["19.11.16", "19.01.16"]
  productRaw: string | null; // as printed/written: the ONLY place a brand name may appear in the UI
  entrySource: "printed_label" | "handwritten" | "mixed";
  label: { brandRaw: string | null; descriptorRaw: string | null; lotRaw: string | null; expRaw: string | null } | null;
  lotRaw: string | null;
  doseNoteRaw: string | null; // "1re dose", "1/2", "2.", "Booster", "Auffrischung", "2x", "lt. Pat.", "(recopié)"
  markedColumnsRaw: string[]; // card layout: headers of the columns marked with an X on this row, as printed or handwritten ("Grippe"); [] in booklets
  stampPresent: boolean | null;
  signaturePresent: boolean | null;
  struckThrough: boolean;
  flags: BookletFlag[];
  confidence: { date: Confidence; product: Confidence; lot: Confidence | "n/a"; overall: Confidence };
  fieldWarnings: BookletFieldWarning[]; // set by the server, derived from the fields: unreadable_chars, low_confidence, multiple_readings only
  unclearNotes: string[];
}

/** Metadata of an LLM call (20 s timeout, one retry, then fallback). */
export interface LlmCallMeta {
  provider: "nebius" | "gemini" | "none";
  model: string | null;
  latencyMs: number | null;
  retries: 0 | 1;
  fallbackUsed: boolean; // true -> fields are null and the UI shows "information missing"
  error: "timeout" | "invalid_json" | "http_error" | null;
}

/**
 * Whole booklet reading returned by the server function. Name and address are transcribed as written
 * to prefill the review screen (D20): held in memory only, never stored, logged or sent anywhere
 * except the one vision call. The reading travels inside BookletReview, but the engine never reads
 * them (inputFromBooklet uses only the interpreted birth date and the inferred canton).
 */
export interface BookletReading {
  bookletId: string;
  status: "ok" | "partial" | "timeout" | "error";
  images: string[]; // file names (demo: placeholder SVG paths, never the pack JPGs in public/)
  formLanguage: Lang | "unknown";
  header: {
    nameRaw: string | null; // as written, [?] for unreadable characters; memory only
    addressRaw: string | null; // as written, [?] for unreadable characters; memory only
    birthDateRaw: string | null;
    sexRaw: string | null;
    postcodeRaw: string | null; // canton inferred from postcode
    allergiesRaw: string | null;
    remarksRaw: string | null;
  };
  headerWarnings: BookletHeaderWarning[]; // e.g. a doubtful birth date or postcode, which set age and canton
  cantonInferred: CantonCode | null;
  sectionsSeen: { pageNumber: number | null; sectionType: BookletSectionType; rows: number }[];
  sectionsEmpty: BookletSectionType[];
  sectionsNotPhotographed: BookletSectionType[]; // "not shown" is different from "empty"
  lines: BookletLine[];
  model: LlmCallMeta;
}

/** Deterministic interpretation of one BookletLine (src/engine/booklet/: date normalisation, brand -> antigens), then pharmacist review. */
export interface InterpretedBookletEntry {
  line: BookletLine; // the raw transcription, kept for the "read as written" column
  antigens: Antigen[];
  vaccine: VaccineId | null; // null = outside the 8 (listed, no status) or unknown
  productClass: string | null;
  dateIso: PartialIsoDate | null; // null when ambiguous
  datePrecision: DatePrecision;
  dateAlternatives: IsoDate[];
  doseNumber: number | null;
  documented: boolean;
  needsPharmacistConfirmation: boolean; // the single gate; `warnings` explain why
  warnings: BookletFieldWarning[]; // the line's fieldWarnings + the interpretation reasons
  confirmation: "pending" | "confirmed" | "corrected" | "unreadable";
  correction: { dateIso: PartialIsoDate | null; vaccine: VaccineId | null; antigens: Antigen[] } | null; // pharmacist wins over OCR
  issues: TemplateRef[];
}

/** What the booklet screen works on: raw reading + interpreted entries (one per line, same order). */
export interface BookletReview {
  reading: BookletReading;
  entries: InterpretedBookletEntry[];
  birthDate: IsoDate | null; // interpreted from header.birthDateRaw
}

// ───────────────────────────── Question parser (server function) ─────────────────────────────

/** Question types answered (1-10). */
export type QuestionType = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;

/** Names of the question types, by number. */
export type QuestionTypeName =
  | "is_due" // 1
  | "which_vaccines" // 2
  | "pharmacy_allowed_in_canton" // 3
  | "doctor_or_medical_order_needed" // 4
  | "next_dose_date" // 5
  | "okp_covered" // 6
  | "why" // 7
  | "booklet_status" // 8
  | "explain_to_patient" // 9
  | "coadministration"; // 10

/** Free-text question parsed into structured fields (the engine answers, not the model). Shown as editable chips, confirmed by the pharmacist. */
export interface ParsedQuestion {
  status: "ok" | "timeout" | "error";
  types: { type: QuestionType; name: QuestionTypeName }[]; // one question can combine several (GSK example: 10 + 6 + 3)
  vaccines: VaccineId[];
  outOfScopeVaccineRaw: string | null; // e.g. "yellow fever" -> "I don't know, check X"
  ageYears: number | null;
  canton: CantonCode | null;
  situations: Partial<Record<SituationFlag, TriState>>;
  indication: IndicationType | null;
  questionLang: Lang;
  refusal: Refusal | null;
  confidence: Confidence;
  unparsed: string[]; // fragments the parser did not map
  parser: "local" | "llm";
  model: LlmCallMeta;
}

// ───────────────────────────── Server function payloads ─────────────────────────────

/** Request for the booklet reader (one page image per call; the client runs up to 4 in parallel). Images are never stored. */
export interface ReadBookletRequest {
  images: { name: string; mimeType: "image/jpeg" | "image/png"; dataBase64: string }[];
}

/** Request for the question parser (only called when the local parser is incomplete). */
export interface ParseQuestionRequest {
  text: string;
  uiLang: Lang;
}

/** ElevenLabs short-lived token (the API key stays on the server). */
export interface VoiceTokenResponse {
  token: string;
  expiresAt: string | null;
}
