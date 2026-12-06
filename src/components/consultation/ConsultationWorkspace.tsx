import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { X } from "lucide-react";
import { useAppState } from "@/components/app/AppState";
import { Button } from "@/components/ui/button";
import { useT } from "@/i18n/ui";
import type { ConsultationResult, FollowUpQuestion, Lang, ParsedQuestion, PatientInput, SituationFlag, TemplateRef, TriState } from "@/lib/contracts";
import { BasicFactsForm } from "./BasicFactsForm";
import { FollowUpRow } from "./FollowUpRow";
import { defaultSelectedVaccines } from "@/components/verdict/presentation";
import { hasRequiredFacts, type BasicFacts } from "./facts";

/** Presentation dependency only; production supplies the protected facade, tests may inject failures. */
export interface ConsultationOperations {
  newPatientInput: () => PatientInput;
  applyAnswer: (input: PatientInput, question: FollowUpQuestion, value: string | number | null) => PatientInput;
  parseQuestion: (text: string, lang: Lang) => Promise<ParsedQuestion>;
  getFollowUpQuestions: (input: PatientInput) => FollowUpQuestion[];
  evaluateConsultation: (input: PatientInput) => ConsultationResult;
  render: (ref: TemplateRef, lang: Lang) => string;
}

type RecordedAnswer = { question: FollowUpQuestion; value: string | number | null };

