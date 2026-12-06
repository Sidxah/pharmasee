import { useState } from "react";
import { useAppState } from "@/components/app/AppState";
import { FollowUpRow } from "@/components/consultation/FollowUpRow";
import { useT } from "@/i18n/ui";
import { applyAnswer, render } from "@/lib/engine";
import type { ConsultationResult, FollowUpQuestion } from "@/lib/contracts";
import { storedAnswer } from "./presentation";
import { reevaluateInput } from "./reevaluate";

export function ResultFollowUps({ result, onApply }: {
  result: ConsultationResult;
  onApply: (next: ConsultationResult) => void;
}) {
  const t = useT();
  const { lang, bookletReview, followUpQuestions, setFollowUpQuestions } = useAppState();
  const [failed, setFailed] = useState(false);
  function answer(question: FollowUpQuestion, value: string | number | null) {
    try {
      const nextInput = applyAnswer(result.input, question, value);
      const nextResult = reevaluateInput(nextInput, bookletReview);
      setFollowUpQuestions([...followUpQuestions, ...result.followUps].filter((q, i, all) => all.findIndex((item) => item.id === q.id) === i));
      onApply(nextResult);
      setFailed(false);
    } catch { setFailed(true); }
  }
  if (result.followUps.length === 0) return null;
  return <section aria-labelledby="result-open-questions" className="mb-4 border-y py-3">
    <h2 id="result-open-questions" className="text-base font-semibold">{t("result.openQuestions")}</h2>
    {result.followUps.map((question) => <FollowUpRow
      key={`${question.id}:${String(storedAnswer(result.input, question))}`}
      question={question}
      value={storedAnswer(result.input, question)}
      answered={storedAnswer(result.input, question) !== null}
      editing
      renderText={(ref) => render(ref, lang)}
      onAnswer={(value) => answer(question, value)}
      onEdit={() => {}}
    />)}
    {failed && <p role="alert" className="mt-3">{t("consult.evaluateFailed")}</p>}
  </section>;
}