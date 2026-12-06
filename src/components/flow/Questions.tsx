import { useState } from "react";
import { useAppState, type RecordedAnswers } from "@/components/app/AppState";
import { formatDateCH, parseDateCH } from "@/i18n/display";
import { useT } from "@/i18n/ui";
import { CANTON_CODES, type FollowUpQuestion } from "@/lib/contracts";
import { render } from "@/lib/engine";
import { field, seg } from "./classes";

interface RowProps {
  question: FollowUpQuestion;
  value: string | number | null | undefined; // undefined = not answered yet
  onAnswer: (question: FollowUpQuestion, value: string | number | null) => void;
}

/** One question of the engine: text and reason on the left, the answer on the right. Data entry only. */
function QuestionRow({ question, value, onAnswer }: RowProps) {
  const t = useT();
  const { lang } = useAppState();
  const [text, setText] = useState(() =>
    typeof value === "number" ? String(value) : question.answerType === "date" && typeof value === "string" ? formatDateCH(value) : "",
  );
  const label = render(question.question, lang);
  let control;
  if (question.answerType === "yes_no_unknown") {
    control = (["yes", "no", "unknown"] as const).map((choice) => (
      <button key={choice} type="button" aria-pressed={value === choice} className={seg(value === choice)} onClick={() => onAnswer(question, choice)}>
        {t(`answer.${choice}`)}
      </button>
    ));
  } else if (question.answerType === "choice") {
    control = (question.choices ?? []).map((choice) => (
      <button key={choice.value} type="button" aria-pressed={value === choice.value} className={seg(value === choice.value)} onClick={() => onAnswer(question, choice.value)}>
        {render(choice.label, lang)}
      </button>
    ));
  } else if (question.answerType === "canton") {
    control = (
      <select aria-label={label} className={`${field} w-[220px]`} value={typeof value === "string" ? value : ""} onChange={(event) => onAnswer(question, event.target.value || null)}>
        <option value="">{t("header.canton.none")}</option>
        {CANTON_CODES.map((code) => <option key={code} value={code}>{code} – {t(`canton.${code}`)}</option>)}
      </select>
    );
  } else {
    const isDate = question.answerType === "date";
    control = (
      <input
        aria-label={label}
        className={`${field} w-[150px]`}
        inputMode={isDate ? "text" : "numeric"}
        placeholder={isDate ? t("v3.birthDatePh") : ""}
        value={text}
        onChange={(event) => {
          const next = event.target.value;
          setText(next);
          if (next.trim() === "") onAnswer(question, null);
          else if (isDate) { const iso = parseDateCH(next); if (iso) onAnswer(question, iso); }
          else if (/^\d+$/.test(next.trim())) onAnswer(question, Number(next.trim()));
        }}
      />
    );
  }
  return (
    <div data-question={question.id} role="group" aria-label={label} className="flex items-center gap-4 border-t border-hair py-[14px]">
      <div className="min-w-0 flex-1">
        <p className="font-medium">{label}</p>
        <p className="mt-px text-[13px] text-muted-foreground">{render(question.whyAsked, lang)}</p>
      </div>
      <div className="flex flex-none gap-[6px]">{control}</div>
    </div>
  );
}

/** "Questions that change the answer": only the questions the engine returned. */
export function Questions({ questions, answers, onAnswer }: {
  questions: FollowUpQuestion[];
  answers: RecordedAnswers;
  onAnswer: (question: FollowUpQuestion, value: string | number | null) => void;
}) {
  const t = useT();
  if (questions.length === 0) return null;
  return (
    <div data-questions>
      <p className="mb-2 text-[15px] font-semibold">{t("v3.questions")}</p>
      {questions.map((question) => (
        <QuestionRow key={question.id} question={question} value={question.id in answers ? answers[question.id] : undefined} onAnswer={onAnswer} />
      ))}
    </div>
  );
}
