/**
 * MOCK knowledge base for the UI (annex B.1). `knowledgeVersion` ends with "-mock": the UI shows a MOCK badge.
 * It holds only what the mock scenarios need: 9 sources, 16 cantonal rows (NE, ZH), 3 NE conflicts,
 * 5 rule rows with verified quotes (status "validated", NOT reviewed). The real knowledge base
 * (src/knowledge/knowledge.json) is built by pipeline 1 and replaces this file in B5.
 */
import type { CantonPermission, Conflict, KnowledgeBase, Rule } from "@/lib/contracts";
import { ref } from "@/i18n/answers";
import { mockCantonPermissions, mockCantons, mockCantonSources } from "./cantonal-rows";
import { Q, mockSources, tableCell } from "./citations";
import { mockPatientExplainers } from "./explainers";

export const MOCK_KNOWLEDGE_VERSION = "0.1.0-mock";

const MOCK_RULE_NOTE =
  "Mock row (B1-0): quotes verified, row not reviewed. Replaced by pipeline 1.";

const ruleDefaults = {
  validTo: null,
  reviewStatus: "validated",
  reviewedBy: null,
  reviewedAt: null,
  notes: MOCK_RULE_NOTE,
} as const;

const rules: Rule[] = [
  {
    ...ruleDefaults,
    id: "DTP.BOOST.AGE_AT_DOSE",
    type: "booster_every_n_years",
    layer: "recommendation",
    vaccine: "dtp_booster",
    validFrom: null,
    citations: [...Q.dtInterval, ...Q.dtNoCatchUp],
    templateKey: "rule.booster_every_n_years",
    params: {
      intervalYears: null,
      byAgeAtLastDose: [
        { fromAge: 25, toAgeExclusive: 65, years: 20 },
        { fromAge: 65, toAgeExclusive: null, years: 10 },
      ],
      modifiers: [],
      catchUpMissedBoosters: false,
      requiresPersistingRisk: false,
    },
  },
  {
    ...ruleDefaults,
    id: "COV.INTERVAL.MIN",
    type: "interval",
    layer: "recommendation",
    vaccine: "covid19",
    validFrom: null,
    citations: [...Q.covInterval],
    templateKey: "rule.interval",
    params: {
      sinceEvents: ["last_dose_same_vaccine", "confirmed_infection"],
      priorProductClasses: [],
      minInterval: { months: 6 },
      exceptionInterval: null,
    },
  },
  {
    ...ruleDefaults,
    id: "HZ.OKP.AGE65",
    type: "insurance_coverage",
    layer: "coverage",
    vaccine: "zoster",
    validFrom: "2027-01-01",
    citations: [...Q.hzOkp65, ...Q.pharmacyWithoutOrder],
    templateKey: "rule.insurance_coverage",
    params: {
      setting: "pharmacy_without_order",
      whenAll: [{ fact: "ageYears", op: ">=", value: 65 }],
      schedule: "2 Dosen im Abstand von 2 Monaten",
      limitations: [...Q.hzSubunit],
      slCheckRequired: true,
    },
  },
  {
    ...ruleDefaults,
    id: "RSV.OKP.ADULTS",
    type: "insurance_coverage",
    layer: "coverage",
    vaccine: "rsv",
    validFrom: "2027-01-01",
    citations: [...Q.rsvNoOkp],
    templateKey: "rule.insurance_coverage",
    params: {
      setting: "not_covered",
      whenAll: [{ fact: "pregnant", op: "!=", value: "yes" }],
      schedule: null,
      limitations: [],
      slCheckRequired: true,
    },
  },
  {
    ...ruleDefaults,
    id: "COADMIN.GENERAL",
    type: "coadministration",
    layer: "coadministration",
    vaccine: "*",
    validFrom: null,
    citations: [...Q.coadmin, ...Q.coadminSites],
    templateKey: "rule.coadministration",
    params: {
      vaccines: ["*"],
      sameDayAllowed: true,
      minSpacingDays: null,
      differentSites: true,
    },
  },
];

function row(key: string): CantonPermission {
  const found = mockCantonPermissions[key];
  if (!found) throw new Error(`mock: no cantonal row ${key}`);
  return found;
}

