/**
 * MOCK DATA: Part A patient explainers (annex B.6). Drafts only: the real texts are written by C,
 * reviewed, and stored in knowledge.json by pipeline 1. No medical fact is invented here:
 * the only real sentence is the zoster schedule, quoted from D02 p19.
 */
import type { LocalizedText, PatientExplainer, VaccineId } from "@/lib/contracts";
import { Q } from "./citations";

const DRAFT: LocalizedText = {
  de: "[Entwurf – Text folgt (C)]",
  fr: "[Brouillon – texte à venir (C)]",
};

function draft(
  vaccine: VaccineId,
  nextStep: LocalizedText | null,
  citations: PatientExplainer["citations"],
): PatientExplainer {
  return {
    vaccine,
    protectsAgainst: { ...DRAFT },
    whyRecommended: { ...DRAFT },
    nextStep,
    sideEffects: null,
    citations,
    status: "draft",
    reviewedBy: null,
    reviewedAt: null,
  };
}

export const mockPatientExplainers: PatientExplainer[] = [
  draft("influenza", null, []),
  draft("dtp_booster", null, []),
  draft("zoster", { de: "2 Dosen im Abstand von 2 Monaten", fr: "2 doses à 2 mois d'intervalle" }, [
    ...Q.hzOkp65,
  ]),
];