export function ConsultationWorkspace({ operations, knowledgeVersion }: { operations: ConsultationOperations; knowledgeVersion?: string }) {
  const t = useT();
  const navigate = useNavigate();
  const { lang, pharmacyCanton, setPharmacyCanton, patientInput, setPatientInput, setResult, setSelectedVaccines, followUpQuestions, setFollowUpQuestions, pendingQuestion, setPendingQuestion } = useAppState();
  const langRef = useRef(lang);
  langRef.current = lang;
  const [input, setInput] = useState<PatientInput>(() => {
    const initial = patientInput ?? operations.newPatientInput();
    return { ...initial, pharmacyCanton };
  });
  const [parsed, setParsed] = useState<ParsedQuestion | null>(null);
  const [parseState, setParseState] = useState<"idle" | "loading" | "failed" | "refused">("idle");
  const [retry, setRetry] = useState(0);
  const [retryText, setRetryText] = useState<string | null>(null);
  const [formVersion, setFormVersion] = useState(0);
  const [answers, setAnswers] = useState<Record<string, RecordedAnswer>>({});
  const [editing, setEditing] = useState<string | null>(null);
  const [evaluationFailed, setEvaluationFailed] = useState(false);
  const facts = input;
  const followUps = useMemo(() => operations.getFollowUpQuestions(input), [input, operations]);
  const currentIds = new Set(followUps.map((q) => q.id));
  const retained = [...followUpQuestions, ...Object.values(answers).map(({ question }) => question)];
  const questions = [...followUps, ...retained.filter((q, i) => !currentIds.has(q.id) && retained.findIndex((item) => item.id === q.id) === i)];

  useEffect(() => {
    setInput((current) => current.pharmacyCanton !== pharmacyCanton ? { ...current, pharmacyCanton } : current);
  }, [pharmacyCanton]);

  useEffect(() => { setPatientInput(input); }, [input, setPatientInput]);

  useEffect(() => {
    const question = pendingQuestion;
    if (!question) return;
    let active = true;
    setParseState("loading");
    setParsed(null);
    setRetryText(question);
    void operations.parseQuestion(question, langRef.current).then((answer) => {
      if (!active) return;
      setParsed(answer);
      if (answer.refusal) setParseState("refused");
      else if (answer.status !== "ok") setParseState("failed");
      else {
        setInput((current) => {
          const base = current;
          return { ...base, ageYears: answer.ageYears ?? base.ageYears, birthDate: answer.ageYears !== null ? null : base.birthDate, pharmacyCanton: answer.canton ?? base.pharmacyCanton, requestedVaccines: answer.vaccines, situations: { ...base.situations, ...answer.situations } };
        });
        if (answer.canton) setPharmacyCanton(answer.canton);
        setAnswers({});
        setEditing(null);
        setFormVersion((v) => v + 1);
        setParseState("idle");
      }
      setPendingQuestion(null);
    }).catch(() => { if (active) { setParseState("failed"); setPendingQuestion(null); } });
    return () => { active = false; };
    // UI language changes do not reparse; retry uses the same in-memory question.
  }, [pendingQuestion, operations, retry, setPendingQuestion, setPharmacyCanton]);

  function updateFacts(next: BasicFacts) {
    setInput((current) => ({ ...current, ...next }));
    setAnswers((current) => Object.fromEntries(Object.entries(current).filter(([, answer]) => !((answer.question.field === "ageYears" && next.ageYears !== input.ageYears) || (answer.question.field === "birthDate" && next.birthDate !== input.birthDate) || (answer.question.field === "pharmacyCanton" && next.pharmacyCanton !== input.pharmacyCanton)))));
    if (next.pharmacyCanton !== pharmacyCanton) setPharmacyCanton(next.pharmacyCanton);
    setEvaluationFailed(false);
  }
  function manual() {
    setPendingQuestion(null);
    setRetryText(null);
    setParsed(null);
    setParseState("idle");
    document.getElementById("basic-facts-title")?.focus();
  }
  function answerQuestion(question: FollowUpQuestion, value: string | number | null) {
    const next = operations.applyAnswer(input, question, value);
    setInput(next);
    if (next.pharmacyCanton !== pharmacyCanton) setPharmacyCanton(next.pharmacyCanton);
    if (question.field === "ageYears" || question.field === "birthDate") setFormVersion((v) => v + 1);
    setAnswers((current) => ({ ...current, [question.id]: { question, value } }));
    setEditing(null);
    setEvaluationFailed(false);
  }
  function showResult() {
    if (!hasRequiredFacts(input) || parseState !== "idle") return;
    try {
      const result = operations.evaluateConsultation(input);
      setPatientInput(input);
      setFollowUpQuestions(questions);
      setResult(result);
      setSelectedVaccines(defaultSelectedVaccines(result));
      void navigate({ to: "/result" });
    } catch { setEvaluationFailed(true); }
  }
  const chips: { key: string; label: string; remove: () => void }[] = [];
  if (parsed?.status === "ok" && !parsed.refusal && input) {
    if (parsed.ageYears !== null && input.ageYears !== null) chips.push({ key: "age", label: t("consult.ageShort", { age: input.ageYears }), remove: () => { updateFacts({ ...facts, ageYears: null }); setFormVersion((v) => v + 1); } });
    if (parsed.canton && input.pharmacyCanton) chips.push({ key: "canton", label: input.pharmacyCanton, remove: () => updateFacts({ ...facts, pharmacyCanton: null }) });
    for (const vaccine of input.requestedVaccines) chips.push({ key: vaccine, label: t(`vaccine.${vaccine}`), remove: () => updateFacts({ ...facts, requestedVaccines: facts.requestedVaccines.filter((v) => v !== vaccine) }) });
    for (const [field] of Object.entries(parsed.situations) as [SituationFlag, TriState][]) {
      const value = input.situations[field];
      if (value === undefined) continue;
      chips.push({ key: field, label: `${t(`situation.${field}`)} · ${t(`answer.${value}`)}`, remove: () => { setInput((current) => { if (!current) return current; const situations = { ...current.situations }; delete situations[field]; return { ...current, situations }; }); setAnswers((current) => Object.fromEntries(Object.entries(current).filter(([, answer]) => answer.question.field !== field))); } });
    }
    for (const type of parsed.types) chips.push({ key: type.name, label: t(`qtype.${type.name}`), remove: () => setParsed((current) => current ? { ...current, types: current.types.filter((q) => q.name !== type.name) } : current) });
  }
  const blocked = !hasRequiredFacts(facts) || parseState !== "idle";
  return <div className="mx-auto w-full max-w-[1200px] px-4 pt-6 lg:px-6">
    <h1 className="mb-4 text-[26px] font-semibold">{t("consult.title")}</h1>
    {knowledgeVersion?.endsWith("-mock") && <p className="mb-4 text-xs font-medium text-muted-foreground">{t("result.mock")} · <span className="font-mono">{knowledgeVersion}</span></p>}
    {parseState === "loading" && <div role="status" aria-busy="true" className="mb-4 border-y py-4">{t("consult.loading")}</div>}
    {parseState === "refused" && parsed?.refusal && operations && <div role="alert" className="mb-4 border-y py-4"><p>{operations.render(parsed.refusal.message, lang)}</p>{parsed.refusal.whereToCheck && <p className="mt-2 text-muted-foreground">{operations.render(parsed.refusal.whereToCheck, lang)}</p>}<Button type="button" variant="outline" className="mt-3" onClick={manual}>{t("consult.fillManually")}</Button></div>}
    {parseState === "failed" && <div role="alert" className="mb-4 border-y py-4"><p>{t("consult.parseFailed")}</p><div className="mt-3 flex flex-wrap gap-2"><Button type="button" variant="outline" onClick={() => { if (retryText) { setPendingQuestion(retryText); setRetry((v) => v + 1); } }}>{t("common.retry")}</Button><Button type="button" variant="outline" onClick={manual}>{t("consult.fillManually")}</Button></div></div>}
    {chips.length > 0 && <div role="status" className="mb-4 border-l-2 border-primary pl-3"><p className="mb-2 text-sm font-medium">{t("consult.understood")}</p><div className="flex flex-wrap gap-2">{chips.map((chip) => <Button key={chip.key} type="button" variant="outline" aria-label={t("common.remove", { label: chip.label })} title={t("common.remove", { label: chip.label })} className="h-auto min-h-11 max-w-full whitespace-normal py-2 text-left" onClick={chip.remove}>{chip.label}<X className="shrink-0" /></Button>)}</div></div>}
    <div inert={parseState !== "idle"}><BasicFactsForm key={formVersion} facts={facts} onChange={updateFacts} />
      {questions.length > 0 && operations && <section aria-labelledby="followups-title" className="mt-4"><h2 id="followups-title" className="text-base font-semibold">{t("consult.followUps")}</h2>{questions.map((q) => <FollowUpRow key={`${q.id}-${editing === q.id}`} question={q} value={answers[q.id]?.value ?? null} answered={answers[q.id] !== undefined} editing={editing === q.id} renderText={(ref) => operations.render(ref, lang)} onAnswer={(value) => answerQuestion(q, value)} onEdit={() => setEditing(q.id)} />)}</section>}
    </div>
    <div className="sticky bottom-0 mt-4 flex flex-wrap items-center justify-between gap-3 border-t bg-background py-3">
      <p role={evaluationFailed ? "alert" : undefined} className="min-w-0 flex-1 text-sm text-muted-foreground">{evaluationFailed ? t("consult.evaluateFailed") : !hasRequiredFacts(facts) ? t("consult.required") : ""}</p>
      <Button type="button" disabled={blocked} onClick={showResult} className="shrink-0">{t("consult.showResult")}</Button>
    </div>
  </div>;
}