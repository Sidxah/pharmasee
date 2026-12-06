import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  CANTON_CODES,
  type BookletReview,
  type CantonCode,
  type ConsultationResult,
  type FollowUpQuestion,
  type MandatoryLang,
  type PatientInput,
  type VaccineId,
} from "@/lib/contracts";

import { defaultSelectedVaccines } from "@/components/verdict/presentation";

/** Optional identity typed by the pharmacist or read from the booklet. Memory only: never stored,
 * never in a URL, never given to the engine or the server. The sex only answers the two pregnancy
 * facts for a man (`src/components/flow/sex.ts`). */
export interface PatientIdentity {
  lastName: string;
  firstName: string;
  birthDate: string; // as typed (dd.mm.yyyy)
  sex: "" | "female" | "male"; // "" = not entered
}
export const EMPTY_IDENTITY: PatientIdentity = { lastName: "", firstName: "", birthDate: "", sex: "" };

/** Answers given to follow-up questions, by question id (memory only). */
export type RecordedAnswers = Record<string, string | number | null>;

const LANG_KEY = "vn.lang";
const CANTON_KEY = "vn.pharmacyCanton";

interface AppStateValue {
  lang: MandatoryLang;
  setLang: (l: MandatoryLang) => void;
  pharmacyCanton: CantonCode | null;
  setPharmacyCanton: (c: CantonCode | null) => void;
  pendingQuestion: string | null;
  setPendingQuestion: (q: string | null) => void;
  patientInput: PatientInput | null;
  setPatientInput: (p: PatientInput | null) => void;
  result: ConsultationResult | null;
  setResult: (r: ConsultationResult | null) => void;
  bookletReview: BookletReview | null;
  setBookletReview: (b: BookletReview | null) => void;
  followUpQuestions: FollowUpQuestion[];
  setFollowUpQuestions: (questions: FollowUpQuestion[]) => void;
  selectedVaccines: VaccineId[];
  setSelectedVaccines: (v: VaccineId[]) => void;
  identity: PatientIdentity;
  setIdentity: (identity: PatientIdentity) => void;
  answers: RecordedAnswers;
  setAnswers: (answers: RecordedAnswers) => void;
  resetAll: () => void;
}

const Ctx = createContext<AppStateValue | null>(null);

function isCanton(v: string | null): v is CantonCode {
  return v !== null && (CANTON_CODES as readonly string[]).includes(v);
}

export function AppStateProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<MandatoryLang>("de");
  const [pharmacyCanton, setCantonState] = useState<CantonCode | null>(null);
  const [pendingQuestion, setPendingQuestion] = useState<string | null>(null);
  const [patientInput, setPatientInput] = useState<PatientInput | null>(null);
  const [result, setResultState] = useState<ConsultationResult | null>(null);
  const [followUpQuestions, setFollowUpQuestions] = useState<FollowUpQuestion[]>([]);
  const [bookletReview, setBookletReview] = useState<BookletReview | null>(null);
  const [selectedVaccines, setSelectedVaccines] = useState<VaccineId[]>([]);
  const [identity, setIdentity] = useState<PatientIdentity>(EMPTY_IDENTITY);
  const [answers, setAnswers] = useState<RecordedAnswers>({});

  const setResult = useCallback((next: ConsultationResult | null) => {
    if (next && !result) setSelectedVaccines(defaultSelectedVaccines(next));
    setResultState(next);
  }, [result]);

  // Only the UI language and the pharmacy canton are persisted.
  useEffect(() => {
    try {
      const l = localStorage.getItem(LANG_KEY);
      if (l === "de" || l === "fr") setLangState(l);
      const c = localStorage.getItem(CANTON_KEY);
      if (isCanton(c)) setCantonState(c);
    } catch {
      /* storage unavailable */
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const setLang = useCallback((l: MandatoryLang) => {
    setLangState(l);
    try {
      localStorage.setItem(LANG_KEY, l);
    } catch {
      /* ignore */
    }
  }, []);

  const setPharmacyCanton = useCallback((c: CantonCode | null) => {
    setCantonState(c);
    try {
      if (c) localStorage.setItem(CANTON_KEY, c);
      else localStorage.removeItem(CANTON_KEY);
    } catch {
      /* ignore */
    }
  }, []);

  const resetAll = useCallback(() => {
    setPendingQuestion(null);
    setPatientInput(null);
    setResultState(null);
    setFollowUpQuestions([]);
    setBookletReview(null);
    setSelectedVaccines([]);
    setIdentity(EMPTY_IDENTITY);
    setAnswers({});
  }, []);

  const value = useMemo<AppStateValue>(
    () => ({
      lang, setLang, pharmacyCanton, setPharmacyCanton, pendingQuestion, setPendingQuestion,
      patientInput, setPatientInput, result, setResult, bookletReview, setBookletReview,
      selectedVaccines, setSelectedVaccines, followUpQuestions, setFollowUpQuestions,
      identity, setIdentity, answers, setAnswers, resetAll,
    }),
    [lang, setLang, pharmacyCanton, setPharmacyCanton, pendingQuestion, patientInput, result, setResult, bookletReview, selectedVaccines, followUpQuestions, identity, answers, resetAll],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAppState(): AppStateValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAppState must be used inside AppStateProvider");
  return v;
}
