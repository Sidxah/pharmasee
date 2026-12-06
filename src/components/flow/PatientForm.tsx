import { useEffect, useState } from "react";
import type { PatientIdentity, RecordedAnswers } from "@/components/app/AppState";
import { validAge, validBirthDate } from "@/components/consultation/facts";
import { useT } from "@/i18n/ui";
import { VACCINE_IDS, type FollowUpQuestion, type PatientInput, type VaccineId } from "@/lib/contracts";
import { ageFromBirthDate } from "@/lib/engine";
import { card, field, fieldLabel, primaryBtn, seg } from "./classes";
import { Questions } from "./Questions";
import { SexChoice } from "./SexChoice";

interface Props {
  identity: PatientIdentity;
  onIdentity: (next: PatientIdentity) => void;
  input: PatientInput;
  onInput: (next: PatientInput) => void;
  questions: FollowUpQuestion[];
  answers: RecordedAnswers;
  onAnswer: (question: FollowUpQuestion, value: string | number | null) => void;
  canSubmit: boolean;
  notice: string | null;
  failed: boolean;
  onSubmit: () => void;
  example: { label: string; onFill: () => void } | null;
}

/** The form the pharmacist fills in. Identity is optional and stays on this screen. Syntax checks only. */
export function PatientForm({ identity, onIdentity, input, onInput, questions, answers, onAnswer, canSubmit, notice, failed, onSubmit, example }: Props) {
  const t = useT();
  const [ageText, setAgeText] = useState(input.ageYears === null ? "" : String(input.ageYears));
  // The age can also be set from outside (example, new patient): keep the text in step with it.
  useEffect(() => {
    setAgeText((current) => {
      const trimmed = current.trim();
      const typed = /^\d+$/.test(trimmed) && validAge(Number(trimmed)) ? Number(trimmed) : null;
      return typed === input.ageYears ? current : input.ageYears === null ? "" : String(input.ageYears);
    });
  }, [input.ageYears]);
  const ageInvalid = ageText.trim() !== "" && !(/^\d+$/.test(ageText.trim()) && validAge(Number(ageText.trim())));
  // A birth date that gives an age fills the age field: the value comes from the engine's date rule (facade).
  const ageFromBirth = ageFromBirthDate(validBirthDate(identity.birthDate), input.referenceDate);
  const birthInvalid = identity.birthDate.trim() !== "" && ageFromBirth === null;
  const toggle = (vaccine: VaccineId) => {
    const on = input.requestedVaccines.includes(vaccine);
    onInput({ ...input, requestedVaccines: on ? input.requestedVaccines.filter((id) => id !== vaccine) : VACCINE_IDS.filter((id) => id === vaccine || input.requestedVaccines.includes(id)) });
  };
  const identityField = (key: "lastName" | "firstName" | "birthDate", label: string, placeholder: string, invalid = false) => (
    <label className="min-w-0">
      <span className={fieldLabel}>{label}</span>
      <input
        className={field}
        autoComplete="off"
        aria-invalid={invalid}
        placeholder={placeholder}
        value={identity[key]}
        onChange={(event) => onIdentity({ ...identity, [key]: event.target.value })}
      />
    </label>
  );
  return (
    <form
      className={`${card} flex flex-col gap-6 px-6 pb-[18px] pt-[22px]`}
      onSubmit={(event) => { event.preventDefault(); if (canSubmit) onSubmit(); }}
    >
      <div id="form-patient" className="scroll-mt-6">
        <div className="mb-3 flex items-baseline gap-[10px]">
          <p className="text-[15px] font-semibold">{t("v3.patient")}</p>
          <span className="text-[13px] text-faint">{t("v3.optional")}</span>
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto] gap-3">
          {identityField("lastName", t("v3.lastName"), t("v3.optionalPh"))}
          {identityField("firstName", t("v3.firstName"), t("v3.optionalPh"))}
          {identityField("birthDate", t("v3.birthDate"), t("v3.birthDatePh"), birthInvalid)}
          <SexChoice value={identity.sex} onChange={(sex) => onIdentity({ ...identity, sex })} />
        </div>
      </div>
      <div id="form-situation" className="scroll-mt-6">
        <p className="mb-3 text-[15px] font-semibold">{t("v3.situation")}</p>
        <div className="grid grid-cols-[140px_minmax(0,1fr)] items-start gap-x-4 gap-y-3">
          <label>
            <span className={fieldLabel}>{t("v3.age")}</span>
            <input
              className={field}
              inputMode="numeric"
              autoComplete="off"
              aria-invalid={ageFromBirth === null && ageInvalid}
              aria-describedby={ageFromBirth !== null ? "age-from-birth" : undefined}
              readOnly={ageFromBirth !== null}
              placeholder={t("v3.agePh")}
              value={ageFromBirth !== null ? String(ageFromBirth) : ageText}
              onChange={(event) => {
                if (ageFromBirth !== null) return;
                const next = event.target.value;
                setAgeText(next);
                const trimmed = next.trim();
                const age = /^\d+$/.test(trimmed) && validAge(Number(trimmed)) ? Number(trimmed) : null;
                if (age !== input.ageYears) onInput({ ...input, ageYears: age });
              }}
            />
            {ageFromBirth !== null && <span id="age-from-birth" className="mt-1 block text-[12px] leading-[1.3] text-faint">{t("v3.ageFromBirth")}</span>}
          </label>
          <div role="group" aria-label={t("v3.vaccinesAsked")}>
            <span className={fieldLabel}>{t("v3.vaccinesAsked")} <span className="text-faint">· {t("v3.allVaccines")}</span></span>
            <div className="flex flex-wrap gap-[6px]">
              {VACCINE_IDS.map((vaccine) => {
                const on = input.requestedVaccines.includes(vaccine);
                return (
                  <button key={vaccine} type="button" aria-pressed={on} title={t(`vaccine.${vaccine}`)} className={seg(on)} onClick={() => toggle(vaccine)}>
                    {t(`v3.short.${vaccine}`)}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
      {questions.length > 0 && (
        <div id="form-questions" className="scroll-mt-6"><Questions questions={questions} answers={answers} onAnswer={onAnswer} /></div>
      )}
      <div className="flex items-center gap-3 border-t border-hair pt-4">
        {example && (
          <button type="button" className="v3-ctl min-w-0 flex-1 cursor-pointer truncate border-0 bg-transparent p-0 text-left text-[14px] text-muted-foreground" title={example.label} onClick={example.onFill}>
            {t("v3.exampleFill")} · {example.label}
          </button>
        )}
        {!example && <span role="status" className={`min-w-0 flex-1 text-[14px] ${failed ? "text-destructive" : "text-muted-foreground"}`}>{notice}</span>}
        <button type="submit" className={`${primaryBtn} flex-none`} disabled={!canSubmit}>{t("v3.showAnswer")}</button>
      </div>
    </form>
  );
}
