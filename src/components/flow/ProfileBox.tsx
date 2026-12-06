import type { PatientIdentity } from "@/components/app/AppState";
import { validBirthDate } from "@/components/consultation/facts";
import { formatDateCH } from "@/i18n/display";
import { useT } from "@/i18n/ui";
import type { BookletReview, PatientInput } from "@/lib/contracts";
import { ageFromBirthDate } from "@/lib/engine";
import { card, textBtn } from "./classes";

interface Props {
  /** The input as entered or read: of the result on the answer, of the booklet while it is being confirmed. */
  input: PatientInput;
  review: BookletReview | null;
  identity: PatientIdentity;
  /** No "Edit" button when the pharmacist is already on the form. */
  onEdit?: () => void;
}

/** "Patient" box on the left: what was entered or read, as entered, from the first field on. The age of a birth date is the engine's (facade). */
export function ProfileBox({ input, review, identity, onEdit }: Props) {
  const t = useT();
  const name = [identity.firstName.trim(), identity.lastName.trim()].filter(Boolean).join(" ");
  const birthDate = review ? review.birthDate : validBirthDate(identity.birthDate);
  const born = formatDateCH(birthDate);
  const years = ageFromBirthDate(birthDate, input.referenceDate) ?? input.ageYears;
  const age = years !== null ? t("v3.years", { n: years }) : "";
  const title = name || age || born; // empty until something is entered
  const rows: { key: string; label: string; value: string }[] = [];
  if (born && title !== born) rows.push({ key: "born", label: t("v3.born"), value: born });
  if (age && title !== age) rows.push({ key: "age", label: t("v3.age"), value: age });
  if (identity.sex !== "") rows.push({ key: "sex", label: t("v3.sex"), value: t(identity.sex === "male" ? "v3.sexMale" : "v3.sexFemale") });
  if (input.pharmacyCanton) rows.push({ key: "canton", label: t("v3.pharmacy"), value: `${t(`canton.${input.pharmacyCanton}`)} (${input.pharmacyCanton})` });
  if (!review) rows.push({ key: "vaccines", label: t("v3.vaccines"), value: input.requestedVaccines.length > 0 ? input.requestedVaccines.map((id) => t(`v3.short.${id}`)).join(", ") : t("v3.all") });
  if (review) rows.push({ key: "booklet", label: t("v3.booklet"), value: t("v3.entries", { n: review.entries.length }) });
  return (
    <div id="profile" data-profile className={`${card} px-4 pb-2 pt-[14px]`}>
      <div className="flex items-baseline gap-2">
        <p className="text-[12.5px] text-faint">{t("v3.patient")}</p>
        <span className="flex-1" />
        {onEdit && <button type="button" className={`${textBtn} text-[13px]`} onClick={onEdit}>{t("common.edit")}</button>}
      </div>
      {title ? <p className="mb-2 mt-1 text-[17px] font-semibold leading-[1.3]">{title}</p> : <div className="h-2" />}
      {rows.map((row) => (
        <div key={row.key} className="flex items-baseline justify-between gap-[10px] border-t border-hair py-[7px] text-[13.5px] leading-[1.35]">
          <span className="text-muted-foreground">{row.label}</span>
          <span className="text-right font-medium">{row.value}</span>
        </div>
      ))}
    </div>
  );
}
