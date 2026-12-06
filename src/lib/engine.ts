/**
 * engine.ts: the ONLY entry point the UI imports to get knowledge, verdicts and sentences.
 *
 * - The UI never imports src/engine/, src/mocks/ or src/server/ directly.
 * - Three backends behind the same signatures:
 *     mockBackend   (src/mocks/)   fixed demo scenarios, used until the knowledge base is loaded;
 *     realBackend   (src/engine/)  the pure TS engine on the knowledge base, all eight vaccines;
 *     hybridBackend (active)       the real engine for `realVaccines(kb)` (vaccines that have a
 *                                  recommendation row), the mock cards for the others.
 *   The hybrid's `knowledgeVersion` ends with "-mock", so the UI keeps the MOCK badge until every
 *   vaccine is answered by the engine. B5: set `ACTIVE` to "real".
 * - There is never a silent fallback from a real verdict to a mock: a card of a real vaccine always
 *   comes from the engine, and `evaluateConsultation` throws `KnowledgeLoadingError` while the
 *   knowledge base is loading (`evaluateConsultationWhenReady` waits for it instead).
 * - The knowledge base (500 kB of JSON) is loaded with a dynamic import on first use of the facade,
 *   so it stays out of the home page bundle. `loadKnowledge()` resolves when it is ready.
 * - Every sentence is a `TemplateRef` rendered by `render(ref, lang)`. No model writes an answer.
 */
import {
  CANTON_CODES,
  type BookletReview,
  type CantonCode,
  type Citation,
  type ClinicalValues,
  type ConsultationResult,
  type FollowUpQuestion,
  type IndicationType,
  type IsoDate,
  type KnowledgeBase,
  type Lang,
  type ParsedQuestion,
  type PatientExplainer,
  type PatientInput,
  type Rule,
  type TemplateRef,
  type TriState,
  type VaccineId,
  type SituationFlag,
} from "@/lib/contracts";
import { passageIn, tableTextIn, type Passage } from "@/lib/passages";
import {
  ageOn,
  isIsoDay,
  applyClusterGatewayAnswer,
  buildFollowUps,
  CARD_ORDER,
  coverageEvaluationDate,
  evaluate,
  evaluateCards,
  evaluateCoadministrationAnswer,
  generalWarnings,
  inputFromBooklet,
  adultAgeOf,
  withUnphotographedSections,
  linkFollowUps,
  orderCards,
  type CardEvaluator,
  withSituationAnswer,
} from "@/engine";
import { ref } from "@/i18n/answers";
import { parseQuestionWithFallback } from "@/lib/question-client";
import { mockBackend } from "@/mocks";
import { readBookletViaServer } from "@/lib/booklet-client";
export { bookletReadBudgetMs } from "@/lib/booklet-client";
/** Read-aloud of the stored patient explainer: the browser sends vaccine ids and the language only (T10). */
export { requestReadAloud as readAloud, type ReadAloudResult } from "@/lib/voice-client";

export { render } from "@/i18n/answers";

/** What a backend must provide. */
export interface EngineBackend {
  knowledgeBase: KnowledgeBase;
  parseQuestion(text: string, lang: Lang): Promise<ParsedQuestion>;
  evaluateConsultation(input: PatientInput): ConsultationResult;
  getDemoBooklets(): BookletReview[];
  readBooklet(files: File[]): Promise<BookletReview>;
  evaluateBooklet(review: BookletReview, input: PatientInput): ConsultationResult;
}

// ───────────────────────────── Backends ─────────────────────────────

/**
 * True when the knowledge base was applied by the update agent in auto mode (T32): its version holds a
 * "+auto" segment (the facade may append "+partial-mock" after it). The UI shows an "unreviewed version"
 * banner for it.
 */
export function isUnreviewedVersion(knowledgeVersion: string): boolean {
  return knowledgeVersion.split("+").includes("auto");
}

/**
 * Vaccines the real engine answers: those with at least one rule row of the "recommendation" layer
 * for that vaccine (rows written for "*" do not count). The others keep the mock cards (MOCK badge).
 */
export function realVaccines(kb: KnowledgeBase): VaccineId[] {
  const withRows = new Set(kb.rules.filter((rule) => rule.layer === "recommendation").map((rule) => rule.vaccine));
  return CARD_ORDER.filter((vaccine) => withRows.has(vaccine));
}

