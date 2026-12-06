import { useAppState, type RecordedAnswers } from "@/components/app/AppState";
import { formatDateCH } from "@/i18n/display";
import { ui, useT, type UiKey } from "@/i18n/ui";
import type { FollowUpQuestion } from "@/lib/contracts";
import { render } from "@/lib/engine";
import { card } from "./classes";

/**
 * Recap of the questions under the patient box: each question the engine asked, with the answer given
 * or "not answered". The questions and the choice labels come from the facade; nothing is decided here.
 */
export function QuestionsRecap({ questions, answers }: { questions: FollowUpQuestion[]; answers: RecordedAnswers }) {
  const t = useT();
  const { lang } = useAppState();
  if (questions.length === 0) return null;
  const answered = questions.filter((question) => question.id in answers).length;
  return (
    <div data-questions-recap className={`${card} px-4 pb-2 pt-[14px]`}>
      <div className="mb-2 flex items-baseline gap-2">
        <p className="text-[12.5px] text-faint">{t("v3.questionsShort")}</p>
        <span className="flex-1" />
        <span className="text-[12.5px] text-faint">{t("v3.answeredCount", { n: answered, total: questions.length })}</span>
      </div>
      {questions.map((question) => {
        const shortKey = question.field === "hasVaccinationRecord" ? "v3.record" : `situation.${question.field}`;
        const label = shortKey in ui ? t(shortKey as UiKey) : render(question.question, lang);
        const value = question.id in answers ? answers[question.id] : undefined;
        const choice = question.choices?.find((item) => item.value === value);
        const open = value === undefined || value === null;
        const text = open ? t("v3.notAnswered")
          : value === "yes" || value === "no" || value === "unknown" ? t(`answer.${value}`)
          : choice ? render(choice.label, lang)
          : question.answerType === "date" ? formatDateCH(String(value)) : String(value);
        return (
          <div key={question.id} data-recap={question.id} className="flex items-baseline justify-between gap-[10px] border-t border-hair py-[7px] text-[13.5px] leading-[1.35]">
            <span className="text-muted-foreground">{label}</span>
            <span className={`text-right ${open ? "text-faint" : "font-medium"}`}>{text}</span>
          </div>
        );
      })}
    </div>
  );
}
