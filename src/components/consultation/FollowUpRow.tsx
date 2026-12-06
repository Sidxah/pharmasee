import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useT } from "@/i18n/ui";
import { formatDateCH } from "@/i18n/display";
import type { CantonCode, FollowUpQuestion, TemplateRef } from "@/lib/contracts";
import { CantonSelect } from "./BasicFactsForm";
import { validAge, validBirthDate } from "./facts";

type Answer = string | number | null;

export function FollowUpRow({ question, value, answered, editing, renderText, onAnswer, onEdit }: {
  question: FollowUpQuestion;
  value: Answer;
  answered: boolean;
  editing: boolean;
  renderText: (ref: TemplateRef) => string;
  onAnswer: (value: Answer) => void;
  onEdit: () => void;
}) {
  const t = useT();
  const [text, setText] = useState(value === null ? "" : question.answerType === "date" ? formatDateCH(String(value)) : String(value));
  const [choice, setChoice] = useState(value === null ? "" : String(value));
  const title = renderText(question.question);
  const labelId = `followup-${question.id}`;
  const answerLabel = question.answerType === "yes_no_unknown" && (value === "yes" || value === "no" || value === "unknown") ? t(`answer.${value}`)
    : question.answerType === "choice" ? renderChoice() : question.answerType === "date" ? formatDateCH(String(value ?? "")) : String(value ?? "");
  function renderChoice() {
    const selected = question.choices?.find((item) => item.value === value);
    return selected ? renderText(selected.label) : String(value ?? "");
  }
  const numericValid = text.trim() !== "" && Number.isFinite(Number(text)) && (question.field !== "ageYears" || validAge(Number(text)));
  const date = question.answerType === "date" ? validBirthDate(text) : null;
  return <div className="min-w-0 border-b py-3">
    {answered && !editing ? <div className="flex items-center gap-3">
      <p className="min-w-0 flex-1 break-words text-base"><span className="font-medium">{title}</span> <span className={question.answerType === "number" || question.answerType === "date" ? "font-mono" : "text-muted-foreground"}>{answerLabel}</span></p>
      <Button type="button" variant="link" onClick={onEdit} aria-label={`${t("common.edit")} — ${title}`} className="shrink-0 px-2">{t("common.edit")}</Button>
    </div> : <>
      <p id={labelId} className="font-medium">{title}</p>
      <p className="mt-1 text-sm text-muted-foreground">{renderText(question.whyAsked)}</p>
      <div className="mt-3">
        {question.answerType === "yes_no_unknown" && <div role="group" aria-labelledby={labelId} className="flex flex-wrap gap-2">{(["yes", "no", "unknown"] as const).map((answer) => <Button key={answer} type="button" aria-pressed={answered && value === answer} variant={answered && value === answer ? "default" : "outline"} onClick={() => onAnswer(answer)}>{t(`answer.${answer}`)}</Button>)}</div>}
        {(question.answerType === "number" || question.answerType === "date") && <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (question.answerType === "number" && numericValid) onAnswer(Number(text)); if (question.answerType === "date" && date) onAnswer(date); }}>
          <Input aria-labelledby={labelId} autoComplete="off" type={question.answerType === "number" ? "number" : "text"} inputMode={question.answerType === "number" ? "decimal" : "numeric"} step="any" className="max-w-64 font-mono" value={text} onChange={(e) => setText(e.target.value)} />
          <Button type="submit" variant="outline" disabled={question.answerType === "number" ? !numericValid : !date}>{t("common.confirm")}</Button>
        </form>}
        {question.answerType === "choice" && <div role="group" aria-labelledby={labelId} className="flex flex-wrap gap-2">{question.choices?.map((item) => <Button key={item.value} type="button" aria-pressed={answered && value === item.value} className="h-auto min-h-11 whitespace-normal py-2 text-left" variant={answered && value === item.value ? "default" : "outline"} onClick={() => onAnswer(item.value)}>{renderText(item.label)}</Button>)}</div>}
        {question.answerType === "canton" && <div className="flex flex-wrap gap-2"><div className="w-full max-w-80"><CantonSelect id={`${labelId}-canton`} label={title} value={choice ? choice as CantonCode : null} onChange={setChoice} /></div><Button type="button" variant="outline" disabled={!choice} onClick={() => onAnswer(choice)}>{t("common.confirm")}</Button></div>}
      </div>
    </>}
  </div>;
}