/** Which backend answers once the knowledge base is loaded. B5: "real". */
const ACTIVE: "hybrid" | "real" = "hybrid";

/** Thrown by the synchronous facade calls while the knowledge chunk is still loading. */
export class KnowledgeLoadingError extends Error {
  constructor() {
    super("The knowledge base is still loading. Try again in a moment.");
    this.name = "KnowledgeLoadingError";
  }
}

function now(): number {
  return typeof performance === "undefined" ? 0 : performance.now();
}

let lastMs: number | null = null;

/**
 * Measures the computation without writing the time into the result: two evaluations of the same
 * input are strictly equal (the screens compare results with a deep equality). The measured time
 * is read with `lastEvaluationMs()`.
 */
function timed(compute: () => ConsultationResult): ConsultationResult {
  const start = now();
  const result = compute();
  lastMs = Math.round((now() - start) * 10) / 10;
  return result;
}

/** Duration of the last evaluation in milliseconds (null = nothing evaluated yet). */
export function lastEvaluationMs(): number | null {
  return lastMs;
}

/**
 * The knowledge base the engine reads: the official one (cantonal table, conflicts, sources, rules),
 * plus, per vaccine, the narrow rule rows of the B3 fixture when `knowledge.json` has no row for that
 * vaccine yet ("*" rows count as their own vaccine). An official row replaces every fixture row of
 * its vaccine: the two sources are never mixed inside one card.
 */
export function mergeKnowledge(official: KnowledgeBase, narrow: KnowledgeBase): KnowledgeBase {
  const officialKeys = new Set(official.rules.map((rule) => rule.vaccine));
  const borrowed = narrow.rules.filter((rule) => !officialKeys.has(rule.vaccine));
  const knownTerms = new Set(official.glossary.map((entry) => entry.id));
  return {
    ...official,
    knowledgeVersion:
      borrowed.length > 0 ? `${official.knowledgeVersion}+${narrow.knowledgeVersion}` : official.knowledgeVersion,
    rules: [...official.rules, ...borrowed],
    glossary: [...official.glossary, ...narrow.glossary.filter((entry) => !knownTerms.has(entry.id))],
  };
}

/**
 * The real engine for all eight vaccines. The question parser and the booklet reader are not
 * verdicts: they stay on the local implementations of src/mocks/ until B4 and B6 replace them.
 */
export function createRealBackend(knowledge: KnowledgeBase): EngineBackend {
  return {
    knowledgeBase: knowledge,
    parseQuestion: (text, lang) => parseQuestionWithFallback(text, lang, knowledge),
    evaluateConsultation: (input) => evaluate(input, knowledge, input.referenceDate),
    getDemoBooklets: () => [], // no demo booklet in the app: real photos only (#7 amendment a)
    readBooklet: (files) => readBookletViaServer(files, newPatientInput().referenceDate, undefined, knowledge.brandMappings),
    evaluateBooklet: (review, input) => {
      const filled = inputFromBooklet(review, input, adultAgeOf(knowledge));
      return withUnphotographedSections(evaluate(filled, knowledge, filled.referenceDate), review);
    },
  };
}

/**
 * The engine answers `realVaccines(knowledge)`; the other cards are the mock cards, in the same order.
 * Follow-up questions are found by replaying this same mix, so a question never cites a card
 * that it does not change.
 */
