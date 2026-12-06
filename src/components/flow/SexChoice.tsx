import type { PatientIdentity } from "@/components/app/AppState";
import { useT } from "@/i18n/ui";
import { fieldLabel, seg } from "./classes";

const CHOICES = [
  { value: "female", label: "v3.sexFemale" },
  { value: "male", label: "v3.sexMale" },
] as const;

interface Props {
  value: PatientIdentity["sex"];
  onChange: (next: PatientIdentity["sex"]) => void;
}

/** Two buttons, optional: pressing the active one again clears the entry. */
export function SexChoice({ value, onChange }: Props) {
  const t = useT();
  return (
    <div role="group" aria-label={t("v3.sex")} className="flex-none">
      <span className={fieldLabel}>{t("v3.sex")}</span>
      <div className="flex gap-[6px]">
        {CHOICES.map((choice) => {
          const on = value === choice.value;
          return (
            <button key={choice.value} type="button" aria-pressed={on} className={seg(on)} onClick={() => onChange(on ? "" : choice.value)}>
              {t(choice.label)}
            </button>
          );
        })}
      </div>
    </div>
  );
}
