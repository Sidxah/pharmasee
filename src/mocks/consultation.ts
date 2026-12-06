/**
 * MOCK consultation results (annex B.3 to B.5). This is NOT the engine and NOT a validated answer.
 *
 * Three fixed scenarios, chosen from the input:
 *  - booklet "B1" (annex B.5): TBE booster due under both readings of the unclear date, dT up to date;
 *  - 65 years or older (annex B.3): the eight cards of the Neuchâtel demo flow;
 *  - anyone else (annex B.4): influenza and zoster "not indicated", the rest "information missing".
 * What reacts to the input: the pharmacy canton (rows of the cantonal table, NE and ZH only in the
 * mock), the cantonal minimum age, the immunodeficiency answer, and the confirmation of the unclear
 * booklet date. Everything else is fixed scenario data. The real engine (src/engine/) replaces this
 * file in B5 behind the same facade.
 */
import type {
  AppliedConflict,
  CalculationStep,
  Citation,
  CoadministrationAnswer,
  ConsultationResult,
  FollowUpQuestion,
  InsuranceCoverage,
  IsoDate,
  PatientInput,
  PermissionVerdict,
  TemplateRef,
  VaccineId,
  VaccineVerdict,
  VerdictStatus,
} from "@/lib/contracts";
import { ref } from "@/i18n/answers";
import { Q, tableCell } from "./citations";
import { mockKnowledgeBase } from "./knowledge";

// ───────────────────────────── Scenario data ─────────────────────────────

/** Card order of annex B.3. */
const CARD_ORDER: VaccineId[] = [
  "dtp_booster",
  "influenza",
  "covid19",
  "zoster",
  "pneumococcal",
  "tbe",
  "rsv",
  "meningococcal",
];

/** OKP rules are evaluated for the date they come into force (D03 p4, open mentor question 1). */
const COVERAGE_DATE: IsoDate = "2027-01-01";

/** Annex B.3: history of the 65+ scenario (reference transcription of the French demo booklet). */
const SENIOR = {
  birthDate: "1959-08-02",
  lastDt: "2004-09-07",
  lastFlu: "2025-11-03",
  lastCovid: "2025-11-03",
  zosterDose1: "2026-10-15",
} as const;

/** Annex B.5: history of the German demo booklet. */
const YOUNG_ADULT = {
  bookletId: "B1",
  birthDate: "1992-03-14",
  lastDtpa: "2017-05-22",
  tbeLineId: "B1-12",
  tbeReadings: ["2016-01-19", "2016-11-19"],
} as const;

// Numbers used by the mock cards. Each one appears in the quote cited next to it.
const DT_BAND = { fromAge: 25, toAge: 64, years: 20 } as const; // Q.dtInterval
const DT_RULE_ID = "DTP.BOOST.AGE_AT_DOSE";
const COVID_MIN_MONTHS = 6; // Q.covInterval
const COVID_RULE_ID = "COV.INTERVAL.MIN";
const ZOSTER_DOSES = 2; // Q.hzOkp65
const ZOSTER_SPACING_MONTHS = 2; // Q.hzOkp65
const ZOSTER_RULE_ID = "HZ.OKP.AGE65";
const ZOSTER_RISK_MIN_AGE = 50; // Q.hzOkp50Immunodeficiency
const TBE_BOOSTER_YEARS = 10; // Q.tbeBoost
const SENIOR_MIN_AGE = 65; // Q.fluOkp65, Q.covOkp65, Q.hzOkp65, Q.pcvOkp65
const RSV_ALL_FROM_AGE = 75; // the "75+" passage of D05 is not verified yet: the mock says "information missing"

// ───────────────────────────── Small helpers (mock only) ─────────────────────────────

function dateParts(iso: IsoDate): [number, number, number] {
  const [year = "0", month = "1", day = "1"] = iso.split("-");
  return [Number(year), Number(month), Number(day)];
}

function addMonths(iso: IsoDate, months: number): IsoDate {
  const [year, month, day] = dateParts(iso);
  return new Date(Date.UTC(year, month - 1 + months, day)).toISOString().slice(0, 10);
}

function addYears(iso: IsoDate, years: number): IsoDate {
  return addMonths(iso, years * 12);
}