function rowNumber(permission: CantonPermission): number {
  const number = permission.provenance.row;
  if (number === null) throw new Error(`mock: no row number for ${permission.key}`);
  return number;
}

const neSource = mockCantonSources.NE;
if (!neSource) throw new Error("mock: no cantonal source for NE");

const RESOLUTION_RULE =
  '02_Cantonal_table.xlsx, sheet README, row 16: "Where they disagree, the cantonal text is used (cantonal rules prevail) and the difference is noted."';

/** NE: the cantonal list does not include the vaccine, the pharmaSuisse overview shows it as allowed. */
function statusConflict(id: string, key: string): Conflict {
  const permission = row(key);
  const rowNo = rowNumber(permission);
  return {
    id,
    type: "cantonal_vs_pharmasuisse_status",
    severity: "high",
    key,
    canton: permission.canton,
    vaccine: permission.vaccine,
    values: [
      {
        sourceId: `CANTON_${permission.canton}`,
        field: "Pharmacist may vaccinate",
        value: permission.label,
        citation: permission.note
          ? tableCell(rowNo, "Vaccine-specific note", permission.note)
          : null,
      },
      {
        sourceId: "D04",
        field: "pharmaSuisse 11.11.2026",
        value: permission.pharmasuisse.label,
        citation: tableCell(rowNo, "pharmaSuisse 11.11.2026", permission.pharmasuisse.label),
      },
    ],
    policy: "cantonal_text_prevails",
    resolution: `${permission.code} (${permission.prescriptionRaw})`,
    resolutionRule: RESOLUTION_RULE,
    whereToCheck: ref("check.cantonal_text", { title: neSource!.title, url: neSource!.url }),
    noteRaw: permission.note,
    status: "resolved_by_policy",
    provenance: permission.provenance,
  };
}

/** NE zoster: the cantonal text sets a minimum age, the pharmaSuisse overview shows no age limit. */
function ageConflict(id: string, key: string): Conflict {
  const permission = row(key);
  const rowNo = rowNumber(permission);
  const note = permission.note ? tableCell(rowNo, "Vaccine-specific note", permission.note) : null;
  return {
    id,
    type: "cantonal_vs_pharmasuisse_age",
    severity: "medium",
    key,
    canton: permission.canton,
    vaccine: permission.vaccine,
    values: [
      {
        sourceId: `CANTON_${permission.canton}`,
        field: "Min. age",
        value: String(permission.minAge),
        citation: note,
      },
      { sourceId: "D04", field: "Min. age", value: "no age limit", citation: note },
    ],
    policy: "cantonal_text_prevails",
    resolution: `Min. age ${permission.minAge}`,
    resolutionRule: RESOLUTION_RULE,
    whereToCheck: ref("check.cantonal_text", { title: neSource!.title, url: neSource!.url }),
    noteRaw: permission.note,
    status: "resolved_by_policy",
    provenance: permission.provenance,
  };
}

const conflicts: Conflict[] = [
  statusConflict("C-NE-pneumococcal-status", "NE|pneumococcal"),
  statusConflict("C-NE-meningococcal-status", "NE|meningococcal"),
  ageConflict("C-NE-zoster-age", "NE|zoster"),
];

export const mockKnowledgeBase: KnowledgeBase = {
  schemaVersion: 1,
  knowledgeVersion: MOCK_KNOWLEDGE_VERSION,
  sourcesSha256: "mock",
  dataFreezeDate: "2026-12-02",
  defaultReferenceDate: "2026-12-05",
  sources: mockSources,
  rules,
  cantonPermissions: mockCantonPermissions,
  cantons: mockCantons,
  nationalRules: [],
  conflicts,
  brandMappings: [],
  glossary: [],
  patientExplainers: mockPatientExplainers,
  changeLog: [
    {
      version: MOCK_KNOWLEDGE_VERSION,
      date: "2026-12-05",
      summary: {
        de: "Mock-Wissensbasis für die UI",
        fr: "Base de connaissances fictive pour l'UI",
      },
      ruleIdsChanged: [],
      approvedBy: null,
      testsPassed: null,
      testsTotal: null,
    },
  ],
  testScore: null,
};
