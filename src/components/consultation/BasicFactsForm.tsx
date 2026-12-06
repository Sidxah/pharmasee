import { useState } from "react";
import { Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CANTON_CODES, VACCINE_IDS, type CantonCode } from "@/lib/contracts";
import { formatDateCH } from "@/i18n/display";
import { useT } from "@/i18n/ui";
import { validAge, validBirthDate, type BasicFacts } from "./facts";

export function CantonSelect({ value, onChange, id, label }: { value: CantonCode | null; onChange: (value: CantonCode) => void; id: string; label: string }) {
  const t = useT();
  return <Select value={value ?? ""} onValueChange={(next) => { if (CANTON_CODES.some((c) => c === next)) onChange(next as CantonCode); }}>
    <SelectTrigger id={id} aria-label={label} className="w-full"><SelectValue placeholder={t("header.canton.none")} /></SelectTrigger>
    <SelectContent>{CANTON_CODES.map((c) => <SelectItem key={c} value={c} className="min-h-11"><span className="font-mono">{c}</span> – {t(`canton.${c}`)}</SelectItem>)}</SelectContent>
  </Select>;
}

export function BasicFactsForm({ facts, onChange }: { facts: BasicFacts; onChange: (facts: BasicFacts) => void }) {
  const t = useT();
  const [mode, setMode] = useState<"age" | "dob">(facts.birthDate ? "dob" : "age");
  const [ageText, setAgeText] = useState(String(facts.ageYears ?? ""));
  const [dobText, setDobText] = useState(formatDateCH(facts.birthDate));
  const ageInvalid = mode === "age" && ageText !== "" && !validAge(Number(ageText));
  const dateInvalid = mode === "dob" && dobText !== "" && !validBirthDate(dobText);
  function changeMode(next: "age" | "dob") {
    setMode(next);
    onChange({ ...facts, ageYears: next === "age" && ageText.trim() && validAge(Number(ageText)) ? Number(ageText) : null, birthDate: next === "dob" ? validBirthDate(dobText) : null });
  }
  function step(delta: number) {
    const age = Math.max(0, Math.min(120, (facts.ageYears ?? 0) + delta));
    setAgeText(String(age));
    onChange({ ...facts, ageYears: age, birthDate: null });
  }
  return <section aria-labelledby="basic-facts-title" className="border-y py-4">
    <h2 id="basic-facts-title" tabIndex={-1} className="mb-4 text-base font-semibold">{t("consult.basicFacts")}</h2>
    <div className="grid grid-cols-1 gap-4 min-[700px]:grid-cols-2">
      <div className="min-w-0">
        <div role="group" aria-label={t("consult.basicFacts")} className="mb-3 flex flex-wrap gap-2">
          <Button type="button" variant={mode === "age" ? "default" : "outline"} aria-pressed={mode === "age"} onClick={() => changeMode("age")}>{t("consult.age")}</Button>
          <Button type="button" variant={mode === "dob" ? "default" : "outline"} aria-pressed={mode === "dob"} onClick={() => changeMode("dob")}>{t("consult.useDob")}</Button>
        </div>
        {mode === "age" ? <>
          <label htmlFor="consult-age" className="mb-2 block text-sm font-medium">{t("consult.age")}</label>
          <div className="flex max-w-64 items-center gap-2">
            <Button type="button" size="icon" variant="outline" disabled={facts.ageYears === 0} aria-label={t("consult.decreaseAge")} title={t("consult.decreaseAge")} onClick={() => step(-1)}><Minus /></Button>
            <Input id="consult-age" type="number" min={0} max={120} step={1} value={ageText} aria-invalid={ageInvalid} aria-describedby={ageInvalid ? "age-error" : undefined} className="text-right" onChange={(e) => { const text = e.target.value; setAgeText(text); onChange({ ...facts, ageYears: text.trim() && validAge(Number(text)) ? Number(text) : null, birthDate: null }); }} />
            <Button type="button" size="icon" variant="outline" disabled={facts.ageYears === 120} aria-label={t("consult.increaseAge")} title={t("consult.increaseAge")} onClick={() => step(1)}><Plus /></Button>
          </div>
          {ageInvalid && <p id="age-error" role="alert" className="mt-2 text-sm text-muted-foreground">{t("consult.ageInvalid")}</p>}
        </> : <>
          <label htmlFor="consult-dob" className="mb-2 block text-sm font-medium">{t("consult.dob")}</label>
          <Input id="consult-dob" inputMode="numeric" autoComplete="off" value={dobText} aria-invalid={dateInvalid} aria-describedby={dateInvalid ? "date-error" : undefined} className="max-w-64 font-mono" onChange={(e) => { setDobText(e.target.value); onChange({ ...facts, birthDate: validBirthDate(e.target.value), ageYears: null }); }} />
          {dateInvalid && <p id="date-error" role="alert" className="mt-2 text-sm text-muted-foreground">{t("consult.dateInvalid")}</p>}
        </>}
      </div>
      <div className="min-w-0">
        <label htmlFor="consult-canton" className="mb-2 block text-sm font-medium">{t("header.canton")}</label>
        <CantonSelect id="consult-canton" label={t("header.canton")} value={facts.pharmacyCanton} onChange={(c) => onChange({ ...facts, pharmacyCanton: c })} />
      </div>
    </div>
    <fieldset className="mt-4">
      <legend className="mb-2 text-sm font-medium">{t("consult.requested")}</legend>
      <div className="grid grid-cols-1 gap-2 min-[700px]:grid-cols-2">
        {VACCINE_IDS.map((vaccine) => { const selected = facts.requestedVaccines.includes(vaccine); return <Button key={vaccine} type="button" aria-pressed={selected} variant={selected ? "default" : "outline"} className="h-auto min-h-11 justify-start whitespace-normal py-2 text-left" onClick={() => onChange({ ...facts, requestedVaccines: selected ? facts.requestedVaccines.filter((id) => id !== vaccine) : [...facts.requestedVaccines, vaccine] })}>{t(`vaccine.${vaccine}`)}</Button>; })}
      </div>
    </fieldset>
  </section>;
}