/** Completed years on a given day (birthday rule). */
function ageOn(birthDate: IsoDate, on: IsoDate): number {
  const [birthYear, birthMonth, birthDay] = dateParts(birthDate);
  const [year, month, day] = dateParts(on);
  const beforeBirthday = month < birthMonth || (month === birthMonth && day < birthDay);
  return year - birthYear - (beforeBirthday ? 1 : 0);
}

function first(citations: Citation[]): Citation | null {
  return citations[0] ?? null;
}

type StepExtra = Partial<
  Pick<CalculationStep, "ruleId" | "inputDate" | "outputDate" | "citation" | "isResult">
>;

function step(
  operation: CalculationStep["operation"],
  text: TemplateRef,
  extra: StepExtra = {},
): Omit<CalculationStep, "step"> {
  return {
    operation,
    text,
    ruleId: null,
    inputDate: null,
    outputDate: null,
    citation: null,
    isResult: false,
    ...extra,
  };
}

function numbered(steps: Omit<CalculationStep, "step">[]): CalculationStep[] {
  return steps.map((item, index) => ({ step: index + 1, ...item }));
}

function coverage(
  status: InsuranceCoverage["status"],
  reason: TemplateRef,
  citations: Citation[],
  slCheckRequired = false,
): InsuranceCoverage {
  return {
    status,
    evaluatedAt: COVERAGE_DATE,
    effectiveFrom: status === "unknown" ? null : COVERAGE_DATE,
    slCheckRequired,
    reason,
    citations,
  };
}

const coverageUnknown = () => coverage("unknown", ref("coverage.unknown", {}), []);
const coverageMatched = (citations: Citation[], slCheckRequired = false) =>
  coverage("covered", ref("coverage.indication_matched", {}), citations, slCheckRequired);

// ───────────────────────────── Card assembly ─────────────────────────────

type DoctorReason = VaccineVerdict["doctorReasons"][number];

/** The canton-independent part of a card. `finishCard` adds permission, conflicts and follow-up links. */
interface CardSpec {
  vaccine: VaccineId;
  status: VerdictStatus;
  reasons: TemplateRef[];
  coverage: InsuranceCoverage;
  citations?: Citation[];
  calculation?: CalculationStep[];
  nextDoseDate?: IsoDate;
  nextDoseDateAlternatives?: IsoDate[];
  productClass?: string;
  whereToCheck?: TemplateRef;
  ruleIdsFired?: string[];
  /** OKP coverage in the pharmacy only on medical order (D03 p3). */
  medicalOrder?: DoctorReason;
}

interface Context {
  input: PatientInput;
  age: number | null;
  today: IsoDate;
  followUps: FollowUpQuestion[];
}

const ACTIONABLE: VerdictStatus[] = ["due", "booster_due", "catch_up_needed", "not_yet_due"];