export function createHybridBackend(knowledge: KnowledgeBase): EngineBackend {
  const real = realVaccines(knowledge);
  const isReal = (vaccine: VaccineId) => real.includes(vaccine);
  const allReal = CARD_ORDER.every(isReal);
  const knowledgeBase: KnowledgeBase = {
    ...knowledge,
    knowledgeVersion: allReal ? knowledge.knowledgeVersion : `${knowledge.knowledgeVersion}+partial-mock`,
    patientExplainers:
      knowledge.patientExplainers.length > 0
        ? knowledge.patientExplainers
        : mockBackend.knowledgeBase.patientExplainers,
  };

  const evaluateHybrid = (input: PatientInput): ConsultationResult => {
    const today = input.referenceDate;
    const cardsFor: CardEvaluator = (replayed, vaccines) => {
      const fromEngine = evaluateCards(replayed, knowledge, today, vaccines.filter(isReal));
      const fromMock = vaccines.every(isReal) ? [] : mockBackend.evaluateConsultation(replayed).verdicts;
      return vaccines.flatMap((vaccine) =>
        (isReal(vaccine) ? fromEngine : fromMock).filter((item) => item.vaccine === vaccine),
      );
    };
    const requested = input.requestedVaccines;
    const followUps = buildFollowUps(input, cardsFor);
    return {
      referenceDate: today,
      coverageEvaluationDate: coverageEvaluationDate(knowledge, today),
      knowledgeVersion: knowledgeBase.knowledgeVersion,
      input,
      verdicts: linkFollowUps(orderCards(cardsFor(input, CARD_ORDER), requested), followUps),
      followUps,
      coadministration: requested.every(isReal)
        ? evaluateCoadministrationAnswer(requested, knowledge, today)
        : mockBackend.evaluateConsultation(input).coadministration,
      refusal: null,
      generalWarnings: generalWarnings(knowledge, today),
      computedInMs: 0,
    };
  };

  return {
    knowledgeBase,
    parseQuestion: (text, lang) => parseQuestionWithFallback(text, lang, knowledge),
    evaluateConsultation: evaluateHybrid,
    getDemoBooklets: () => [], // no demo booklet in the app: real photos only (#7 amendment a)
    readBooklet: (files) => readBookletViaServer(files, newPatientInput().referenceDate, undefined, knowledge.brandMappings),
    evaluateBooklet: (review, input) => withUnphotographedSections(evaluateHybrid(inputFromBooklet(review, input, adultAgeOf(knowledge))), review),
  };
}

let loaded: { real: EngineBackend; hybrid: EngineBackend } | null = null;
let loading: Promise<void> | null = null;

/**
 * Loads the knowledge base (dynamic import: a separate chunk, fetched on first use of the facade).
 * Safe to call many times. The UI does not have to call it: `parseQuestion` and `readBooklet`
 * wait for it, and every other facade function starts it.
 */
export function loadKnowledge(): Promise<void> {
  loading ??= Promise.all([
    import("@/knowledge/knowledge.json"),
    import("@/engine/__fixtures__/kb.min.json"),
  ])
    .then(([official, narrow]) => {
      const knowledge = mergeKnowledge(official.default as KnowledgeBase, narrow.default as KnowledgeBase);
      loaded = { real: createRealBackend(knowledge), hybrid: createHybridBackend(knowledge) };
    })
    .catch((error: unknown) => {
      loading = null;
      throw error;
    });
  return loading;
}

/** True once verdicts can be computed. */
export function isKnowledgeLoaded(): boolean {
  return loaded !== null;
}

/** Starts loading in the background (errors surface on the next awaited call). */
function warmUp(): void {
  if (loaded === null) loadKnowledge().catch(() => undefined);
}

/** The backend that answers, or null while the knowledge base is loading. */
function active(): EngineBackend | null {
  if (loaded === null) {
    warmUp();
    return null;
  }
  return ACTIVE === "real" ? loaded.real : loaded.hybrid;
}

function activeOrThrow(): EngineBackend {
  const backend = active();
  if (backend === null) throw new KnowledgeLoadingError();
  return backend;
}

// ───────────────────────────── Knowledge ─────────────────────────────

/**
 * The knowledge base in use (rules, cantonal rows, conflicts, sources, change log).
 * While the real one is loading, this is the mock knowledge base (its version ends with "-mock").
 */
export function getKnowledgeBase(): KnowledgeBase {
  return (active() ?? mockBackend).knowledgeBase;
}

/**
 * A cited passage in the language of the screen: the official text in that language when the knowledge
 * base holds one, else our translation, else the stored passage (see src/lib/passages.ts).
 */
export function passageFor(citation: Citation, lang: Lang): Passage {
  return passageIn(getKnowledgeBase(), citation, lang);
}

/** A cell text of the cantonal table (e.g. the value of a conflict side) in the language of the screen. */
export function tableTextFor(text: string, lang: Lang): string {
  return tableTextIn(getKnowledgeBase(), text, lang);
}

