import { useEffect, useMemo, useRef, useState } from "react";
import { EMPTY_IDENTITY, useAppState } from "@/components/app/AppState";
import { hasRequiredFacts, validBirthDate } from "@/components/consultation/facts";
import { pendingCount } from "@/components/booklet/review";
import type { ChatReply } from "./ChatLauncher";
import { defaultSelectedVaccines } from "@/components/verdict/presentation";
import { reevaluateInput } from "@/components/verdict/reevaluate";
import { useT } from "@/i18n/ui";
import {
  VACCINE_IDS,
  type BookletReview,
  type ConsultationResult,
  type FollowUpQuestion,
  type PatientInput,
  type VaccineId,
} from "@/lib/contracts";
import {
  ageFromBirthDate,
  applyAnswer,
  bookletReadBudgetMs,
  evaluateBooklet,
  evaluateConsultationWhenReady,
  getFollowUpQuestions,
  getKnowledgeBase,
  loadKnowledge,
  newPatientInput,
  parseQuestion,
  render,
  readBooklet,
  realVaccines,
} from "@/lib/engine";
import { AnswerView } from "./AnswerView";
import { BookletForm } from "./BookletForm";
import type { ContentsItem } from "./ContentsRail";
import { PatientForm } from "./PatientForm";
import { SideColumn } from "./SideColumn";
import { ScanZone } from "./ScanZone";
import { situationsForSex } from "./sex";


/** The vaccines of the patient sheet: those the pharmacist asked about, and those with a dose due or planned. */
function sheetSelection(result: ConsultationResult): VaccineId[] {
  if (result.refusal) return [];
  const due = defaultSelectedVaccines(result);
  return VACCINE_IDS.filter((vaccine) => result.input.requestedVaccines.includes(vaccine) || due.includes(vaccine));
}

/** Appends the questions not yet in the list and refreshes the ones already there (their "why asked"
 * text depends on the current input). The order of first appearance is kept, so rows never jump. */
function mergeQuestions(seen: FollowUpQuestion[], more: FollowUpQuestion[]): FollowUpQuestion[] {
  const latest = new Map(more.map((question) => [question.id, question]));
  const ids = new Set(seen.map((question) => question.id));
  return [
    ...seen.map((question) => latest.get(question.id) ?? question),
    ...more.filter((question, i) => !ids.has(question.id) && more.findIndex((item) => item.id === question.id) === i),
  ];
}

/** The questions to show: those the engine asks now and those already answered, in order of first appearance. */
function visibleQuestions(seen: FollowUpQuestion[], asked: FollowUpQuestion[], answers: Record<string, unknown>): FollowUpQuestion[] {
  const current = new Map(asked.map((question) => [question.id, question]));
  return mergeQuestions(seen, asked)
    .filter((question) => question.id in answers || current.has(question.id))
    .map((question) => current.get(question.id) ?? question);
}

/**
 * The page: the form first, then the answer. This is the only file of the flow that calls the facade
 * (`src/lib/engine.ts`); every component below it receives contract types as props.
 */