function finishCard(spec: CardSpec, context: Context): VaccineVerdict {
  const { input, age, followUps } = context;
  const canton = input.pharmacyCanton;
  const row = canton
    ? (mockKnowledgeBase.cantonPermissions[`${canton}|${spec.vaccine}`] ?? null)
    : null;
  const actionable = ACTIONABLE.includes(spec.status);
  const citations = [...(spec.citations ?? [])];
  const doctorReasons: DoctorReason[] = [];
  let permission: PermissionVerdict = "unknown";
  let whereToCheck: TemplateRef | null = spec.whereToCheck ?? null;

  if (canton && !row) {
    // The mock table only has NE and ZH: say so instead of guessing.
    whereToCheck = whereToCheck ?? ref("check.canton_missing", {});
  }
  if (canton && row) {
    const rowNumber = row.provenance.row ?? 0;
    const statusCell = tableCell(rowNumber, "Pharmacist may vaccinate", row.label);
    citations.push(statusCell);
    if (row.code === "N") {
      permission = "doctor_needed";
      doctorReasons.push({
        reason: ref("doctor.not_on_cantonal_list", { canton }),
        citation: statusCell,
      });
    } else if (age === null) {
      permission = "unknown";
    } else if (row.minAge !== null && age < row.minAge) {
      permission = "doctor_needed";
      doctorReasons.push({
        reason: ref("doctor.below_cantonal_min_age", { canton, minAge: row.minAge }),
        citation: tableCell(rowNumber, "Min. age", String(row.minAge)),
      });
    } else {
      permission = row.code === "F" ? "pharmacy_follow_up_only" : "pharmacy_may_vaccinate";
    }
  }
  if (spec.medicalOrder) {
    doctorReasons.push(spec.medicalOrder);
    if (permission !== "doctor_needed") permission = "medical_order_needed";
  }

  const conflicts: AppliedConflict[] = [];
  for (const conflictId of row?.conflictIds ?? []) {
    const conflict = mockKnowledgeBase.conflicts.find((item) => item.id === conflictId);
    if (!conflict || !row) continue;
    const isAgeConflict = conflict.type === "cantonal_vs_pharmasuisse_age";
    const minAge = row.minAge;
    const sourcesDifferHere = isAgeConflict
      ? age !== null && minAge !== null && age < minAge
      : true;
    const impactsThisPatient = actionable && sourcesDifferHere;
    let applied: TemplateRef = ref("conflict.no_impact_for_this_person", {});
    if (impactsThisPatient) {
      applied =
        isAgeConflict && minAge !== null
          ? ref("conflict.applied_cantonal_min_age", { minAge })
          : ref("conflict.applied_cantonal_text_doctor", {});
    }
    conflicts.push({ conflict, impactsThisPatient, applied });
  }

  const ruleIdsFired = spec.ruleIdsFired ?? [];
  const restricted = permission === "doctor_needed" || permission === "medical_order_needed";

  return {
    vaccine: spec.vaccine,
    requested: input.requestedVaccines.includes(spec.vaccine),
    status: spec.status,
    permission,
    cantonPermission: row,
    insuranceCoverage: spec.coverage,
    nextDoseDate: spec.nextDoseDate ?? null,
    nextDoseDateAlternatives: spec.nextDoseDateAlternatives ?? [],
    productClass: spec.productClass ?? null,
    reasons: spec.reasons,
    citations,
    calculation: spec.calculation ?? [],
    conflicts,
    needsDoctor: restricted && spec.status !== "not_indicated" && spec.status !== "up_to_date",
    doctorReasons,
    whereToCheck,
    followUpIds: followUps
      .filter((question) => question.affectsVaccines.includes(spec.vaccine))
      .map((question) => question.id),
    ruleIdsFired,
    unreviewedRules: ruleIdsFired.some((id) => {
      const rule = mockKnowledgeBase.rules.find((item) => item.id === id);
      return !rule || rule.reviewStatus !== "approved";
    }),
  };
}

// ───────────────────────────── Follow-up questions ─────────────────────────────

function followUp(
  field: FollowUpQuestion["field"],
  question: TemplateRef,
  answerType: FollowUpQuestion["answerType"],
  affectsVaccines: VaccineId[],
  priority: number,
): FollowUpQuestion {
  return {
    id: `fu.${field}`,
    field,
    question,
    answerType,
    choices: null,
    whyAsked: ref("question.why_changes_answer_for", { vaccines: affectsVaccines.join(",") }),
    affectsVaccines,
    priority,
  };
}

function buildFollowUps(
  input: PatientInput,
  age: number | null,
  withRiskQuestions: boolean,
): FollowUpQuestion[] {
  const questions: FollowUpQuestion[] = [];
  if (age === null) {
    questions.push(
      followUp("ageYears", ref("question.age_years", {}), "number", [...CARD_ORDER], 1),
    );
  }
  if (input.pharmacyCanton === null) {
    questions.push(
      followUp("pharmacyCanton", ref("question.pharmacy_canton", {}), "canton", [...CARD_ORDER], 2),
    );
  }
  if (withRiskQuestions) {
    if ((input.situations.immunodeficiency ?? "unknown") === "unknown") {
      questions.push(
        followUp(
          "immunodeficiency",
          ref("question.immunodeficiency", {}),
          "yes_no_unknown",
          ["zoster", "influenza", "covid19", "pneumococcal"],
          3,
        ),
      );
    }
    if ((input.situations.chronic_lung_disease ?? "unknown") === "unknown") {
      questions.push(
        followUp(
          "chronic_lung_disease",
          ref("question.chronic_lung_disease", {}),
          "yes_no_unknown",
          ["influenza", "covid19", "pneumococcal", "rsv"],
          4,
        ),
      );
    }
    if (input.hasVaccinationRecord === "unknown" && input.fromBookletId === null) {
      questions.push(
        followUp(
          "hasVaccinationRecord",
          ref("question.has_vaccination_record", {}),
          "yes_no_unknown",
          [...CARD_ORDER],
          5,
        ),
      );
    }
  }
  return questions;
}

