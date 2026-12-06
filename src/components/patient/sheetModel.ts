import { formatDateCH } from "@/i18n/display";
import { translate } from "@/i18n/ui";
import { VACCINE_IDS, type ConsultationResult, type Lang, type MandatoryLang, type PatientExplainer, type TemplateRef, type VaccineId } from "@/lib/contracts";

/**
 * The patient sheet as plain data, built only from what the facade returns (explainer texts,
 * the first reason of each verdict, the next-dose date). The screen and the PDF both render this
 * model, so they cannot differ. No sentence is written here.
 */
export interface SheetBlock { key: "protects" | "why" | "next" | "sideEffects"; label: string; text: string }
export interface SheetSection {
  vaccine: VaccineId;
  title: string;
  blocks: SheetBlock[];
  /** Personal: ISO date of the next dose, from the verdict. Null in the anonymous sheet. */
  nextDoseDate: string | null;
  /** Personal: the verdict's first reason, rendered. Null in the anonymous sheet. */
  forYou: string | null;
  draft: boolean;
  sources: string[];
}
export interface SheetModel {
  lang: MandatoryLang;
  appName: string;
  title: string;
  /** True when the sheet carries anything from a consultation. The QR sheet is never personal. */
  personal: boolean;
  evaluatedOn: string | null;
  sections: SheetSection[];
  labels: { forYou: string; draft: string; sources: string; nextDose: string };
  general: string;
}

type Render = (ref: TemplateRef, lang: Lang) => string;

/** `result` null = the anonymous sheet (QR code): explainer texts only. */
export function buildSheet(explainers: PatientExplainer[], result: ConsultationResult | null, lang: MandatoryLang, render: Render): SheetModel {
  const t = (key: Parameters<typeof translate>[1], vars?: Record<string, string | number>) => translate(lang, key, vars);
  return {
    lang,
    appName: t("app.name"),
    title: t("v3.sheetTitle"),
    personal: result !== null,
    evaluatedOn: result ? t("patient.evaluatedOn", { date: formatDateCH(result.referenceDate) }) : null,
    sections: explainers.map((explainer) => {
      const verdict = result?.verdicts.find((item) => item.vaccine === explainer.vaccine) ?? null;
      const blocks: SheetBlock[] = [
        { key: "protects", label: t("patient.protects"), text: explainer.protectsAgainst[lang] },
        { key: "why", label: t("patient.why"), text: explainer.whyRecommended[lang] },
      ];
      if (explainer.nextStep) blocks.push({ key: "next", label: t("patient.next"), text: explainer.nextStep[lang] });
      blocks.push({ key: "sideEffects", label: t("patient.sideEffects"), text: explainer.sideEffects?.[lang] ?? t("patient.sideEffectsAsk") });
      return {
        vaccine: explainer.vaccine,
        title: t(`vaccine.${explainer.vaccine}`),
        blocks,
        nextDoseDate: verdict?.nextDoseDate ?? null,
        forYou: verdict && verdict.reasons[0] ? render(verdict.reasons[0], lang) : null,
        draft: explainer.status === "draft",
        sources: explainer.citations
          .map((citation) => [citation.title, citation.version, citation.date ? formatDateCH(citation.date) : null].filter(Boolean).join(" · "))
          .filter((line, i, lines) => lines.indexOf(line) === i),
      };
    }),
    labels: { forYou: t("v3.forYou"), draft: t("patient.draft"), sources: t("patient.sources"), nextDose: t("patient.next") },
    general: t("patient.general"),
  };
}

/** Address of the anonymous sheet: vaccine ids and language only, nothing from the consultation. */
export function sheetUrl(origin: string, vaccines: VaccineId[], lang: MandatoryLang): string {
  const url = new URL(`/sheet/${vaccines.join("-")}`, origin);
  url.searchParams.set("lang", lang);
  return url.href;
}

/** Reads the ids of a sheet address; anything that is not a vaccine id is dropped. */
export function sheetVaccines(param: string): VaccineId[] {
  const parts = param.split("-");
  return VACCINE_IDS.filter((id) => parts.includes(id));
}