/** One sentence that describes a rule row in plain language ("How it works" page). */
export function describeRule(rule: Rule): TemplateRef {
  switch (rule.type) {
    case "booster_every_n_years": {
      const bands = rule.params.byAgeAtLastDose
        .map((band) =>
          band.toAgeExclusive === null
            ? `${band.fromAge}+:${band.years}`
            : `${band.fromAge}-${band.toAgeExclusive - 1}:${band.years}`,
        )
        .join("|");
      return ref("rule.booster_every_n_years", { bands, years: rule.params.intervalYears });
    }
    case "interval": {
      const { months, years } = rule.params.minInterval;
      const total = months ?? (years === undefined ? null : years * 12);
      return ref("rule.interval", { months: total });
    }
    case "insurance_coverage":
      return ref("rule.insurance_coverage", {
        setting: rule.params.setting,
        slCheck: rule.params.slCheckRequired,
      });
    case "coadministration":
      return ref("rule.coadministration", {
        sameDay: rule.params.sameDayAllowed,
        differentSites: rule.params.differentSites,
      });
    default:
      return ref("rule.generic", { id: rule.id, type: rule.type });
  }
}

/** Part A texts for the given vaccines, in the given order (vaccines without a text are skipped). */
export function getPatientExplainers(vaccines: VaccineId[]): PatientExplainer[] {
  const explainers = getKnowledgeBase().patientExplainers;
  return vaccines.flatMap((vaccine) => explainers.filter((item) => item.vaccine === vaccine));
}

// ───────────────────────────── Patient input ─────────────────────────────

/** Oldest age the form accepts, as for a typed age. */
const OLDEST_AGE_YEARS = 120;

/**
 * Completed years on the reference day, computed by the engine's own date rule from a birth date.
 * null when there is no birth date, when it is not a calendar day, lies after the reference day or
 * gives an age the form would refuse. The screens show this value; they never compute an age themselves.
 */
export function ageFromBirthDate(birthDate: IsoDate | null, referenceDate: IsoDate): number | null {
  if (birthDate === null || !isIsoDay(birthDate) || !isIsoDay(referenceDate)) return null;
  const age = ageOn(birthDate, referenceDate);
  return age >= 0 && age <= OLDEST_AGE_YEARS ? age : null;
}

/** An empty input: "today" is the reference date of the knowledge base, everything else unknown. */
export function newPatientInput(): PatientInput {
  return {
    referenceDate: getKnowledgeBase().defaultReferenceDate,
    ageYears: null,
    birthDate: null,
    pharmacyCanton: null,
    residenceCanton: null,
    situations: {},
    clinical: {},
    pregnancyWeek: null,
    expectedDueDate: null,
    indication: "routine",
    hasVaccinationRecord: "unknown",
    history: [],
    requestedVaccines: [],
    fromBookletId: null,
  };
}

const TRI_STATES: readonly TriState[] = ["yes", "no", "unknown"];
const INDICATIONS: readonly IndicationType[] = [
  "routine",
  "occupational",
  "travel",
  "post_exposure",
];
const CLINICAL_KEYS: readonly (keyof ClinicalValues)[] = [
  "nyhaClass",
  "goldStage",
  "gfrMlMin",
  "cd4PerMicroL",
  "bmi",
  "hba1cPercent",
  "prednisoloneMgPerDay",
];