// ───────────────────────────── Cards shared by several scenarios ─────────────────────────────

/** "Information missing": the mock has no rule row for this vaccine and this person. */
function missingCard(vaccine: VaccineId, context: Context): CardSpec {
  const openQuestion = context.followUps.some((question) =>
    question.affectsVaccines.includes(vaccine),
  );
  const notPregnant = context.input.situations.pregnant !== "yes";
  const spec: CardSpec = {
    vaccine,
    status: "information_missing",
    reasons: [
      openQuestion
        ? ref("reason.ask_risk_factors", {})
        : ref("reason.no_rule_in_mock_knowledge", {}),
    ],
    coverage:
      vaccine === "rsv" && notPregnant
        ? coverage("not_covered", ref("coverage.rsv_adults_not_covered", {}), [...Q.rsvNoOkp])
        : coverageUnknown(),
  };
  if (openQuestion) spec.whereToCheck = ref("check.answer_follow_ups", {});
  return spec;
}

/** dT booster: interval set by the age at the last dose (annex B.3 and B.5). */
function dtBoosterCard(
  lastDose: IsoDate,
  birthDate: IsoDate,
  today: IsoDate,
  whenDue: InsuranceCoverage,
): CardSpec {
  const ageAtDose = ageOn(birthDate, lastDose);
  const next = addYears(lastDose, DT_BAND.years);
  const reached = next <= today;
  return {
    vaccine: "dtp_booster",
    status: reached ? "booster_due" : "up_to_date",
    reasons: [
      reached
        ? ref("reason.booster_due_since", { date: next })
        : ref("reason.up_to_date_until", { date: next }),
    ],
    coverage: reached ? whenDue : coverageUnknown(),
    citations: [...Q.dtInterval, ...(reached ? whenDue.citations : [])],
    nextDoseDate: next,
    productClass: "dT",
    ruleIdsFired: [DT_RULE_ID],
    calculation: numbered([
      step("read_input", ref("calc.last_dose", { date: lastDose }), { inputDate: lastDose }),
      step("read_input", ref("calc.age_at_dose", { age: ageAtDose })),
      step("select_rule", ref("calc.interval_by_age_at_dose", { ...DT_BAND }), {
        ruleId: DT_RULE_ID,
        citation: first(Q.dtInterval),
      }),
      step(
        "add_interval",
        ref("calc.add_years", { from: lastDose, years: DT_BAND.years, result: next }),
        { ruleId: DT_RULE_ID, inputDate: lastDose, outputDate: next, isResult: true },
      ),
      step(
        "compare",
        reached
          ? ref("calc.date_reached", { date: next, today })
          : ref("calc.date_not_reached", { date: next, today }),
      ),
    ]),
  };
}

// ───────────────────────────── Scenario B.3: 65 years or older ─────────────────────────────