export function NewPatientPage() {
  const t = useT();
  const {
    lang, pharmacyCanton, setPharmacyCanton, patientInput, setPatientInput, result, setResult, bookletReview, setBookletReview,
    followUpQuestions, setFollowUpQuestions, setSelectedVaccines, identity, setIdentity, answers, setAnswers,
  } = useAppState();
  // False on the first render, on the server and in the browser alike (no hydration mismatch);
  // it turns true once the knowledge base is there.
  const [ready, setReady] = useState(false);
  const [editing, setEditing] = useState(false);
  const [failed, setFailed] = useState(false);
  const [scan, setScan] = useState<"idle" | "reading" | "failed">("idle");
  const request = useRef(0);

  useEffect(() => {
    let active = true;
    loadKnowledge().then(() => { if (active) setReady(true); }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; request.current += 1; };
  }, []);

  const review = bookletReview;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const blank = useMemo(() => newPatientInput(), [ready]);
  const draft = patientInput ?? blank;

  // What the engine receives. The name never enters it. A birth date that gives an age wins over a typed age:
  // the engine computes the age from it (the form shows that age, read from the facade).
  const typedBirthDate = validBirthDate(identity.birthDate);
  const birthDate = ageFromBirthDate(typedBirthDate, draft.referenceDate) === null ? null : typedBirthDate;
  const manualInput: PatientInput = {
    ...draft,
    situations: situationsForSex(draft.situations, identity.sex),
    pharmacyCanton,
    ageYears: birthDate === null ? draft.ageYears : null,
    birthDate,
    fromBookletId: null,
  };
  // The booklet's birth date sets the age; without one, the age the pharmacist gives to the engine's question.
  const bookletInput: PatientInput | null = review && {
    ...draft,
    situations: situationsForSex(draft.situations, identity.sex),
    ageYears: review.birthDate ? null : draft.ageYears,
    birthDate: review.birthDate,
    pharmacyCanton: pharmacyCanton ?? review.reading.cantonInferred,
    requestedVaccines: [],
    fromBookletId: review.reading.bookletId,
  };

  const manualKey = JSON.stringify(manualInput);
  const asked = useMemo(() => {
    if (!ready) return [];
    try {
      if (review && bookletInput) return evaluateBooklet(review, bookletInput).followUps;
      return hasRequiredFacts(manualInput) ? getFollowUpQuestions(manualInput) : [];
    } catch {
      return [];
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, review, manualKey]);
  const questions = visibleQuestions(followUpQuestions, asked, answers);
  useEffect(() => {
    const merged = mergeQuestions(followUpQuestions, asked);
    if (merged.length !== followUpQuestions.length || merged.some((question, i) => question !== followUpQuestions[i])) setFollowUpQuestions(merged);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asked]);

  const exampleVaccines = useMemo(() => {
    const real = realVaccines(getKnowledgeBase());
    return VACCINE_IDS.filter((vaccine) => !real.includes(vaccine));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  // Changing the pharmacy canton on the answer recomputes it through the facade (same provenance).
  useEffect(() => {
    if (!result || editing || !patientInput) return;
    const canton = pharmacyCanton ?? (review ? review.reading.cantonInferred : null);
    if (canton === null || canton === result.input.pharmacyCanton) return;
    try {
      const next = { ...patientInput, pharmacyCanton: canton };
      const recomputed = reevaluateInput(next, review);
      setPatientInput(next);
      setResult(recomputed);
      setSelectedVaccines(sheetSelection(recomputed));
      setFailed(false);
    } catch {
      setFailed(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pharmacyCanton]);

  function answer(question: FollowUpQuestion, value: string | number | null) {
    const next = applyAnswer(draft, question, value);
    // The pharmacy canton lives in the app state (header), which both inputs read: an answer must land there.
    if (question.field === "pharmacyCanton") setPharmacyCanton(next.pharmacyCanton);
    setPatientInput(next);
    setAnswers({ ...answers, [question.id]: value });
    setFailed(false);
  }

  function show(computed: ConsultationResult, used: PatientInput) {
    setPatientInput(used);
    setResult(computed);
    setSelectedVaccines(sheetSelection(computed));
    setFollowUpQuestions(mergeQuestions(mergeQuestions(followUpQuestions, asked), computed.followUps));
    setEditing(false);
    setFailed(false);
    window.scrollTo(0, 0);
  }

  async function submitForm() {
    try {
      show(await evaluateConsultationWhenReady(manualInput), manualInput);
    } catch {
      setFailed(true);
    }
  }

  function submitBooklet() {
    if (!review || !bookletInput || pendingCount(review) > 0) return;
    try {
      show(evaluateBooklet(review, bookletInput), bookletInput);
    } catch {
      setFailed(true);
    }
  }

  function startBooklet(next: BookletReview) {
    setBookletReview(structuredClone(next));
    setPatientInput(null);
    setAnswers({});
    setFollowUpQuestions([]);
    setIdentity({ ...EMPTY_IDENTITY, lastName: next.reading.header.nameRaw ?? "" });
    setResult(null);
    setEditing(false);
    setFailed(false);
    setScan("idle");
  }

  /** True when the booklet was read and its review is open. */
  async function readFiles(files: File[]): Promise<boolean> {
    const id = ++request.current;
    setScan("reading");
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const timeout = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("timeout")), bookletReadBudgetMs(files.length)); });
      const read = await Promise.race([readBooklet(files), timeout]);
      if (id !== request.current) return false;
      // A photo not read (model down, timeout, format the browser cannot open) is never shown as an empty booklet.
      if (read.reading.status === "error" || read.reading.status === "timeout") { setScan("failed"); return false; }
      startBooklet(read);
      return true;
    } catch {
      if (id === request.current) setScan("failed");
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  function scanAgain() {
    request.current += 1;
    setBookletReview(null);
    setPatientInput(null);
    setAnswers({});
    setFollowUpQuestions([]);
    setIdentity(EMPTY_IDENTITY);
    setResult(null);
    setScan("idle");
  }

  // "Example": the first example question goes through the question parser, which fills the form.
  async function fillExample() {
    try {
      const parsed = await parseQuestion(t("home.ex1"), lang);
      if (parsed.status !== "ok" || parsed.refusal) { setFailed(true); return; }
      if (parsed.canton) setPharmacyCanton(parsed.canton);
      setAnswers({});
      setFollowUpQuestions([]);
      setPatientInput({ ...blank, ageYears: parsed.ageYears, requestedVaccines: parsed.vaccines, situations: { ...parsed.situations }, indication: parsed.indication ?? blank.indication });
    } catch {
      setFailed(true);
    }
  }

  // The question box of the answer: the parser names facts (vaccines, age, canton, situations), the page adds
  // them to the input and the engine evaluates again. A refusal is the parser's template, rendered by the facade.
  async function ask(text: string): Promise<ChatReply> {
    const parsed = await parseQuestion(text, lang);
    if (parsed.status !== "ok") return { kind: "not_understood" };
    if (parsed.refusal) {
      const refs = [parsed.refusal.message, ...(parsed.refusal.whereToCheck ? [parsed.refusal.whereToCheck] : [])];
      return { kind: "refusal", lines: refs.map((ref) => render(ref, lang)) };
    }
    const named = parsed.vaccines.length > 0 || parsed.ageYears !== null || parsed.canton !== null || Object.keys(parsed.situations).length > 0;
    if (!named) return { kind: "not_understood" };
    const canton = parsed.canton ?? pharmacyCanton;
    const situations = situationsForSex({ ...draft.situations, ...parsed.situations }, identity.sex);
    try {
      if (review && bookletInput) {
        if (pendingCount(review) > 0) return { kind: "missing" };
        const used: PatientInput = { ...bookletInput, situations, pharmacyCanton: canton ?? review.reading.cantonInferred };
        const computed = evaluateBooklet(review, used);
        if (parsed.canton) setPharmacyCanton(parsed.canton);
        show(computed, used);
        return { kind: "updated" };
      }
      const used: PatientInput = {
        ...manualInput,
        situations,
        pharmacyCanton: canton,
        ageYears: birthDate === null ? parsed.ageYears ?? draft.ageYears : null,
        requestedVaccines: [...draft.requestedVaccines, ...parsed.vaccines.filter((id) => !draft.requestedVaccines.includes(id))],
      };
      if (!hasRequiredFacts(used)) return { kind: "missing" };
      const computed = await evaluateConsultationWhenReady(used);
      if (parsed.canton) setPharmacyCanton(parsed.canton);
      show(computed, used);
      return { kind: "updated" };
    } catch {
      return { kind: "not_understood" };
    }
  }

  if (result && !editing) {
    return (
      <AnswerView
        onAsk={ask}
        onFiles={readFiles}
        result={result}
        review={review}
        identity={identity}
        questions={visibleQuestions(followUpQuestions, result.followUps, answers)}
        answers={answers}
        exampleVaccines={exampleVaccines}
        canExplain={sheetSelection(result).length > 0}
        onEdit={() => setEditing(true)}
      />
    );
  }

  // The form is shown only once the pharmacist chose it ("Fill in the form"): from then on an input exists in memory.
  const formOpen = patientInput !== null;
  const untouched = draft.ageYears === null && draft.requestedVaccines.length === 0 && Object.keys(answers).length === 0
    && identity.lastName === "" && identity.firstName === "" && identity.birthDate === "" && identity.sex === "";
  const canSubmit = hasRequiredFacts(manualInput);
  const notice = failed ? t("consult.evaluateFailed")
    : pharmacyCanton === null ? t("home.noCanton")
    : !canSubmit ? t("v3.ageOrBirth") : null;

  if (review && bookletInput) {
    // The booklet was read: the patient box and the contents are already on the left while the pharmacist confirms.
    const pending = pendingCount(review);
    const contents: ContentsItem[] = [
      { id: "booklet-patient", label: t("v3.patient"), sub: t("v3.readFromBooklet"), token: null },
      {
        id: "booklet-entries",
        label: t("v3.entriesTitle"),
        sub: pending === 0 ? t("v3.entries", { n: review.entries.length }) : pending === 1 ? t("v3.toConfirm1") : t("v3.toConfirmN", { n: pending }),
        token: null,
      },
      ...(questions.length > 0 ? [{ id: "booklet-questions", label: t("v3.questions"), sub: null, token: null }] : []),
    ];
    return (
      <div data-form className="mx-auto flex w-full max-w-[1128px] flex-1 items-stretch gap-8 px-6 pb-8 pt-10">
        <SideColumn input={bookletInput} review={review} identity={identity} questions={questions} answers={answers} contents={contents} />
        <section className="flex min-w-0 flex-[0_1_808px] flex-col gap-[18px]">
          <h1 className="m-0">{t("v3.newPatient")}</h1>
          <BookletForm
            key={review.reading.bookletId}
            review={review}
            onReview={(next) => { setBookletReview(next); setFailed(false); }}
            identity={identity}
            onIdentity={setIdentity}
            questions={questions}
            answers={answers}
            onAnswer={answer}
            failed={failed}
            onScanAgain={scanAgain}
            onSubmit={submitBooklet}
          />
        </section>
      </div>
    );
  }

  if (formOpen) {
    // The form is open: the patient box fills in on the left as the pharmacist types, before anything is submitted.
    const contents: ContentsItem[] = [
      { id: "form-patient", label: t("v3.patient"), sub: t("v3.optional"), token: null },
      { id: "form-situation", label: t("v3.situation"), sub: null, token: null },
      ...(questions.length > 0 ? [{ id: "form-questions", label: t("v3.questions"), sub: null, token: null }] : []),
    ];
    return (
      <div data-form className="mx-auto flex w-full max-w-[1128px] flex-1 items-stretch gap-8 px-6 pb-8 pt-10">
        <SideColumn input={manualInput} review={null} identity={identity} questions={questions} answers={answers} contents={contents} />
        <section className="flex min-w-0 flex-[0_1_808px] flex-col gap-[18px]">
          <h1 className="m-0">{t("v3.newPatient")}</h1>
          <ScanZone state={scan} formOpen onOpenForm={() => undefined} onFiles={(files) => void readFiles(files)} />
          <div className="flex items-center gap-[14px] text-[13px] text-faint">
            <span className="h-px flex-1 bg-border" />{t("v3.orForm")}<span className="h-px flex-1 bg-border" />
          </div>
          <PatientForm
            identity={identity}
            onIdentity={setIdentity}
            input={draft}
            onInput={(next) => { setPatientInput(next); setFailed(false); }}
            questions={questions}
            answers={answers}
            onAnswer={answer}
            canSubmit={canSubmit}
            notice={notice}
            failed={failed}
            onSubmit={() => void submitForm()}
            example={untouched ? { label: t("home.ex1"), onFill: () => void fillExample() } : null}
          />
        </section>
      </div>
    );
  }

  return (
    <section data-form className="mx-auto flex w-full max-w-[808px] flex-1 flex-col gap-[18px] px-6 pb-8 pt-10">
      <h1 className="m-0">{t("v3.newPatient")}</h1>
      <ScanZone
        state={scan}
        formOpen={false}
        onOpenForm={() => { setPatientInput({ ...blank }); setFailed(false); }}
        onFiles={(files) => void readFiles(files)}
      />
    </section>
  );
}