function toNumber(value: string | number | null): number | null {
  if (value === null || value === "") return null;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function toTriState(value: string | number | null): TriState | null {
  if (value === null) return "unknown";
  return TRI_STATES.find((item) => item === value) ?? null;
}

function toCanton(value: string | number | null): CantonCode | null | undefined {
  if (value === null || value === "") return null;
  return CANTON_CODES.find((code) => code === value);
}

function isStage(value: number): value is 1 | 2 | 3 | 4 {
  return value === 1 || value === 2 || value === 3 || value === 4;
}

/**
 * Returns a new input with the answer to one follow-up question written into the right field.
 * Pure: the given input is not modified. A value that does not fit the field leaves the input as is.
 */
export function applyAnswer(
  input: PatientInput,
  q: FollowUpQuestion,
  value: string | number | null,
): PatientInput {
  const field = q.field;
  switch (field) {
    case "ageYears": {
      const age = toNumber(value);
      return age !== null && age < 0 ? input : { ...input, ageYears: age };
    }
    case "birthDate":
      return { ...input, birthDate: typeof value === "string" && value !== "" ? value : null };
    case "pharmacyCanton":
    case "residenceCanton": {
      const canton = toCanton(value);
      return canton === undefined ? input : { ...input, [field]: canton };
    }
    case "indication": {
      const indication = INDICATIONS.find((item) => item === value);
      return indication ? { ...input, indication } : input;
    }
    case "hasVaccinationRecord": {
      const answer = toTriState(value);
      return answer ? { ...input, hasVaccinationRecord: answer } : input;
    }
    case "pregnancyWeek":
      return { ...input, pregnancyWeek: toNumber(value) };
    case "historyDate":
      // Dates of past doses are corrected on the booklet review screen, not through a follow-up.
      return input;
    default:
      break;
  }

  const clinicalKey = CLINICAL_KEYS.find((key) => key === field);
  if (clinicalKey) {
    const clinical: ClinicalValues = { ...input.clinical };
    const amount = toNumber(value);
    if (amount === null) {
      delete clinical[clinicalKey];
    } else if (clinicalKey === "nyhaClass" || clinicalKey === "goldStage") {
      if (!isStage(amount)) return input;
      clinical[clinicalKey] = amount;
    } else {
      clinical[clinicalKey] = amount;
    }
    return { ...input, clinical };
  }

  // Check if this is a cluster gateway question (e.g., "cluster.chronic_diseases")
  const clusterMatch = typeof field === "string" && (field as string).startsWith("cluster.");
  if (clusterMatch) {
    const clusterId = (field as string).replace("cluster.", "") as any;
    const answer = toTriState(value);
    if (answer) {
      // Use applyClusterGatewayAnswer to auto-set cluster conditions if answered "no"
      return applyClusterGatewayAnswer(clusterId, answer, input);
    }
    return input;
  }

  // Every remaining field is a situation flag (yes / no / unknown).
  const answer = toTriState(value);
  return answer ? { ...input, situations: withSituationAnswer(input.situations, field as SituationFlag, answer) } : input;
}

// ───────────────────────────── Consultation ─────────────────────────────

/**
 * Free-text question -> structured fields shown as editable chips. The parser never answers:
 * the pharmacist confirms the fields, then `evaluateConsultation` computes the answer.
 */
export async function parseQuestion(text: string, lang: Lang): Promise<ParsedQuestion> {
  await loadKnowledge();
  return activeOrThrow().parseQuestion(text, lang);
}

/**
 * Computes every card for this person. Same input, same result (duration: `lastEvaluationMs()`).
 * Throws while the knowledge base is loading: a verdict is never replaced by a mock.
 */
export function evaluateConsultation(input: PatientInput): ConsultationResult {
  const backend = activeOrThrow();
  return timed(() => backend.evaluateConsultation(input));
}

/**
 * Same as `evaluateConsultation`, but waits for the knowledge chunk instead of throwing: the UI can
 * show a loading state, then the real verdict (never a mock card, never an error page).
 */
export async function evaluateConsultationWhenReady(input: PatientInput): Promise<ConsultationResult> {
  await loadKnowledge();
  return evaluateConsultation(input);
}

/**
 * Only the questions whose answer can change a requested card, sorted by priority.
 * Empty while the knowledge base is loading.
 */
export function getFollowUpQuestions(input: PatientInput): FollowUpQuestion[] {
  const backend = active();
  return backend === null ? [] : backend.evaluateConsultation(input).followUps;
}

// ───────────────────────────── Booklet ─────────────────────────────

/** No demo booklet in the app, loading or not: only a photo is read (#7 amendment a, D29). */
export function getDemoBooklets(): BookletReview[] {
  return active()?.getDemoBooklets() ?? [];
}

/** Booklet photos -> transcription + interpretation, to be confirmed by the pharmacist. */
export async function readBooklet(files: File[]): Promise<BookletReview> {
  await loadKnowledge();
  return activeOrThrow().readBooklet(files);
}

/** Status per vaccine from a reviewed booklet (the pharmacist's corrections win over the reading). */
export function evaluateBooklet(review: BookletReview, input: PatientInput): ConsultationResult {
  const backend = activeOrThrow();
  return timed(() => backend.evaluateBooklet(review, input));
}