function seniorCards(context: Context): CardSpec[] {
  const { today, age, input } = context;

  const covidNext = addMonths(SENIOR.lastCovid, COVID_MIN_MONTHS);
  const covidReached = covidNext <= today;
  const zosterNext = addMonths(SENIOR.zosterDose1, ZOSTER_SPACING_MONTHS);
  const zosterReached = zosterNext <= today;

  const influenza: CardSpec = {
    vaccine: "influenza",
    status: "due",
    reasons: [ref("reason.flu_yearly_no_dose_this_season", { lastDose: SENIOR.lastFlu })],
    coverage: coverageMatched([...Q.fluOkp65]),
    citations: [...Q.fluSeason, ...Q.fluOkp65],
    calculation: numbered([
      step("read_input", ref("calc.last_dose", { date: SENIOR.lastFlu }), {
        inputDate: SENIOR.lastFlu,
      }),
      step("select_rule", ref("calc.repeat_yearly", {}), { citation: first(Q.fluSeason) }),
      step("conclude", ref("calc.no_dose_this_season", { lastDose: SENIOR.lastFlu }), {
        isResult: true,
      }),
    ]),
  };

  const covid19: CardSpec = {
    vaccine: "covid19",
    status: covidReached ? "due" : "not_yet_due",
    reasons: [
      covidReached
        ? ref("reason.due_since", { date: covidNext })
        : ref("reason.next_dose_from", { dose: 1, date: covidNext }),
    ],
    coverage: coverageMatched([...Q.covOkp65]),
    citations: [...Q.covInterval, ...Q.covOkp65],
    nextDoseDate: covidNext,
    ruleIdsFired: [COVID_RULE_ID],
    calculation: numbered([
      step("read_input", ref("calc.last_dose", { date: SENIOR.lastCovid }), {
        inputDate: SENIOR.lastCovid,
      }),
      step("select_rule", ref("calc.interval_rule_months", { months: COVID_MIN_MONTHS }), {
        ruleId: COVID_RULE_ID,
        citation: first(Q.covInterval),
      }),
      step(
        "add_interval",
        ref("calc.add_months", {
          from: SENIOR.lastCovid,
          months: COVID_MIN_MONTHS,
          result: covidNext,
        }),
        {
          ruleId: COVID_RULE_ID,
          inputDate: SENIOR.lastCovid,
          outputDate: covidNext,
          isResult: true,
        },
      ),
      step(
        "compare",
        covidReached
          ? ref("calc.date_reached", { date: covidNext, today })
          : ref("calc.date_not_reached", { date: covidNext, today }),
      ),
    ]),
  };

  const zoster: CardSpec = {
    vaccine: "zoster",
    status: zosterReached ? "due" : "not_yet_due",
    reasons: [
      zosterReached
        ? ref("reason.due_since", { date: zosterNext })
        : ref("reason.next_dose_from", { dose: 2, date: zosterNext }),
    ],
    coverage: coverageMatched([...Q.hzOkp65, ...Q.hzSubunit], true),
    citations: [...Q.hzOkp65, ...Q.hzSubunit],
    nextDoseDate: zosterNext,
    productClass: "adjuvanted_subunit_zoster",
    ruleIdsFired: [ZOSTER_RULE_ID],
    calculation: numbered([
      step("read_input", ref("calc.dose_number_on", { dose: 1, date: SENIOR.zosterDose1 }), {
        inputDate: SENIOR.zosterDose1,
      }),
      step(
        "select_rule",
        ref("calc.series_spacing_months", { doses: ZOSTER_DOSES, months: ZOSTER_SPACING_MONTHS }),
        { ruleId: ZOSTER_RULE_ID, citation: Q.hzOkp65[1] ?? null },
      ),
      step(
        "add_interval",
        ref("calc.add_months", {
          from: SENIOR.zosterDose1,
          months: ZOSTER_SPACING_MONTHS,
          result: zosterNext,
        }),
        {
          ruleId: ZOSTER_RULE_ID,
          inputDate: SENIOR.zosterDose1,
          outputDate: zosterNext,
          isResult: true,
        },
      ),
      step(
        "compare",
        zosterReached
          ? ref("calc.date_reached", { date: zosterNext, today })
          : ref("calc.date_not_reached", { date: zosterNext, today }),
      ),
    ]),
  };

  const pneumococcal: CardSpec = {
    vaccine: "pneumococcal",
    status: "due",
    reasons: [ref("reason.single_conjugate_dose_from_age", { minAge: SENIOR_MIN_AGE })],
    coverage: coverageMatched([...Q.pcvOkp65]),
    citations: [...Q.pcvOkp65],
    productClass: "PCV",
  };

  const tbe: CardSpec = {
    vaccine: "tbe",
    status: "information_missing",
    reasons: [
      input.fromBookletId === null
        ? ref("reason.ask_risk_factors", {})
        : ref("reason.tbe_section_not_photographed", {}),
    ],
    coverage: coverageUnknown(),
    citations: [...Q.tbeArea, ...Q.tbeBoost],
    whereToCheck: ref("check.tbe_status_and_exposure", {}),
  };

  const rsvInHighRiskBand = age !== null && age < RSV_ALL_FROM_AGE;
  const rsv: CardSpec = {
    vaccine: "rsv",
    status: "information_missing",
    reasons: [
      rsvInHighRiskBand
        ? ref("reason.rsv_65_74_high_risk_only", {})
        : ref("reason.no_rule_in_mock_knowledge", {}),
    ],
    coverage: coverage("not_covered", ref("coverage.rsv_adults_not_covered", {}), [...Q.rsvNoOkp]),
    citations: rsvInHighRiskBand ? [...Q.rsv65to74HighRisk, ...Q.rsvDose] : [...Q.rsvDose],
  };

  const meningococcal: CardSpec = {
    vaccine: "meningococcal",
    status: "not_indicated",
    reasons: [ref("reason.not_indicated_from_inputs", {})],
    coverage: coverageUnknown(),
  };

  return [
    dtBoosterCard(SENIOR.lastDt, SENIOR.birthDate, today, coverageMatched([...Q.dtOkp65])),
    influenza,
    covid19,
    zoster,
    pneumococcal,
    tbe,
    rsv,
    meningococcal,
  ];
}

// ───────────────────────────── Scenario B.4: adult under 65 ─────────────────────────────

function adultCards(context: Context): CardSpec[] {
  const { age, input } = context;
  if (age === null) return CARD_ORDER.map((vaccine) => missingCard(vaccine, context));

  const immunodeficiency = input.situations.immunodeficiency === "yes";
  const riskEntered = immunodeficiency || input.situations.chronic_lung_disease === "yes";

  const influenza: CardSpec = riskEntered
    ? {
        vaccine: "influenza",
        status: "information_missing",
        reasons: [ref("reason.no_rule_in_mock_knowledge", {})],
        coverage: coverageUnknown(),
      }
    : {
        vaccine: "influenza",
        status: "not_indicated",
        reasons: [ref("reason.flu_optional_private", {})],
        coverage: coverage("not_covered", ref("coverage.no_indication_matched", {}), []),
        citations: [...Q.fluPrivate],
      };

  const zosterIndications = [...Q.hzOkp65.slice(0, 1), ...Q.hzOkp50Immunodeficiency];
  const zoster: CardSpec =
    immunodeficiency && age >= ZOSTER_RISK_MIN_AGE
      ? {
          vaccine: "zoster",
          status: "due",
          reasons: [
            ref("reason.zoster_immunodeficiency_from_age", { riskMinAge: ZOSTER_RISK_MIN_AGE }),
          ],
          coverage: coverage(
            "covered_with_medical_order",
            ref("coverage.covered_with_medical_order", {}),
            [...Q.hzOkp50Immunodeficiency, ...Q.medicalOrderSituations],
            true,
          ),
          citations: [...Q.hzOkp50Immunodeficiency, ...Q.hzSubunit, ...Q.medicalOrderSituations],
          productClass: "adjuvanted_subunit_zoster",
          medicalOrder: {
            reason: ref("doctor.immunodeficiency_medical_order", {}),
            citation: first(Q.medicalOrderSituations),
          },
        }
      : {
          vaccine: "zoster",
          status: "not_indicated",
          reasons: [
            ref("reason.zoster_under_age_only_with_immunodeficiency", {
              minAge: SENIOR_MIN_AGE,
              riskMinAge: ZOSTER_RISK_MIN_AGE,
            }),
          ],
          coverage: coverage(
            "not_covered",
            ref("coverage.no_indication_matched", {}),
            zosterIndications,
          ),
          citations: zosterIndications,
        };

  return CARD_ORDER.map((vaccine) => {
    if (vaccine === "influenza") return influenza;
    if (vaccine === "zoster") return zoster;
    return missingCard(vaccine, context);
  });
}

// ───────────────────────────── Scenario B.5: German demo booklet ─────────────────────────────

function youngAdultBookletCards(context: Context): CardSpec[] {
  const { today, input } = context;

  // The pharmacist may have confirmed one reading of the unclear date on the review screen.
  const entry = input.history.find((item) => item.bookletLineId === YOUNG_ADULT.tbeLineId);
  const confirmed =
    entry && entry.date && entry.datePrecision === "day" && entry.dateAlternatives.length === 0
      ? entry.date
      : null;
  const [readingA, readingB] = YOUNG_ADULT.tbeReadings;
  const dueA = addYears(readingA, TBE_BOOSTER_YEARS);
  const dueB = addYears(readingB, TBE_BOOSTER_YEARS);
  const ruleStep = step(
    "select_rule",
    ref("calc.interval_rule_years", { years: TBE_BOOSTER_YEARS }),
    {
      citation: first(Q.tbeBoost),
    },
  );

  let tbe: CardSpec;
  if (confirmed) {
    const next = addYears(confirmed, TBE_BOOSTER_YEARS);
    const reached = next <= today;
    tbe = {
      vaccine: "tbe",
      status: reached ? "booster_due" : "up_to_date",
      reasons: [
        reached
          ? ref("reason.booster_due_since", { date: next })
          : ref("reason.up_to_date_until", { date: next }),
      ],
      coverage: coverageUnknown(),
      citations: [...Q.tbeBoost, ...Q.tbeArea],
      nextDoseDate: next,
      calculation: numbered([
        step("read_input", ref("calc.last_dose", { date: confirmed }), { inputDate: confirmed }),
        ruleStep,
        step(
          "add_interval",
          ref("calc.add_years", { from: confirmed, years: TBE_BOOSTER_YEARS, result: next }),
          { inputDate: confirmed, outputDate: next, isResult: true },
        ),
        step(
          "compare",
          reached
            ? ref("calc.date_reached", { date: next, today })
            : ref("calc.date_not_reached", { date: next, today }),
        ),
      ]),
    };
  } else {
    const bothReached = dueA <= today && dueB <= today;
    tbe = {
      vaccine: "tbe",
      status: bothReached ? "booster_due" : "information_missing",
      reasons: [
        bothReached
          ? ref("reason.booster_due_both_readings", { a: dueA, b: dueB })
          : ref("reason.ask_risk_factors", {}),
      ],
      coverage: coverageUnknown(),
      citations: [...Q.tbeBoost, ...Q.tbeArea],
      nextDoseDateAlternatives: [dueA, dueB],
      calculation: numbered([
        step("read_input", ref("calc.ambiguous_date", { a: readingA, b: readingB })),
        ruleStep,
        step(
          "branch_on_alternative",
          ref("calc.reading_gives", { reading: readingA, years: TBE_BOOSTER_YEARS, result: dueA }),
          { inputDate: readingA, outputDate: dueA },
        ),
        step(
          "branch_on_alternative",
          ref("calc.reading_gives", { reading: readingB, years: TBE_BOOSTER_YEARS, result: dueB }),
          { inputDate: readingB, outputDate: dueB },
        ),
        ...(bothReached
          ? [step("conclude", ref("calc.both_readings_reached", { today }), { isResult: true })]
          : []),
      ]),
    };
  }

  const dtpBooster = dtBoosterCard(
    YOUNG_ADULT.lastDtpa,
    YOUNG_ADULT.birthDate,
    today,
    coverageMatched([...Q.dtOkp25]),
  );

  return CARD_ORDER.map((vaccine) => {
    if (vaccine === "tbe") return tbe;
    if (vaccine === "dtp_booster") return dtpBooster;
    return missingCard(vaccine, context);
  });
}

// ───────────────────────────── Entry point ─────────────────────────────

function coadministrationFor(requested: VaccineId[]): CoadministrationAnswer | null {
  if (requested.length < 2) return null;
  return {
    vaccines: requested,
    allowed: true,
    reason: ref("coadmin.same_day_different_sites", { vaccines: requested.join(",") }),
    citations: [
      ...Q.coadmin,
      ...(requested.includes("zoster") ? Q.hzCoadmin : []),
      ...Q.coadminSites,
    ],
  };
}

/** Mock of `evaluateConsultation`: same input, same output (no clock, no randomness, no network). */
export function mockEvaluateConsultation(input: PatientInput): ConsultationResult {
  const today = input.referenceDate;
  const age = input.ageYears ?? (input.birthDate ? ageOn(input.birthDate, today) : null);
  const fromGermanDemoBooklet = input.fromBookletId === YOUNG_ADULT.bookletId;
  const senior = !fromGermanDemoBooklet && age !== null && age >= SENIOR_MIN_AGE;

  const followUps = buildFollowUps(input, age, !senior);
  const context: Context = { input, age, today, followUps };
  const specs = fromGermanDemoBooklet
    ? youngAdultBookletCards(context)
    : senior
      ? seniorCards(context)
      : adultCards(context);

  const cards = specs.map((spec) => finishCard(spec, context));
  const requested = input.requestedVaccines;
  const verdicts = [
    ...requested.flatMap((vaccine) => cards.filter((card) => card.vaccine === vaccine)),
    ...cards.filter((card) => !requested.includes(card.vaccine)),
  ];

  return {
    referenceDate: today,
    coverageEvaluationDate: COVERAGE_DATE,
    knowledgeVersion: mockKnowledgeBase.knowledgeVersion,
    input,
    verdicts,
    followUps,
    coadministration: coadministrationFor(requested),
    refusal: null,
    generalWarnings: [ref("warning.okp_pharmacy_rules_from", { date: COVERAGE_DATE })],
    computedInMs: 0,
  };
}
