/**
 * answers.ts: every sentence the pharmacist or the patient reads in an ANSWER.
 *
 * - The engine never returns text, only `TemplateRef { key, params }`. `render(ref, lang)` turns it
 *   into a sentence. No LLM writes or rewrites any of these sentences.
 * - One function per sentence. German and French are mandatory at compile time (`Sentence<P>`);
 *   English is written for every sentence; Italian is optional and falls back to German.
 * - Parameters are language-independent: ISO dates, numbers, vaccine ids, canton codes.
 *   Formatting (dd.mm.yyyy, plurals, vaccine names) happens here.
 * - Neutral: generic vaccine names only, never a brand. Swiss spelling: no "ß".
 * - French terms are NOT taken from an official French document (the data pack has none):
 *   to be validated by C and the mentors.
 * - Pure module: no network call and no environment access.
 * - Keys used by the mocks (B1-0) and by the engine (B3, src/engine/). A rule row names its sentence
 *   in `templateKey`; the engine fills the parameters documented next to each sentence.
 */
import type { Lang, MandatoryLang, TemplateParams, TemplateRef, VaccineId } from "@/lib/contracts";
import { cantonLabel } from "./cantons";
import { capitalizeFirst, formatDate, joinList, plural } from "./format";

/** One sentence: mandatory in DE and FR, optional in EN and IT. */
export type Sentence<P> = { [L in MandatoryLang]: (p: P) => string } & Partial<
  Record<"en" | "it", (p: P) => string>
>;

/** Declares a sentence and pins its parameter type. */
const s = <P extends TemplateParams = Record<string, never>>(sentence: Sentence<P>) => sentence;

// ───────────────────────────── Vaccine names (generic, never a brand) ─────────────────────────────

const vaccineNames: Record<VaccineId, Record<MandatoryLang, string>> = {
  influenza: { de: "Grippe", fr: "grippe" },
  covid19: { de: "Covid-19", fr: "COVID-19" },
  tbe: { de: "FSME", fr: "encéphalite à tiques (FSME)" },
  zoster: { de: "Gürtelrose (Herpes Zoster)", fr: "zona" },
  dtp_booster: { de: "Diphtherie-Tetanus", fr: "diphtérie-tétanos" },
  pneumococcal: { de: "Pneumokokken", fr: "pneumocoques" },
  meningococcal: { de: "Meningokokken", fr: "méningocoques" },
  rsv: { de: "RSV", fr: "VRS" },
};

function vaccineName(id: string, lang: MandatoryLang): string {
  return Object.prototype.hasOwnProperty.call(vaccineNames, id)
    ? vaccineNames[id as VaccineId][lang]
    : id;
}

/** "zoster,influenza" -> "Gürtelrose (Herpes Zoster) und Grippe". */
function vaccineList(ids: string, lang: MandatoryLang): string {
  const names = ids
    .split(",")
    .map((id) => id.trim())
    .filter((id) => id.length > 0)
    .map((id) => vaccineName(id, lang));
  return joinList(lang, names);
}

// ───────────────────────────── Situations (plain names, from the official German terms) ─────────────────────────────

const situationNames: Record<string, Record<MandatoryLang, string>> = {
  pregnant: { de: "Schwangerschaft", fr: "grossesse" },
  postpartum_lt_4_weeks: {
    de: "Entbindung in den letzten 4 Wochen",
    fr: "accouchement au cours des 4 dernières semaines",
  },
  immunodeficiency: { de: "Immunschwäche", fr: "immunodéficience" },
  immunosuppressive_therapy: {
    de: "immunsuppressive Behandlung",
    fr: "traitement immunosuppresseur",
  },
  hiv: { de: "HIV-Infektion", fr: "infection par le VIH" },
  cancer_active_treatment: { de: "Krebserkrankung in Behandlung", fr: "cancer en cours de traitement" },
  lymphoma_leukemia_myeloma: {
    de: "Lymphom, Leukämie oder Myelom",
    fr: "lymphome, leucémie ou myélome",
  },
  autoimmune_disease: { de: "Autoimmunerkrankung", fr: "maladie auto-immune" },
  asplenia: { de: "Asplenie oder Funktionsstörung der Milz", fr: "asplénie ou trouble de la fonction de la rate" },
  chronic_heart_disease: { de: "chronische Herzerkrankung", fr: "maladie cardiaque chronique" },
  chronic_lung_disease: { de: "chronische Lungenerkrankung", fr: "maladie pulmonaire chronique" },
  diabetes: { de: "Diabetes", fr: "diabète" },
  chronic_kidney_disease: { de: "chronische Niereninsuffizienz", fr: "insuffisance rénale chronique" },
  chronic_liver_disease: { de: "chronische Lebererkrankung", fr: "maladie hépatique chronique" },
  neuromuscular_disease: { de: "neurologische Erkrankung", fr: "maladie neurologique" },
  nursing_home_resident: { de: "Aufenthalt in einem Pflegeheim", fr: "séjour en établissement médico-social" },
  injury_wound: { de: "Verletzung", fr: "blessure" },
  lives_or_stays_in_tbe_risk_area: {
    de: "Wohnsitz oder Aufenthalt in einem FSME-Risikogebiet",
    fr: "domicile ou séjour dans une zone à risque d'encéphalite à tiques",
  },
  obesity_bmi_ge_35: { de: "BMI ≥ 35", fr: "IMC ≥ 35" },
  trisomy_21: { de: "Downsyndrom (Trisomie 21)", fr: "syndrome de Down (trisomie 21)" },
  transplant_sot: { de: "Organtransplantation", fr: "transplantation d'organe solide" },
  transplant_hsct: { de: "Stammzelltransplantation", fr: "transplantation de cellules hématopoïétiques" },
  asthma_severe: { de: "schweres oder unkontrolliertes Asthma", fr: "asthme sévère ou non contrôlé" },
  copd: { de: "chronisch obstruktive Lungenerkrankung (COPD)", fr: "maladie pulmonaire obstructive chronique (MPOC)" },
  complement_deficiency: { de: "Komplementdefizit", fr: "déficience en complément" },
};

function situationName(id: string, lang: MandatoryLang): string {
  return Object.prototype.hasOwnProperty.call(situationNames, id)
    ? (situationNames[id]?.[lang] ?? id)
    : id.replace(/_/g, " ");
}

/** "pregnant,diabetes" -> "Schwangerschaft und Diabetes". */
function situationList(ids: string, lang: MandatoryLang): string {
  const names = ids
    .split(",")
    .map((id) => id.trim())
    .filter((id) => id.length > 0)
    .map((id) => situationName(id, lang));
  return joinList(lang, names);
}

/** "25-64:20|65+:10" -> list of { from, to, years } (see describeRule in src/lib/engine.ts). */
function parseBands(bands: string): { from: string; to: string | null; years: number }[] {
  return bands
    .split("|")
    .filter((band) => band.length > 0)
    .map((band) => {
      const [range = "", years = "0"] = band.split(":");
      const open = range.endsWith("+");
      const [from = "", to = ""] = open ? [range.slice(0, -1)] : range.split("-");
      return { from, to: open ? null : to, years: Number(years) };
    });
}

const yearsDe = (n: number) => `${n} ${plural("de", n, "Jahr", "Jahre")}`;
const yearsFr = (n: number) => `${n} ${plural("fr", n, "an", "ans")}`;
const yearsDeDative = (n: number) => `${n} ${plural("de", n, "Jahr", "Jahren")}`;
const monthsDe = (n: number) => `${n} ${plural("de", n, "Monat", "Monate")}`;
const monthsDeDative = (n: number) => `${n} ${plural("de", n, "Monat", "Monaten")}`;
const monthsFr = (n: number) => `${n} mois`;

/** "1 Jahr und 6 Monate" / "1 an et 6 mois" from the parts of a Duration (zero parts left out). */
function durationText(lang: MandatoryLang, p: { years: number; months: number; weeks: number; days: number }): string {
  const parts =
    lang === "de"
      ? [
          p.years ? yearsDe(p.years) : null,
          p.months ? monthsDe(p.months) : null,
          p.weeks ? `${p.weeks} ${plural("de", p.weeks, "Woche", "Wochen")}` : null,
          p.days ? `${p.days} ${plural("de", p.days, "Tag", "Tage")}` : null,
        ]
      : [
          p.years ? yearsFr(p.years) : null,
          p.months ? monthsFr(p.months) : null,
          p.weeks ? `${p.weeks} ${plural("fr", p.weeks, "semaine", "semaines")}` : null,
          p.days ? `${p.days} ${plural("fr", p.days, "jour", "jours")}` : null,
        ];
  return joinList(lang, parts.filter((part): part is string => part !== null));
}

/** "PCV20,PCV21" -> "PCV20 oder PCV21" / "PCV20 ou PCV21" (the source lists equivalent options). */
function classOptions(lang: MandatoryLang, classes: string): string {
  const items = classes.split(",").map((item) => item.trim()).filter((item) => item.length > 0);
  return items.join(lang === "de" ? " oder " : " ou ");
}

/** Product classes are generic codes from the rule rows (e.g. "PCV"); "none" is the only translated one. */
function productText(lang: MandatoryLang, product: string): string {
  if (product === "none") return lang === "de" ? "keine Dosis" : "aucune dose";
  return product.replace(/_only$/, lang === "de" ? " (nur dieser Typ)" : " (ce type seulement)").replace(/_/g, " ");
}

// ───────────────────────────── English (every sentence has an English text) ─────────────────────────────

const vaccineNamesEn: Record<VaccineId, string> = {
  influenza: "influenza",
  covid19: "COVID-19",
  tbe: "tick-borne encephalitis (TBE)",
  zoster: "herpes zoster (shingles)",
  dtp_booster: "diphtheria-tetanus",
  pneumococcal: "pneumococcal",
  meningococcal: "meningococcal",
  rsv: "RSV",
};

function vaccineNameEn(id: string): string {
  return Object.prototype.hasOwnProperty.call(vaccineNamesEn, id) ? vaccineNamesEn[id as VaccineId] : id;
}

function vaccineListEn(ids: string): string {
  const names = ids
    .split(",")
    .map((id) => id.trim())
    .filter((id) => id.length > 0)
    .map((id) => vaccineNameEn(id));
  return joinList("en", names);
}

const situationNamesEn: Record<string, string> = {
  pregnant: "pregnancy",
  postpartum_lt_4_weeks: "delivery in the last 4 weeks",
  immunodeficiency: "immunodeficiency",
  immunosuppressive_therapy: "immunosuppressive treatment",
  hiv: "HIV infection",
  cancer_active_treatment: "cancer under treatment",
  lymphoma_leukemia_myeloma: "lymphoma, leukaemia or myeloma",
  autoimmune_disease: "autoimmune disease",
  asplenia: "asplenia or impaired spleen function",
  chronic_heart_disease: "chronic heart disease",
  chronic_lung_disease: "chronic lung disease",
  diabetes: "diabetes",
  chronic_kidney_disease: "chronic kidney disease",
  chronic_liver_disease: "chronic liver disease",
  neuromuscular_disease: "neurological disease",
  nursing_home_resident: "residence in a nursing home",
  injury_wound: "injury",
  lives_or_stays_in_tbe_risk_area: "residence or stay in a TBE risk area",
};

function situationNameEn(id: string): string {
  return Object.prototype.hasOwnProperty.call(situationNamesEn, id) ? (situationNamesEn[id] ?? id) : id.replace(/_/g, " ");
}

function situationListEn(ids: string): string {
  const names = ids
    .split(",")
    .map((id) => id.trim())
    .filter((id) => id.length > 0)
    .map((id) => situationNameEn(id));
  return joinList("en", names);
}

const yearsEn = (n: number) => `${n} ${plural("en", n, "year", "years")}`;
const monthsEn = (n: number) => `${n} ${plural("en", n, "month", "months")}`;

/** "1 year and 6 months" from the parts of a Duration (zero parts left out). */
function durationTextEn(p: { years: number; months: number; weeks: number; days: number }): string {
  const parts = [
    p.years ? yearsEn(p.years) : null,
    p.months ? monthsEn(p.months) : null,
    p.weeks ? `${p.weeks} ${plural("en", p.weeks, "week", "weeks")}` : null,
    p.days ? `${p.days} ${plural("en", p.days, "day", "days")}` : null,
  ];
  return joinList("en", parts.filter((part): part is string => part !== null));
}

/** "PCV20,PCV21" -> "PCV20 or PCV21" (the source lists equivalent options). */
function classOptionsEn(classes: string): string {
  return classes.split(",").map((item) => item.trim()).filter((item) => item.length > 0).join(" or ");
}

function productTextEn(product: string): string {
  if (product === "none") return "no dose";
  return product.replace(/_only$/, " (this type only)").replace(/_/g, " ");
}

/** 1 -> "1st", 12 -> "12th", 19 -> "19th", 22 -> "22nd". */
function ordinalEn(n: number): string {
  if (n % 100 >= 11 && n % 100 <= 13) return `${n}th`;
  const suffix = n % 10 === 1 ? "st" : n % 10 === 2 ? "nd" : n % 10 === 3 ? "rd" : "th";
  return `${n}${suffix}`;
}


// ───────────────────────────── Sentence registry ─────────────────────────────

export const sentences = {
  // ── Fallback (unknown key in production) ──
  "fallback.information_missing": s({
    de: () => "Information fehlt. Bitte in den Quellen prüfen.",
    fr: () => "Information manquante. À vérifier dans les sources.",
    en: () => "Information missing. Check the sources.",
  }),

  // ── One-line reasons on a card ──
  "reason.booster_due_since": s<{ date: string }>({
    de: (p) => `Auffrischimpfung fällig seit ${formatDate(p.date)}.`,
    fr: (p) => `Rappel dû depuis le ${formatDate(p.date)}.`,
    en: (p) => `Booster due since ${formatDate(p.date)}.`,
  }),
  "reason.due_since": s<{ date: string }>({
    de: (p) => `Impfung möglich seit ${formatDate(p.date)}.`,
    fr: (p) => `Vaccination possible depuis le ${formatDate(p.date)}.`,
    en: (p) => `Vaccination possible since ${formatDate(p.date)}.`,
  }),
  "reason.flu_yearly_no_dose_this_season": s<{ lastDose: string }>({
    de: (p) =>
      `Jährliche Impfung: letzte Dosis am ${formatDate(p.lastDose)}, keine Dosis für die laufende Saison eingetragen.`,
    fr: (p) =>
      `Vaccination annuelle : dernière dose le ${formatDate(p.lastDose)}, aucune dose inscrite pour la saison en cours.`,
    en: (p) => `Annual vaccination: last dose on ${formatDate(p.lastDose)}, no dose recorded for the current season.`,
  }),
  "reason.next_dose_from": s<{ dose: number; date: string }>({
    de: (p) => `Noch nicht fällig: ${p.dose}. Dosis ab ${formatDate(p.date)}.`,
    fr: (p) => `Pas encore dû : dose ${p.dose} à partir du ${formatDate(p.date)}.`,
    en: (p) => `Not due yet: dose ${p.dose} from ${formatDate(p.date)}.`,
  }),
  "reason.single_conjugate_dose_from_age": s<{ minAge: number }>({
    de: (p) =>
      `Ab ${yearsDeDative(p.minAge)}: einmalig 1 Dosis eines konjugierten Impfstoffs (PCV). Keine Dosis eingetragen.`,
    fr: (p) =>
      `Dès ${yearsFr(p.minAge)} : 1 dose unique d'un vaccin conjugué (PCV). Aucune dose inscrite.`,
    en: (p) => `From ${yearsEn(p.minAge)}: one single dose of a conjugate vaccine (PCV). No dose recorded.`,
  }),
  "reason.booklet_section_not_photographed": s({
    de: () => "Diese Seite des Impfausweises wurde nicht fotografiert: Status unbekannt.",
    fr: () => "Cette page du carnet n'a pas été photographiée : statut inconnu.",
    en: () => "This page of the vaccination booklet was not photographed: status unknown.",
  }),
  "reason.tbe_section_not_photographed": s({
    de: () => "Die FSME-Seite des Impfausweises wurde nicht fotografiert: Status unbekannt.",
    fr: () => "La page FSME du carnet n'a pas été photographiée : statut inconnu.",
    en: () => "The TBE page of the booklet was not photographed: status unknown.",
  }),
  "reason.rsv_65_74_high_risk_only": s({
    de: () =>
      "Zwischen 65 und 74 Jahren nur bei hohem Risiko für eine schwere RSV-Erkrankung empfohlen: Risikofaktoren erfragen.",
    fr: () =>
      "Entre 65 et 74 ans, recommandé seulement en cas de risque élevé de forme grave de VRS : demander les facteurs de risque.",
    en: () => "Between 65 and 74 years, recommended only for a high risk of severe RSV disease: ask about risk factors.",
  }),
  "reason.not_indicated_from_inputs": s({
    de: () => "Aus den erfassten Angaben ergibt sich keine Indikation.",
    fr: () => "Aucune indication ne ressort des informations saisies.",
    en: () => "The information entered gives no indication.",
  }),
  "reason.flu_optional_private": s({
    de: () =>
      "Keine Standardempfehlung für diese Person. Die Impfung kann auf Wunsch in Betracht gezogen werden.",
    fr: () =>
      "Pas de recommandation standard pour cette personne. La vaccination peut être envisagée sur demande.",
    en: () => "No standard recommendation for this person. The vaccination can be considered on request.",
  }),
  "reason.zoster_under_age_only_with_immunodeficiency": s<{ minAge: number; riskMinAge: number }>({
    de: (p) =>
      `Unter ${yearsDeDative(p.minAge)} nur bei Immunschwäche (ab ${yearsDeDative(p.riskMinAge)}).`,
    fr: (p) =>
      `Avant ${yearsFr(p.minAge)}, seulement en cas d'immunodéficience (dès ${yearsFr(p.riskMinAge)}).`,
    en: (p) => `Under ${yearsEn(p.minAge)} only with an immunodeficiency (from ${yearsEn(p.riskMinAge)}).`,
  }),
  "reason.zoster_immunodeficiency_from_age": s<{ riskMinAge: number }>({
    de: (p) => `Immunschwäche ab ${yearsDeDative(p.riskMinAge)}: 2 Dosen vorgesehen.`,
    fr: (p) => `Immunodéficience dès ${yearsFr(p.riskMinAge)} : 2 doses prévues.`,
    en: (p) => `Immunodeficiency from ${yearsEn(p.riskMinAge)}: 2 doses planned.`,
  }),
  "reason.ask_risk_factors": s({
    de: () => "Information fehlt: Risikofaktoren und Impfstatus erfragen.",
    fr: () => "Information manquante : demander les facteurs de risque et le statut vaccinal.",
    en: () => "Information missing: ask about risk factors and vaccination status.",
  }),
  "reason.no_rule_in_mock_knowledge": s({
    de: () =>
      "Information fehlt: Die Demo-Wissensbasis enthält für diese Angaben noch keine geprüfte Regel.",
    fr: () =>
      "Information manquante : la base de démonstration ne contient pas encore de règle vérifiée pour ces informations.",
    en: () => "Information missing: the demo knowledge base has no verified rule for this information yet.",
  }),
  "reason.booster_due_both_readings": s<{ a: string; b: string }>({
    de: (p) =>
      `Auffrischimpfung fällig bei beiden Lesarten des Datums (seit ${formatDate(p.a)} oder seit ${formatDate(p.b)}).`,
    fr: (p) =>
      `Rappel dû selon les deux lectures de la date (depuis le ${formatDate(p.a)} ou depuis le ${formatDate(p.b)}).`,
    en: (p) => `Booster due under both readings of the date (since ${formatDate(p.a)} or since ${formatDate(p.b)}).`,
  }),
  "reason.up_to_date_until": s<{ date: string }>({
    de: (p) => `Aktuell. Nächste Auffrischimpfung ab ${formatDate(p.date)}.`,
    fr: (p) => `À jour. Prochain rappel à partir du ${formatDate(p.date)}.`,
    en: (p) => `Up to date. Next booster from ${formatDate(p.date)}.`,
  }),

  // ── One-line reasons written by the engine (B3) ──
  "reason.flu_recommended_from_age": s<{ minAge: number | null }>({
    de: (p) =>
      p.minAge === null
        ? "Jährliche Impfung empfohlen."
        : `Jährliche Impfung ab ${yearsDeDative(p.minAge)} empfohlen.`,
    fr: (p) =>
      p.minAge === null
        ? "Vaccination annuelle recommandée."
        : `Vaccination annuelle recommandée dès ${yearsFr(p.minAge)}.`,
    en: (p) => p.minAge === null ? "Annual vaccination recommended." : `Annual vaccination recommended from ${yearsEn(p.minAge)}.`,
  }),
  "reason.zoster_recommended_from_age": s<{ minAge: number | null; maxAge: number | null }>({
    de: (p) =>
      p.minAge === null
        ? "Impfung gegen Herpes Zoster empfohlen (ergänzende Impfung)."
        : `Impfung gegen Herpes Zoster ab ${yearsDeDative(p.minAge)} empfohlen (ergänzende Impfung, immunkompetente Personen).`,
    fr: (p) =>
      p.minAge === null
        ? "Vaccination contre le zona recommandée (vaccination complémentaire)."
        : `Vaccination contre le zona recommandée dès ${yearsFr(p.minAge)} (vaccination complémentaire, personnes immunocompétentes).`,
    en: (p) => p.minAge === null ? "Herpes zoster vaccination recommended (complementary vaccination)." : `Herpes zoster vaccination recommended from ${yearsEn(p.minAge)} (complementary vaccination, immunocompetent people).`,
  }),
  "reason.covid_recommended_from_age": s<{ minAge: number | null; maxAge: number | null }>({
    de: (p) =>
      p.minAge === null
        ? "Impfung gegen Covid-19 im Herbst / Winter empfohlen (ergänzende Impfung)."
        : `Impfung gegen Covid-19 im Herbst / Winter ab ${yearsDeDative(p.minAge)} empfohlen (ergänzende Impfung).`,
    fr: (p) =>
      p.minAge === null
        ? "Vaccination contre le COVID-19 recommandée en automne / hiver (vaccination complémentaire)."
        : `Vaccination contre le COVID-19 recommandée en automne / hiver dès ${yearsFr(p.minAge)} (vaccination complémentaire).`,
    en: (p) => p.minAge === null ? "COVID-19 vaccination recommended in autumn / winter (complementary vaccination)." : `COVID-19 vaccination recommended in autumn / winter from ${yearsEn(p.minAge)} (complementary vaccination).`,
  }),
  "reason.covid_recommended_risk_group": s<{ situations: string }>({
    de: (p) => `Impfung gegen Covid-19 empfohlen wegen erhöhtem Komplikationsrisiko: ${situationList(p.situations, "de")}.`,
    fr: (p) => `Vaccination contre le COVID-19 recommandée en raison d'un risque accru de complications : ${situationList(p.situations, "fr")}.`,
    en: (p) => `COVID-19 vaccination recommended because of an increased risk of complications: ${situationListEn(p.situations)}.`,
  }),
  "reason.tbe_recommended_exposure": s<{ situations: string }>({
    de: () => "FSME-Impfung empfohlen: Wohnort oder zeitweiser Aufenthalt in einem FSME-Risikogebiet.",
    fr: () => "Vaccination contre l'encéphalite à tiques recommandée : domicile ou séjour temporaire dans une zone à risque.",
    en: () => "TBE vaccination recommended: home or temporary stay in a risk area.",
  }),
  "reason.rsv_recommended_from_age": s<{ minAge: number | null; maxAge: number | null }>({
    de: (p) =>
      p.minAge === null
        ? "RSV-Impfung empfohlen (ergänzende Impfung, eine Dosis)."
        : `RSV-Impfung ab ${yearsDeDative(p.minAge)} empfohlen (ergänzende Impfung, eine Dosis).`,
    fr: (p) =>
      p.minAge === null
        ? "Vaccination contre le VRS recommandée (vaccination complémentaire, une dose)."
        : `Vaccination contre le VRS recommandée dès ${yearsFr(p.minAge)} (vaccination complémentaire, une dose).`,
    en: (p) => p.minAge === null ? "RSV vaccination recommended (complementary vaccination, one dose)." : `RSV vaccination recommended from ${yearsEn(p.minAge)} (complementary vaccination, one dose).`,
  }),
  "reason.rsv_recommended_risk_group": s<{ situations: string }>({
    de: (p) => `RSV-Impfung empfohlen wegen erhöhtem Risiko für eine schwere Erkrankung: ${situationList(p.situations, "de")}.`,
    fr: (p) => `Vaccination contre le VRS recommandée en raison d'un risque accru de forme grave : ${situationList(p.situations, "fr")}.`,
    en: (p) => `RSV vaccination recommended because of an increased risk of severe disease: ${situationListEn(p.situations)}.`,
  }),
  "reason.rsv_pregnancy_window": s<{ fromWeek: number; toWeek: number | null }>({
    de: (p) =>
      p.toWeek === null
        ? `RSV-Impfung in der Schwangerschaft ab Schwangerschaftswoche ${p.fromWeek} empfohlen (einmalig).`
        : `RSV-Impfung in der Schwangerschaft zwischen Schwangerschaftswoche ${p.fromWeek} und ${p.toWeek} empfohlen (einmalig).`,
    fr: (p) =>
      p.toWeek === null
        ? `Vaccination contre le VRS recommandée pendant la grossesse dès la semaine ${p.fromWeek} (une seule fois).`
        : `Vaccination contre le VRS recommandée pendant la grossesse entre les semaines ${p.fromWeek} et ${p.toWeek} (une seule fois).`,
    en: (p) => p.toWeek === null ? `RSV vaccination in pregnancy recommended from gestational week ${p.fromWeek} (once).` : `RSV vaccination in pregnancy recommended between gestational weeks ${p.fromWeek} and ${p.toWeek} (once).`,
  }),
  // maxAge = last year of age included (19), so the catch-up ends at the birthday maxAge + 1 (D01 p19: 20th).
  "reason.meningococcal_catch_up_until": s<{ minAge: number | null; maxAge: number | null }>({
    de: (p) =>
      p.maxAge === null
        ? "Nachholimpfung gegen Meningokokken empfohlen."
        : `Nachholimpfung gegen Meningokokken empfohlen, bis zum ${p.maxAge + 1}. Geburtstag.`,
    fr: (p) =>
      p.maxAge === null
        ? "Vaccination de rattrapage contre les méningocoques recommandée."
        : `Vaccination de rattrapage contre les méningocoques recommandée, jusqu'au ${p.maxAge + 1}e anniversaire.`,
    en: (p) => p.maxAge === null ? "Catch-up meningococcal vaccination recommended." : `Catch-up meningococcal vaccination recommended, until the ${ordinalEn(p.maxAge + 1)} birthday.`,
  }),
  "reason.meningococcal_recommended_risk_group": s<{ situations: string }>({
    de: (p) => `Impfung gegen Meningokokken empfohlen wegen erhöhtem Risiko: ${situationList(p.situations, "de")}.`,
    fr: (p) => `Vaccination contre les méningocoques recommandée en raison d'un risque accru : ${situationList(p.situations, "fr")}.`,
    en: (p) => `Meningococcal vaccination recommended because of an increased risk: ${situationListEn(p.situations)}.`,
  }),
  "reason.zoster_recommended_risk_group": s<{ situations: string }>({
    de: (p) => `Impfung gegen Herpes Zoster empfohlen wegen erhöhtem Risiko: ${situationList(p.situations, "de")}.`,
    fr: (p) => `Vaccination contre le zona recommandée en raison d'un risque accru : ${situationList(p.situations, "fr")}.`,
    en: (p) => `Herpes zoster vaccination recommended because of an increased risk: ${situationListEn(p.situations)}.`,
  }),
  "rule.dose_series": s({
    de: () => "Impfschema laut Quelle (siehe Passage).",
    fr: () => "Schéma vaccinal selon la source (voir le passage).",
    en: () => "Vaccination schedule as stated in the source (see the passage).",
  }),
  "reason.flu_recommended_risk_group": s<{ situations: string }>({
    de: (p) =>
      `Jährliche Impfung empfohlen wegen erhöhtem Komplikationsrisiko: ${situationList(p.situations, "de")}.`,
    fr: (p) =>
      `Vaccination annuelle recommandée en raison d'un risque accru de complications : ${situationList(p.situations, "fr")}.`,
    en: (p) => `Annual vaccination recommended because of an increased risk of complications: ${situationListEn(p.situations)}.`,
  }),
  "reason.due_no_dose_this_season": s({
    de: () => "Fällig: keine Dosis für die laufende Saison eingetragen.",
    fr: () => "Dû : aucune dose inscrite pour la saison en cours.",
    en: () => "Due: no dose recorded for the current season.",
  }),
  "reason.dose_this_season": s<{ date: string; next: string }>({
    de: (p) =>
      `Aktuell: Dosis für die laufende Saison am ${formatDate(p.date)} eingetragen. Nächste Saison ab ${formatDate(p.next)}.`,
    fr: (p) =>
      `À jour : dose pour la saison en cours inscrite le ${formatDate(p.date)}. Prochaine saison dès le ${formatDate(p.next)}.`,
    en: (p) => `Up to date: dose for the current season recorded on ${formatDate(p.date)}. Next season from ${formatDate(p.next)}.`,
  }),
  "reason.seasonal_window_open_end": s<{ start: string }>({
    de: (p) =>
      `Bevorzugter Zeitraum ab ${formatDate(p.start)}; die Quelle nennt kein festes Enddatum.`,
    fr: (p) =>
      `Période privilégiée dès le ${formatDate(p.start)} ; la source ne donne pas de date de fin fixe.`,
    en: (p) => `Preferred period from ${formatDate(p.start)}; the source gives no fixed end date.`,
  }),
  "reason.season_dose_before_window": s<{ date: string; start: string }>({
    de: (p) =>
      `Information fehlt: Dosis am ${formatDate(p.date)}, vor Beginn des bevorzugten Zeitraums (${formatDate(p.start)}). Unklar, ob sie für die laufende Saison gilt.`,
    fr: (p) =>
      `Information manquante : dose du ${formatDate(p.date)}, avant le début de la période privilégiée (${formatDate(p.start)}). On ne sait pas si elle vaut pour la saison en cours.`,
    en: (p) => `Information missing: dose on ${formatDate(p.date)}, before the start of the preferred period (${formatDate(p.start)}). It is unclear whether it counts for the current season.`,
  }),
  "reason.age_missing": s({
    de: () => "Information fehlt: Alter der Person.",
    fr: () => "Information manquante : âge de la personne.",
    en: () => "Information missing: age of the person.",
  }),
  "reason.no_documented_dose": s({
    de: () => "Information fehlt: keine dokumentierte Dosis erfasst.",
    fr: () => "Information manquante : aucune dose documentée saisie.",
    en: () => "Information missing: no documented dose recorded.",
  }),
  "reason.birth_date_needed": s({
    de: () =>
      "Information fehlt: Für das Alter bei der letzten Dosis wird das Geburtsdatum benötigt.",
    fr: () =>
      "Information manquante : la date de naissance est nécessaire pour connaître l'âge lors de la dernière dose.",
    en: () => "Information missing: the date of birth is needed to know the age at the last dose.",
  }),
  "reason.no_interval_for_age_at_dose": s<{ age: number }>({
    de: (p) =>
      `Information fehlt: Für eine Dosis im Alter von ${yearsDeDative(p.age)} nennt die erfasste Regel kein Intervall.`,
    fr: (p) =>
      `Information manquante : la règle saisie ne donne pas d'intervalle pour une dose reçue à ${yearsFr(p.age)}.`,
    en: (p) => `Information missing: the recorded rule gives no interval for a dose at the age of ${yearsEn(p.age)}.`,
  }),
  "reason.confirm_date": s<{ a: string; b: string }>({
    de: (p) =>
      `Information fehlt: Datum der letzten Dosis bestätigen (${formatDate(p.a)} oder ${formatDate(p.b)}). Die Antwort hängt davon ab.`,
    fr: (p) =>
      `Information manquante : confirmer la date de la dernière dose (${formatDate(p.a)} ou ${formatDate(p.b)}). La réponse en dépend.`,
    en: (p) => `Information missing: confirm the date of the last dose (${formatDate(p.a)} or ${formatDate(p.b)}). The answer depends on it.`,
  }),
  "reason.up_to_date_both_readings": s<{ a: string; b: string }>({
    de: (p) =>
      `Aktuell bei beiden Lesarten des Datums (nächste Auffrischimpfung ab ${formatDate(p.a)} oder ab ${formatDate(p.b)}).`,
    fr: (p) =>
      `À jour selon les deux lectures de la date (prochain rappel à partir du ${formatDate(p.a)} ou du ${formatDate(p.b)}).`,
    en: (p) => `Up to date under both readings of the date (next booster from ${formatDate(p.a)} or from ${formatDate(p.b)}).`,
  }),
  "reason.indication_facts_missing": s({
    de: () => "Information fehlt: Angaben, die über die Indikation entscheiden (Wohnort, Exposition, Risikofaktor oder Schwangerschaft).",
    fr: () => "Information manquante : éléments qui décident de l'indication (domicile, exposition, facteur de risque ou grossesse).",
    en: () => "Information missing: facts that decide the indication (place of residence, exposure, risk factor or pregnancy).",
  }),
  "reason.pregnancy_not_entered": s({
    de: () => "Schwangerschaft nicht angegeben: falls schwanger, Schwangerschaftswoche eingeben und neu beurteilen.",
    fr: () => "Grossesse non indiquée : en cas de grossesse, saisir la semaine et réévaluer.",
    en: () => "Pregnancy not recorded: if pregnant, enter the gestational week and reassess.",
  }),
  "reason.prior_product_unknown": s({
    de: () => "Impfstofftyp einer früheren Dosis unbekannt: im Impfausweis prüfen.",
    fr: () => "Type de vaccin d'une dose antérieure inconnu : vérifier dans le carnet.",
    en: () => "Vaccine type of an earlier dose unknown: check the booklet.",
  }),
  "reason.no_further_product": s({
    de: () => "Laut Regel keine weitere Dosis nach den erhaltenen Impfstofftypen.",
    fr: () => "Selon la règle, pas d'autre dose après les types de vaccin reçus.",
    en: () => "According to the rule, no further dose after the vaccine types received.",
  }),
  "reason.next_product": s<{ classes: string }>({
    de: (p) => `Empfohlen: eine Dosis ${classOptions("de", p.classes)}.`,
    fr: (p) => `Recommandé : une dose ${classOptions("fr", p.classes)}.`,
    en: (p) => `Recommended: one dose ${classOptionsEn(p.classes)}.`,
  }),
  "reason.next_product_from": s<{ classes: string; date: string }>({
    de: (p) => `Noch nicht fällig: Dosis ${classOptions("de", p.classes)} ab ${formatDate(p.date)}.`,
    fr: (p) => `Pas encore dû : dose ${classOptions("fr", p.classes)} à partir du ${formatDate(p.date)}.`,
    en: (p) => `Not due yet: dose ${classOptionsEn(p.classes)} from ${formatDate(p.date)}.`,
  }),
  "reason.series_start": s<{ doses: number }>({
    de: (p) => `Keine Dosis dokumentiert: Grundimmunisierung mit ${p.doses} Dosen beginnen.`,
    fr: (p) => `Aucune dose documentée : commencer la primovaccination en ${p.doses} doses.`,
    en: (p) => `No dose documented: start the basic immunisation with ${p.doses} doses.`,
  }),
  "reason.series_complete": s<{ doses: number }>({
    de: (p) => `Grundimmunisierung mit ${p.doses} Dosen vollständig.`,
    fr: (p) => `Primovaccination en ${p.doses} doses complète.`,
    en: (p) => `Basic immunisation with ${p.doses} doses complete.`,
  }),
  "reason.series_window_passed": s<{ dose: number; end: string }>({
    de: (p) => `${p.dose}. Dosis fehlt, Zeitfenster am ${formatDate(p.end)} abgelaufen: nachholen. Das Vorgehen steht nicht im Impfplan.`,
    fr: (p) => `Dose ${p.dose} manquante, délai dépassé le ${formatDate(p.end)} : à rattraper. La marche à suivre ne figure pas dans le plan de vaccination.`,
    en: (p) => `Dose ${p.dose} missing, window closed on ${formatDate(p.end)}: catch up. The procedure is not in the vaccination plan.`,
  }),
  "reason.single_dose_recorded": s<{ date: string }>({
    de: (p) => `Einmalige Dosis am ${formatDate(p.date)} dokumentiert.`,
    fr: (p) => `Dose unique documentée le ${formatDate(p.date)}.`,
    en: (p) => `Single dose documented on ${formatDate(p.date)}.`,
  }),
  "reason.not_before": s<{ date: string }>({
    de: (p) => `Noch nicht fällig: frühestens ab ${formatDate(p.date)}.`,
    fr: (p) => `Pas encore dû : au plus tôt à partir du ${formatDate(p.date)}.`,
    en: (p) => `Not due yet: at the earliest from ${formatDate(p.date)}.`,
  }),
  "reason.no_rule_encoded": s({
    de: () => "Information fehlt: Für diese Impfung ist noch keine geprüfte Regel erfasst.",
    fr: () => "Information manquante : aucune règle vérifiée n'est encore saisie pour ce vaccin.",
    en: () => "Information missing: no verified rule is recorded for this vaccine yet.",
  }),
  "reason.childhood_entries_ignored": s<{ count: number }>({
    de: (p) =>
      `${p.count} ${plural("de", p.count, "Eintrag", "Einträge")} aus der Kindheit für die Empfehlung im Erwachsenenalter nicht mitgezählt.`,
    fr: (p) =>
      `${p.count} ${plural("fr", p.count, "inscription de l'enfance non comptée", "inscriptions de l'enfance non comptées")} pour la recommandation à l'âge adulte.`,
    en: (p) => `${p.count} childhood ${p.count === 1 ? "entry" : "entries"} not counted for the adult recommendation.`,
  }),
  "reason.entries_without_date_ignored": s<{ count: number }>({
    de: (p) =>
      `${p.count} ${plural("de", p.count, "Eintrag", "Einträge")} ohne lesbares Datum nicht mitgezählt.`,
    fr: (p) =>
      `${p.count} ${plural("fr", p.count, "inscription sans date lisible non comptée", "inscriptions sans date lisible non comptées")}.`,
    en: (p) => `${p.count} ${p.count === 1 ? "entry" : "entries"} without a readable date not counted.`,
  }),

  // ── OKP coverage ──
  "coverage.indication_matched": s({
    de: () => "OKP-Indikation erfüllt.",
    fr: () => "Indication prise en charge par l'assurance de base.",
    en: () => "Statutory health insurance indication met.",
  }),
  "coverage.covered_with_medical_order": s({
    de: () => "OKP-Übernahme nur auf ärztliche Anordnung.",
    fr: () => "Prise en charge par l'assurance de base seulement sur ordonnance médicale.",
    en: () => "Covered by statutory health insurance only on a medical prescription.",
  }),
  "coverage.no_indication_matched": s({
    de: () => "Keine OKP-Indikation trifft auf die erfassten Angaben zu.",
    fr: () => "Aucune indication de l'assurance de base ne correspond aux informations saisies.",
    en: () => "No statutory health insurance indication applies to the information entered.",
  }),
  "coverage.rsv_adults_not_covered": s({
    de: () => "Keine OKP-Übernahme der RSV-Impfung für Erwachsene (ausser in der Schwangerschaft).",
    fr: () =>
      "Pas de prise en charge du vaccin contre le VRS pour les adultes par l'assurance de base, sauf pendant la grossesse.",
    en: () => "No statutory health insurance coverage of the RSV vaccination for adults (except during pregnancy).",
  }),
  "coverage.unknown": s({
    de: () => "OKP-Übernahme nicht bestimmt: Information fehlt.",
    fr: () => "Prise en charge par l'assurance de base non déterminée : information manquante.",
    en: () => "Statutory health insurance coverage not determined: information missing.",
  }),
  "coverage.no_dose_due": s({
    de: () => "Keine Dosis fällig: OKP-Übernahme nicht geprüft.",
    fr: () => "Aucune dose due : prise en charge par l'assurance de base non examinée.",
    en: () => "No dose due: statutory health insurance coverage not checked.",
  }),
  "coverage.occupational_or_travel_not_covered": s({
    de: () => "Keine OKP-Übernahme bei beruflicher oder reisemedizinischer Indikation.",
    fr: () =>
      "Pas de prise en charge par l'assurance de base pour une indication professionnelle ou de voyage.",
    en: () => "No statutory health insurance coverage for an occupational or travel indication.",
  }),

  // ── "Show calculation" steps ──
  "calc.last_documented_dose": s<{ vaccine: string; date: string }>({
    de: (p) =>
      `Letzte dokumentierte Dosis (${vaccineName(p.vaccine, "de")}): ${formatDate(p.date)}.`,
    fr: (p) =>
      `Dernière dose documentée (${vaccineName(p.vaccine, "fr")}) : ${formatDate(p.date)}.`,
    en: (p) => `Last documented dose (${vaccineNameEn(p.vaccine)}): ${formatDate(p.date)}.`,
  }),
  "calc.no_documented_dose": s({
    de: () => "Keine dokumentierte Dosis erfasst.",
    fr: () => "Aucune dose documentée saisie.",
    en: () => "No documented dose recorded.",
  }),
  "calc.age_at_dose_range": s<{ min: number; max: number }>({
    de: (p) =>
      `Alter bei dieser Dosis: ${p.min} oder ${yearsDe(p.max)} (Geburtsdatum nicht erfasst).`,
    fr: (p) =>
      `Âge lors de cette dose : ${p.min} ou ${yearsFr(p.max)} (date de naissance non saisie).`,
    en: (p) => `Age at this dose: ${p.min} or ${yearsEn(p.max)} (date of birth not recorded).`,
  }),
  "calc.interval_from_age_at_dose": s<{ fromAge: number; years: number }>({
    de: (p) => `Dosis im Alter ab ${yearsDeDative(p.fromAge)}: Intervall ${yearsDe(p.years)}.`,
    fr: (p) => `Dose reçue dès ${yearsFr(p.fromAge)} : intervalle de ${yearsFr(p.years)}.`,
    en: (p) => `Dose given from the age of ${yearsEn(p.fromAge)}: interval of ${yearsEn(p.years)}.`,
  }),
  "calc.interval_modifier": s<{ situation: string; years: number }>({
    de: (p) =>
      `${capitalizeFirst(situationName(p.situation, "de"))}: Intervall ${yearsDe(p.years)}.`,
    fr: (p) =>
      `${capitalizeFirst(situationName(p.situation, "fr"))} : intervalle de ${yearsFr(p.years)}.`,
    en: (p) => `${capitalizeFirst(situationNameEn(p.situation))}: interval of ${yearsEn(p.years)}.`,
  }),
  "calc.both_readings_not_reached": s<{ today: string }>({
    de: (p) =>
      `Beide Daten liegen nach dem ${formatDate(p.today)} (heute): noch nicht fällig, unabhängig von der Lesart.`,
    fr: (p) =>
      `Les deux dates sont postérieures au ${formatDate(p.today)} (aujourd'hui) : pas encore dû, quelle que soit la lecture.`,
    en: (p) => `Both dates are after ${formatDate(p.today)} (today): not due yet, whichever reading is correct.`,
  }),
  "calc.readings_disagree": s<{ today: string }>({
    de: (p) =>
      `Am ${formatDate(p.today)} (heute) führen die Lesarten zu unterschiedlichen Antworten: Datum bestätigen.`,
    fr: (p) =>
      `Au ${formatDate(p.today)} (aujourd'hui), les lectures donnent des réponses différentes : confirmer la date.`,
    en: (p) => `On ${formatDate(p.today)} (today) the readings give different answers: confirm the date.`,
  }),
  "calc.age_on_reference_date": s<{ age: number; today: string }>({
    de: (p) => `Alter am ${formatDate(p.today)}: ${yearsDe(p.age)}.`,
    fr: (p) => `Âge au ${formatDate(p.today)} : ${yearsFr(p.age)}.`,
    en: (p) => `Age on ${formatDate(p.today)}: ${yearsEn(p.age)}.`,
  }),
  "calc.season_start": s<{ start: string }>({
    de: (p) => `Laufende Saison: bevorzugter Zeitraum ab ${formatDate(p.start)}.`,
    fr: (p) => `Saison en cours : période privilégiée dès le ${formatDate(p.start)}.`,
    en: (p) => `Current season: preferred period from ${formatDate(p.start)}.`,
  }),
  "calc.dose_in_season": s<{ date: string; start: string }>({
    de: (p) =>
      `${formatDate(p.date)} liegt nicht vor dem ${formatDate(p.start)}: Dosis für die laufende Saison vorhanden.`,
    fr: (p) =>
      `Le ${formatDate(p.date)} n'est pas antérieur au ${formatDate(p.start)} : dose présente pour la saison en cours.`,
    en: (p) => `${formatDate(p.date)} is not before ${formatDate(p.start)}: dose for the current season present.`,
  }),
  "calc.dose_before_window": s<{ date: string; start: string }>({
    de: (p) =>
      `${formatDate(p.date)} liegt kurz vor dem ${formatDate(p.start)} (gleiches Jahr): Saison der Dosis unklar.`,
    fr: (p) =>
      `Le ${formatDate(p.date)} précède le ${formatDate(p.start)} (même année) : saison de la dose incertaine.`,
    en: (p) => `${formatDate(p.date)} is shortly before ${formatDate(p.start)} (same year): season of the dose unclear.`,
  }),
  "calc.no_dose_recorded_this_season": s({
    de: () => "Keine Dosis eingetragen: Impfung für die laufende Saison fällig.",
    fr: () => "Aucune dose inscrite : vaccination due pour la saison en cours.",
    en: () => "No dose recorded: vaccination due for the current season.",
  }),
  "calc.last_dose": s<{ date: string }>({
    de: (p) => `Letzte eingetragene Dosis: ${formatDate(p.date)}.`,
    fr: (p) => `Dernière dose inscrite : ${formatDate(p.date)}.`,
    en: (p) => `Last recorded dose: ${formatDate(p.date)}.`,
  }),
  "calc.dose_number_on": s<{ dose: number; date: string }>({
    de: (p) => `${p.dose}. Dosis am ${formatDate(p.date)}.`,
    fr: (p) => `Dose ${p.dose} le ${formatDate(p.date)}.`,
    en: (p) => `Dose ${p.dose} on ${formatDate(p.date)}.`,
  }),
  "calc.age_at_dose": s<{ age: number }>({
    de: (p) => `Alter bei dieser Dosis: ${yearsDe(p.age)}.`,
    fr: (p) => `Âge lors de cette dose : ${yearsFr(p.age)}.`,
    en: (p) => `Age at this dose: ${yearsEn(p.age)}.`,
  }),
  "calc.interval_by_age_at_dose": s<{ fromAge: number; toAge: number; years: number }>({
    de: (p) => `Dosis im Alter von ${p.fromAge}–${p.toAge} Jahren: Intervall ${yearsDe(p.years)}.`,
    fr: (p) =>
      `Dose reçue entre ${p.fromAge} et ${p.toAge} ans : intervalle de ${yearsFr(p.years)}.`,
    en: (p) => `Dose given at the age of ${p.fromAge}–${p.toAge} years: interval of ${yearsEn(p.years)}.`,
  }),
  "calc.interval_rule_years": s<{ years: number }>({
    de: (p) => `Regel: Auffrischimpfung alle ${yearsDe(p.years)}.`,
    fr: (p) => `Règle : rappel tous les ${yearsFr(p.years)}.`,
    en: (p) => `Rule: booster every ${yearsEn(p.years)}.`,
  }),
  "calc.interval_rule_months": s<{ months: number }>({
    de: (p) => `Regel: Mindestabstand ${monthsDe(p.months)} seit der letzten Dosis.`,
    fr: (p) => `Règle : intervalle minimal de ${monthsFr(p.months)} depuis la dernière dose.`,
    en: (p) => `Rule: minimum interval of ${monthsEn(p.months)} since the last dose.`,
  }),
  "calc.series_spacing_months": s<{ doses: number; months: number }>({
    de: (p) => `Regel: ${p.doses} Dosen im Abstand von ${monthsDeDative(p.months)}.`,
    fr: (p) => `Règle : ${p.doses} doses à ${monthsFr(p.months)} d'intervalle.`,
    en: (p) => `Rule: ${p.doses} doses at intervals of ${monthsEn(p.months)}.`,
  }),
  "calc.repeat_yearly": s({
    de: () => "Regel: Impfung jährlich wiederholen.",
    fr: () => "Règle : répéter la vaccination chaque année.",
    en: () => "Rule: repeat the vaccination every year.",
  }),
  "calc.add_years": s<{ from: string; years: number; result: string }>({
    de: (p) => `${formatDate(p.from)} + ${yearsDe(p.years)} = ${formatDate(p.result)}.`,
    fr: (p) => `${formatDate(p.from)} + ${yearsFr(p.years)} = ${formatDate(p.result)}.`,
    en: (p) => `${formatDate(p.from)} + ${yearsEn(p.years)} = ${formatDate(p.result)}.`,
  }),
  "calc.add_months": s<{ from: string; months: number; result: string }>({
    de: (p) => `${formatDate(p.from)} + ${monthsDe(p.months)} = ${formatDate(p.result)}.`,
    fr: (p) => `${formatDate(p.from)} + ${monthsFr(p.months)} = ${formatDate(p.result)}.`,
    en: (p) => `${formatDate(p.from)} + ${monthsEn(p.months)} = ${formatDate(p.result)}.`,
  }),
  "calc.no_dose_this_season": s<{ lastDose: string }>({
    de: (p) =>
      `Seit dem ${formatDate(p.lastDose)} ist keine Dosis eingetragen: Impfung für die laufende Saison fällig.`,
    fr: (p) =>
      `Aucune dose inscrite depuis le ${formatDate(p.lastDose)} : vaccination due pour la saison en cours.`,
    en: (p) => `No dose recorded since ${formatDate(p.lastDose)}: vaccination due for the current season.`,
  }),
  "calc.date_reached": s<{ date: string; today: string }>({
    de: (p) => `${formatDate(p.date)} liegt vor dem ${formatDate(p.today)} (heute): fällig.`,
    fr: (p) =>
      `Le ${formatDate(p.date)} est antérieur au ${formatDate(p.today)} (aujourd'hui) : dû.`,
    en: (p) => `${formatDate(p.date)} is before ${formatDate(p.today)} (today): due.`,
  }),
  "calc.date_not_reached": s<{ date: string; today: string }>({
    de: (p) =>
      `${formatDate(p.date)} liegt nach dem ${formatDate(p.today)} (heute): noch nicht fällig.`,
    fr: (p) =>
      `Le ${formatDate(p.date)} est postérieur au ${formatDate(p.today)} (aujourd'hui) : pas encore dû.`,
    en: (p) => `${formatDate(p.date)} is after ${formatDate(p.today)} (today): not due yet.`,
  }),
  "calc.tri": s<{ value: number }>({
    de: (p) => (p.value === 1 ? "ja" : p.value === 0 ? "nein" : "unbekannt"),
    fr: (p) => (p.value === 1 ? "oui" : p.value === 0 ? "non" : "inconnu"),
    en: (p) => (p.value === 1 ? "yes" : p.value === 0 ? "no" : "unknown"),
  }),
  "calc.add_duration": s<{ from: string; years: number; months: number; weeks: number; days: number; result: string }>({
    de: (p) => `${formatDate(p.from)} + ${durationText("de", p)} = ${formatDate(p.result)}.`,
    fr: (p) => `${formatDate(p.from)} + ${durationText("fr", p)} = ${formatDate(p.result)}.`,
    en: (p) => `${formatDate(p.from)} + ${durationTextEn(p)} = ${formatDate(p.result)}.`,
  }),
  "calc.series_doses_given": s<{ given: number; doses: number }>({
    de: (p) => `${p.given} von ${p.doses} Dosen dokumentiert.`,
    fr: (p) => `${p.given} dose(s) documentée(s) sur ${p.doses}.`,
    en: (p) => `${p.given} of ${p.doses} doses documented.`,
  }),
  "calc.series_next_dose": s<{ dose: number; from: string; months: number; result: string }>({
    de: (p) => `${p.dose}. Dosis: 1. Dosis am ${formatDate(p.from)} + ${monthsDe(p.months)} = ${formatDate(p.result)}.`,
    fr: (p) => `Dose ${p.dose} : 1re dose le ${formatDate(p.from)} + ${monthsFr(p.months)} = ${formatDate(p.result)}.`,
    en: (p) => `Dose ${p.dose}: 1st dose on ${formatDate(p.from)} + ${monthsEn(p.months)} = ${formatDate(p.result)}.`,
  }),
  "calc.series_next_window": s<{ dose: number; from: string; fromMonths: number; toMonths: number; start: string; end: string }>({
    de: (p) =>
      `${p.dose}. Dosis: ${p.fromMonths} bis ${monthsDe(p.toMonths)} nach der 1. Dosis (${formatDate(p.from)}) = ${formatDate(p.start)} bis ${formatDate(p.end)}.`,
    fr: (p) =>
      `Dose ${p.dose} : ${p.fromMonths} à ${monthsFr(p.toMonths)} après la 1re dose (${formatDate(p.from)}) = du ${formatDate(p.start)} au ${formatDate(p.end)}.`,
    en: (p) => `Dose ${p.dose}: ${p.fromMonths} to ${monthsEn(p.toMonths)} after the 1st dose (${formatDate(p.from)}) = ${formatDate(p.start)} to ${formatDate(p.end)}.`,
  }),
  "calc.residence_in_area": s<{ canton: string }>({
    de: (p) => `Wohnkanton ${p.canton}: laut Regel im Gebiet der Empfehlung.`,
    fr: (p) => `Canton de domicile ${p.canton} : dans la zone de la recommandation selon la règle.`,
    en: (p) => `Canton of residence ${p.canton}: within the area of the recommendation, according to the rule.`,
  }),
  "calc.exposure_answered": s<{ situation: string }>({
    de: (p) => `Angegeben: ${situationName(p.situation, "de")}.`,
    fr: (p) => `Indiqué : ${situationName(p.situation, "fr")}.`,
    en: (p) => `Stated: ${situationNameEn(p.situation)}.`,
  }),
  "calc.prior_product": s<{ product: string }>({
    de: (p) => `Bisher erhalten: ${productText("de", p.product)}.`,
    fr: (p) => `Déjà reçu : ${productText("fr", p.product)}.`,
    en: (p) => `Received so far: ${productTextEn(p.product)}.`,
  }),
  "calc.prior_product_unknown": s({
    de: () => "Impfstofftyp einer früheren Dosis nicht gelesen: nicht berechenbar.",
    fr: () => "Type de vaccin d'une dose antérieure non lu : calcul impossible.",
    en: () => "Vaccine type of an earlier dose not read: cannot be calculated.",
  }),
  "calc.next_product": s<{ classes: string }>({
    de: (p) => (p.classes ? `Nächster Impfstofftyp laut Regel: ${classOptions("de", p.classes)}.` : "Laut Regel keine weitere Dosis."),
    fr: (p) => (p.classes ? `Prochain type de vaccin selon la règle : ${classOptions("fr", p.classes)}.` : "Selon la règle, pas d'autre dose."),
    en: (p) => (p.classes ? `Next vaccine type according to the rule: ${classOptionsEn(p.classes)}.` : "According to the rule, no further dose."),
  }),
  "calc.pregnancy_week": s<{ week: number }>({
    de: (p) => `Schwangerschaftswoche ${p.week}.`,
    fr: (p) => `Semaine de grossesse ${p.week}.`,
    en: (p) => `Gestational week ${p.week}.`,
  }),
  "calc.ambiguous_date": s<{ a: string; b: string }>({
    de: (p) =>
      `Datum der letzten Dosis nicht eindeutig lesbar: ${formatDate(p.a)} oder ${formatDate(p.b)}.`,
    fr: (p) =>
      `Date de la dernière dose difficile à lire : ${formatDate(p.a)} ou ${formatDate(p.b)}.`,
    en: (p) => `Date of the last dose not clearly readable: ${formatDate(p.a)} or ${formatDate(p.b)}.`,
  }),
  "calc.reading_gives": s<{ reading: string; years: number; result: string }>({
    de: (p) => `Lesart ${formatDate(p.reading)}: + ${yearsDe(p.years)} = ${formatDate(p.result)}.`,
    fr: (p) =>
      `Lecture ${formatDate(p.reading)} : + ${yearsFr(p.years)} = ${formatDate(p.result)}.`,
    en: (p) => `Reading ${formatDate(p.reading)}: + ${yearsEn(p.years)} = ${formatDate(p.result)}.`,
  }),
  "calc.both_readings_reached": s<{ today: string }>({
    de: (p) =>
      `Beide Daten liegen vor dem ${formatDate(p.today)} (heute): fällig, unabhängig von der Lesart.`,
    fr: (p) =>
      `Les deux dates sont antérieures au ${formatDate(p.today)} (aujourd'hui) : dû, quelle que soit la lecture.`,
    en: (p) => `Both dates are before ${formatDate(p.today)} (today): due, whichever reading is correct.`,
  }),

  // ── Conflicts ──
  "conflict.applied_cantonal_text_doctor": s({
    de: () => "Restriktivste Antwort angewendet (kantonaler Text): Ärztin oder Arzt nötig.",
    fr: () => "Réponse la plus restrictive appliquée (texte cantonal) : médecin nécessaire.",
    en: () => "Most restrictive answer applied (cantonal text): a doctor is needed.",
  }),
  "conflict.applied_cantonal_min_age": s<{ minAge: number }>({
    de: (p) => `Kantonaler Text angewendet: in der Apotheke ab ${yearsDeDative(p.minAge)}.`,
    fr: (p) => `Texte cantonal appliqué : en pharmacie dès ${yearsFr(p.minAge)}.`,
    en: (p) => `Cantonal text applied: in pharmacies from ${yearsEn(p.minAge)}.`,
  }),
  "conflict.no_impact_for_this_person": s({
    de: () => "Quellen weichen voneinander ab, ohne Einfluss auf die Antwort für diese Person.",
    fr: () => "Les sources diffèrent, sans effet sur la réponse pour cette personne.",
    en: () => "The sources differ, with no effect on the answer for this person.",
  }),
  "conflict.applied_follow_up_only_doctor": s({
    de: () => "Restriktivste Antwort angewendet (nur Folgeimpfungen): Ärztin oder Arzt nötig.",
    fr: () => "Réponse la plus restrictive appliquée (doses de suivi seulement) : médecin nécessaire.",
    en: () => "Most restrictive answer applied (follow-up doses only): a doctor is needed.",
  }),
  "conflict.applied_most_restrictive_medical_order": s({
    de: () =>
      "Die Dokumente weichen voneinander ab: restriktivste Antwort angewendet (ärztliche Anordnung).",
    fr: () =>
      "Les documents diffèrent : réponse la plus restrictive appliquée (ordonnance médicale).",
    en: () => "The documents differ: most restrictive answer applied (medical prescription).",
  }),
  "conflict.info_weak_evidence": s({
    de: () =>
      "Hinweis zur Quellenlage: Antwort gemäss Tabelle, schwächer belegt. Bei der kantonalen Behörde prüfen.",
    fr: () =>
      "Remarque sur les sources : réponse selon le tableau, moins bien étayée. À vérifier auprès de l'autorité cantonale.",
    en: () => "Note on the sources: answer according to the table, less well supported. Check with the cantonal authority.",
  }),
  "conflict.info_component_note": s({
    de: () =>
      "Hinweis: In diesem Kanton gilt eine Einschränkung für eine Impfstoffkomponente (siehe Passage).",
    fr: () =>
      "Remarque : dans ce canton, une restriction s'applique à un composant du vaccin (voir le passage).",
    en: () => "Note: in this canton, a restriction applies to a vaccine component (see the passage).",
  }),
  "conflict.info_assumed_general_conditions": s({
    de: () =>
      "Die allgemeinen kantonalen Bedingungen sind nicht geprüft (Annahme der Tabelle): bei der kantonalen Behörde prüfen.",
    fr: () =>
      "Les conditions générales cantonales ne sont pas vérifiées (hypothèse du tableau) : à vérifier auprès de l'autorité cantonale.",
    en: () => "The general cantonal conditions have not been verified (assumption of the table): check with the cantonal authority.",
  }),

  // ── Readable names of the sources shown on each side of a conflict ──
  "source.canton": s<{ canton: string }>({
    de: (p) => capitalizeFirst(cantonLabel(p.canton, "de")),
    fr: (p) => capitalizeFirst(cantonLabel(p.canton, "fr")),
    en: (p) => capitalizeFirst(cantonLabel(p.canton, "en")),
  }),
  "source.cantonal_table": s({
    de: () => "Kantonale Tabelle (Datenpaket)",
    fr: () => "Tableau cantonal (dossier de données)",
    en: () => "Cantonal table (data pack)",
  }),
  "source.document": s<{ title: string; publisher: string | null }>({
    de: (p) => (p.publisher === null ? p.title : `${p.publisher}: ${p.title}`),
    fr: (p) => (p.publisher === null ? p.title : `${p.publisher} : ${p.title}`),
    en: (p) => (p.publisher === null ? p.title : `${p.publisher}: ${p.title}`),
  }),

  // ── Doctor / medical order reasons ──
  "doctor.not_on_cantonal_list": s<{ canton: string }>({
    de: (p) =>
      `Kanton ${p.canton}: Impfung nicht auf der kantonalen Liste für Apotheken. Ärztin oder Arzt nötig.`,
    fr: (p) =>
      `Canton ${p.canton} : vaccin absent de la liste cantonale pour les pharmacies. Médecin nécessaire.`,
    en: (p) => `Canton ${p.canton}: vaccine not on the cantonal list for pharmacies. A doctor is needed.`,
  }),
  "doctor.below_cantonal_min_age": s<{ canton: string; minAge: number }>({
    de: (p) =>
      `Kanton ${p.canton}: in der Apotheke erst ab ${yearsDeDative(p.minAge)}. Ärztin oder Arzt nötig.`,
    fr: (p) =>
      `Canton ${p.canton} : en pharmacie seulement dès ${yearsFr(p.minAge)}. Médecin nécessaire.`,
    en: (p) => `Canton ${p.canton}: in pharmacies only from ${yearsEn(p.minAge)}. A doctor is needed.`,
  }),
  "doctor.immunodeficiency_medical_order": s({
    de: () => "Immunschwäche: OKP-Übernahme in der Apotheke nur auf ärztliche Anordnung.",
    fr: () =>
      "Immunodéficience : prise en charge en pharmacie par l'assurance de base seulement sur ordonnance médicale.",
    en: () => "Immunodeficiency: statutory health insurance coverage in a pharmacy only on a medical prescription.",
  }),
  "doctor.unknown_status_medical_order": s({
    de: () =>
      "Unbekannter Impfstatus ohne Impfdokumentation: OKP-Übernahme in der Apotheke nur auf ärztliche Anordnung.",
    fr: () =>
      "Statut vaccinal inconnu sans document de vaccination : prise en charge en pharmacie par l'assurance de base seulement sur ordonnance médicale.",
    en: () => "Unknown vaccination status without a vaccination record: statutory health insurance coverage in a pharmacy only on a medical prescription.",
  }),
  "doctor.pregnancy_medical_order": s({
    de: () => "Schwangerschaft: OKP-Übernahme in der Apotheke nur auf ärztliche Anordnung.",
    fr: () =>
      "Grossesse : prise en charge en pharmacie par l'assurance de base seulement sur ordonnance médicale.",
    en: () => "Pregnancy: statutory health insurance coverage in a pharmacy only on a medical prescription.",
  }),
  "doctor.tetanus_after_injury_medical_order": s({
    de: () =>
      "Tetanus-Prophylaxe nach einer Verletzung: gemäss Referenzdokument nach ärztlicher Anordnung.",
    fr: () =>
      "Prophylaxie du tétanos après une blessure : sur ordonnance médicale selon le document de référence.",
    en: () => "Tetanus prophylaxis after an injury: on a medical prescription according to the reference document.",
  }),
  "doctor.dtp_unknown_status_refer": s({
    de: () =>
      "Unbekannter oder nicht dokumentierter Impfstatus: Das Vorgehen (Dosis mit Antikörperkontrolle oder Nachholimpfung) legt eine Ärztin oder ein Arzt fest.",
    fr: () =>
      "Statut vaccinal inconnu ou non documenté : la marche à suivre (dose avec contrôle des anticorps ou rattrapage) est fixée par un médecin.",
    en: () => "Unknown or undocumented vaccination status: the procedure (a dose with an antibody check, or a catch-up vaccination) is decided by a doctor.",
  }),
  "doctor.canton_general_conditions": s<{ canton: string; situation: string }>({
    de: (p) =>
      `${capitalizeFirst(cantonLabel(p.canton, "de"))}: gemäss den allgemeinen kantonalen Bedingungen keine Impfung in der Apotheke bei: ${situationName(p.situation, "de")}. Ärztin oder Arzt nötig.`,
    fr: (p) =>
      `${capitalizeFirst(cantonLabel(p.canton, "fr"))} : selon les conditions générales cantonales, pas de vaccination en pharmacie en cas de : ${situationName(p.situation, "fr")}. Médecin nécessaire.`,
    en: (p) => `${capitalizeFirst(cantonLabel(p.canton, "en"))}: under the general cantonal conditions, no vaccination in pharmacies for: ${situationNameEn(p.situation)}. A doctor is needed.`,
  }),
  "doctor.canton_excluded_unless_prescribed": s<{ canton: string; situation: string }>({
    de: (p) =>
      `${capitalizeFirst(cantonLabel(p.canton, "de"))}: ${situationName(p.situation, "de")}, in der Apotheke nur mit ärztlicher Verordnung.`,
    fr: (p) =>
      `${capitalizeFirst(cantonLabel(p.canton, "fr"))} : ${situationName(p.situation, "fr")}, en pharmacie seulement sur prescription médicale.`,
    en: (p) => `${capitalizeFirst(cantonLabel(p.canton, "en"))}: ${situationNameEn(p.situation)}, in pharmacies only on a medical prescription.`,
  }),
  "doctor.contraindication_anaphylaxis": s({
    de: () =>
      "Anaphylaktische Reaktion auf eine frühere Impfung oder einen Impfstoffbestandteil: Kontraindikation für alle Impfungen. Keine Impfung in der Apotheke, Ärztin oder Arzt nötig.",
    fr: () =>
      "Réaction anaphylactique à un vaccin administré précédemment ou à un composant vaccinal : contre-indication valable pour tous les vaccins. Pas de vaccination en pharmacie, médecin nécessaire.",
    en: () =>
      "Anaphylactic reaction to a previous vaccination or to a vaccine component: contraindication for all vaccinations. No vaccination in the pharmacy, a doctor is needed.",
  }),
  "doctor.postpone_acute_severe_illness": s({
    de: () => "Schwere akute Erkrankung: Die Impfung ist zu verschieben. Heute keine Impfung in der Apotheke.",
    fr: () => "Maladie aiguë sévère : il est recommandé de différer la vaccination. Pas de vaccination en pharmacie aujourd'hui.",
    en: () => "Severe acute illness: the vaccination is to be postponed. No vaccination in the pharmacy today.",
  }),
  "doctor.follow_up_only_unresolved": s<{ canton: string }>({
    de: (p) =>
      `${capitalizeFirst(cantonLabel(p.canton, "de"))}: in der Apotheke nur Folgeimpfungen. Die Quellen klären nicht, ob diese Dosis als Folgeimpfung gilt: restriktivste Antwort, Ärztin oder Arzt.`,
    fr: (p) =>
      `${capitalizeFirst(cantonLabel(p.canton, "fr"))} : en pharmacie, seulement les doses de suivi. Les sources ne précisent pas si cette dose compte comme dose de suivi : réponse la plus restrictive, médecin.`,
    en: (p) => `${capitalizeFirst(cantonLabel(p.canton, "en"))}: in pharmacies, follow-up doses only. The sources do not settle whether this dose counts as a follow-up dose: most restrictive answer, a doctor.`,
  }),

  // ── "I don't know, check X" ──
  "check.cantonal_authority": s<{ canton: string }>({
    de: (p) => `Bei der zuständigen kantonalen Behörde prüfen (${cantonLabel(p.canton, "de")}).`,
    fr: (p) =>
      `À vérifier auprès de l'autorité cantonale compétente (${cantonLabel(p.canton, "fr")}).`,
    en: (p) => `Check with the competent cantonal authority (${cantonLabel(p.canton, "en")}).`,
  }),
  "check.official_document": s<{ title: string; url: string }>({
    de: (p) => `Im offiziellen Dokument prüfen: ${p.title} (${p.url}).`,
    fr: (p) => `À vérifier dans le document officiel : ${p.title} (${p.url}).`,
    en: (p) => `Check in the official document: ${p.title} (${p.url}).`,
  }),
  "check.booklet_or_enter_dose": s({
    de: () => "Impfausweis scannen oder die letzte Dosis erfassen.",
    fr: () => "Scanner le carnet de vaccination ou saisir la dernière dose.",
    en: () => "Scan the vaccination booklet or enter the last dose.",
  }),
  "check.official_documents": s({
    de: () => "In den offiziellen Dokumenten prüfen (Impfplan und kantonale Regeln).",
    fr: () => "À vérifier dans les documents officiels (plan de vaccination et règles cantonales).",
    en: () => "Check the official documents (vaccination plan and cantonal rules).",
  }),
  "check.confirm_booklet_date": s({
    de: () => "Datum im Impfausweis bestätigen.",
    fr: () => "Confirmer la date dans le carnet de vaccination.",
    en: () => "Confirm the date in the vaccination booklet.",
  }),
  "check.confirm_season_with_patient": s({
    de: () => "Mit der Person klären, für welche Saison die Dosis galt.",
    fr: () => "Vérifier avec la personne pour quelle saison la dose valait.",
    en: () => "Establish with the person for which season the dose counted.",
  }),
  "check.doctor": s({
    de: () => "An eine Ärztin oder einen Arzt verweisen.",
    fr: () => "Adresser à un médecin.",
    en: () => "Refer to a doctor.",
  }),
  "check.cantonal_text": s<{ title: string; url: string }>({
    de: (p) => `Im kantonalen Text prüfen: ${p.title} (${p.url}).`,
    fr: (p) => `À vérifier dans le texte cantonal : ${p.title} (${p.url}).`,
    en: (p) => `Check the cantonal text: ${p.title} (${p.url}).`,
  }),
  "check.answer_follow_ups": s({
    de: () => "Zuerst die offenen Fragen beantworten.",
    fr: () => "Répondre d'abord aux questions ouvertes.",
    en: () => "Answer the open questions first.",
  }),
  "check.canton_missing": s({
    de: () =>
      "Für diesen Kanton liegt keine Regel vor: beim Kantonsapothekeramt oder im kantonalen Text prüfen.",
    fr: () =>
      "Aucune règle disponible pour ce canton : vérifier auprès du pharmacien cantonal ou dans le texte cantonal.",
    en: () => "No rule is available for this canton: check with the cantonal pharmacy authority or in the cantonal text.",
  }),
  "check.booklet_section_not_photographed": s({
    de: () => "Fehlende Seite des Impfausweises fotografieren oder Impfungen erfragen.",
    fr: () => "Photographier la page manquante du carnet ou demander les vaccinations.",
    en: () => "Photograph the missing booklet page or ask about the vaccinations.",
  }),
  "check.tbe_status_and_exposure": s({
    de: () => "FSME-Seite des Impfausweises und Zeckenexposition erfragen.",
    fr: () => "Demander la page FSME du carnet et l'exposition aux tiques.",
    en: () => "Ask for the TBE page of the booklet and about tick exposure.",
  }),
  "check.product_information": s<{ url: string }>({
    de: (p) => `Fachinformation des Produkts prüfen: ${p.url}.`,
    fr: (p) => `Consulter l'information professionnelle du produit : ${p.url}.`,
    en: (p) => `Check the product information: ${p.url}.`,
  }),
  "check.travel_medicine": s({
    de: () => "Reisemedizinische Empfehlungen prüfen: www.healthytravel.ch.",
    fr: () => "Consulter les recommandations de médecine des voyages : www.healthytravel.ch.",
    en: () => "Check the travel medicine recommendations: www.healthytravel.ch.",
  }),

  // ── Follow-up questions ──
  "question.age_years": s({
    de: () => "Wie alt ist die Person (in Jahren)?",
    fr: () => "Quel âge a la personne (en années) ?",
    en: () => "How old is the person (in years)?",
  }),
  "question.pharmacy_canton": s({
    de: () => "In welchem Kanton befindet sich die Apotheke?",
    fr: () => "Dans quel canton se trouve la pharmacie ?",
    en: () => "In which canton is the pharmacy?",
  }),
  "question.lives_or_stays_in_tbe_risk_area": s({
    de: () => "Wohnt die Person in einem FSME-Risikogebiet oder hält sie sich dort auf (Zeckenexposition)?",
    fr: () => "La personne habite-t-elle ou séjourne-t-elle dans une zone à risque d'encéphalite à tiques (exposition aux tiques) ?",
    en: () => "Does the person live in, or stay in, a TBE risk area (tick exposure)?",
  }),
  "question.pregnant": s({
    de: () => "Ist die Person schwanger?",
    fr: () => "La personne est-elle enceinte ?",
    en: () => "Is the person pregnant?",
  }),
  "question.immunodeficiency": s({
    de: () => "Besteht eine Immunschwäche oder eine immunsuppressive Behandlung?",
    fr: () => "Y a-t-il une immunodéficience ou un traitement immunosuppresseur ?",
    en: () => "Is there an immunodeficiency or an immunosuppressive treatment?",
  }),
  "question.chronic_lung_disease": s({
    de: () => "Besteht eine chronische Lungenerkrankung?",
    fr: () => "Y a-t-il une maladie pulmonaire chronique ?",
    en: () => "Is there a chronic lung disease?",
  }),
  "question.chronic_heart_disease": s({
    de: () => "Besteht eine chronische Herzerkrankung?",
    fr: () => "Y a-t-il une maladie cardiaque chronique ?",
    en: () => "Is there a chronic heart disease?",
  }),
  "question.diabetes": s({
    de: () => "Besteht ein Diabetes?",
    fr: () => "Y a-t-il un diabète ?",
    en: () => "Is there diabetes?",
  }),
  "question.chronic_kidney_disease": s({
    de: () => "Besteht eine chronische Niereninsuffizienz?",
    fr: () => "Y a-t-il une insuffisance rénale chronique ?",
    en: () => "Is there chronic kidney disease?",
  }),
  "question.chronic_liver_disease": s({
    de: () => "Besteht eine chronische Lebererkrankung?",
    fr: () => "Y a-t-il une maladie hépatique chronique ?",
    en: () => "Is there chronic liver disease?",
  }),
  "question.neuromuscular_disease": s({
    de: () => "Besteht eine neurologische Erkrankung?",
    fr: () => "Y a-t-il une maladie neurologique ?",
    en: () => "Is there a neuromuscular disease?",
  }),
  "question.asplenia": s({
    de: () => "Fehlt die Milz oder ist ihre Funktion gestört (Asplenie)?",
    fr: () => "La rate est-elle absente ou sa fonction est-elle perturbée (asplénie) ?",
    en: () => "Is the spleen absent, or is its function impaired (asplenia)?",
  }),
  "question.autoimmune_disease": s({
    de: () => "Besteht eine Autoimmunerkrankung?",
    fr: () => "Y a-t-il une maladie auto-immune ?",
    en: () => "Is there an autoimmune disease?",
  }),
  "question.nursing_home_resident": s({
    de: () => "Lebt die Person in einem Pflegeheim?",
    fr: () => "La personne vit-elle dans un établissement médico-social ?",
    en: () => "Does the person live in a nursing home?",
  }),
  "question.has_vaccination_record": s({
    de: () => "Liegt ein Impfausweis oder eine andere Impfdokumentation vor?",
    fr: () => "Y a-t-il un carnet de vaccination ou un autre document de vaccination ?",
    en: () => "Is there a vaccination booklet or other vaccination record?",
  }),
  "question.postpartum_lt_4_weeks": s({
    de: () => "Ist die Entbindung weniger als 4 Wochen her?",
    fr: () => "L'accouchement a-t-il eu lieu moins de 4 semaines avant ?",
    en: () => "Has the birth been less than 4 weeks ago?",
  }),
  "question.obesity_bmi_ge_35": s({
    de: () => "Ist der BMI ≥ 35?",
    fr: () => "L'IMC est-il ≥ 35 ?",
    en: () => "Is the BMI ≥ 35?",
  }),
  "question.trisomy_21": s({
    de: () => "Hat die Person das Downsyndrom (Trisomie 21)?",
    fr: () => "La personne a-t-elle le syndrome de Down (trisomie 21) ?",
    en: () => "Does the person have Down syndrome (trisomy 21)?",
  }),
  "question.cancer_active_treatment": s({
    de: () => "Hat die Person eine Krebserkrankung, die in Behandlung ist?",
    fr: () => "La personne a-t-elle un cancer en cours de traitement ?",
    en: () => "Does the person have cancer that is being treated?",
  }),
  "question.transplant_sot": s({
    de: () => "Hat die Person eine Organtransplantation erhalten?",
    fr: () => "La personne a-t-elle reçu une transplantation d'organe solide ?",
    en: () => "Has the person received a solid organ transplant?",
  }),
  "question.transplant_hsct": s({
    de: () => "Hat die Person eine Stammzelltransplantation erhalten?",
    fr: () => "La personne a-t-elle reçu une transplantation de cellules hématopoïétiques ?",
    en: () => "Has the person received a hematopoietic stem cell transplant?",
  }),
  "question.immunosuppressive_therapy": s({
    de: () => "Nimmt die Person immunsuppressive Medikamente?",
    fr: () => "La personne prend-elle des médicaments immunosuppresseurs ?",
    en: () => "Is the person taking immunosuppressive medications?",
  }),
  "question.asthma_severe": s({
    de: () => "Hat die Person schweres oder unkontrolliertes Asthma?",
    fr: () => "La personne souffre-t-elle d'asthme sévère ou non contrôlé ?",
    en: () => "Does the person have severe or uncontrolled asthma?",
  }),
  "question.copd": s({
    de: () => "Hat die Person eine chronisch obstruktive Lungenerkrankung (COPD)?",
    fr: () => "La personne souffre-t-elle d'une maladie pulmonaire obstructive chronique (MPOC) ?",
    en: () => "Does the person have chronic obstructive pulmonary disease (COPD)?",
  }),
  "question.complement_deficiency": s({
    de: () => "Hat die Person ein Komplementdefizit?",
    fr: () => "La personne souffre-t-elle d'une déficience en complément ?",
    en: () => "Does the person have a complement deficiency?",
  }),

  // ── Cluster gateway questions (grouped conditions) ──
  "question.cluster.chronic_diseases": s({
    de: () => "Hat die Person eine chronische Erkrankung (Herz, Lunge, Nieren, Leber, Diabetes)?",
    fr: () => "La personne souffre-t-elle d'une maladie chronique (cœur, poumons, reins, foie, diabète) ?",
    en: () => "Does the person have a chronic disease (heart, lung, kidney, liver, diabetes)?",
  }),
  "question.cluster.immunocompromise": s({
    de: () => "Hat die Person ein geschwächtes Immunsystem (Immunmangel, Immunsuppression, Krebs, Transplantation)?",
    fr: () => "La personne a-t-elle un système immunitaire affaibli (immunodéficience, immunosuppression, cancer, transplantation) ?",
    en: () => "Does the person have a weakened immune system (immunodeficiency, immunosuppression, cancer, transplant)?",
  }),
  "question.cluster.genetic_rare": s({
    de: () => "Hat die Person eine genetische oder seltene Erkrankung (Trisomie 21, Asplenie, Komplementdefizit)?",
    fr: () => "La personne souffre-t-elle d'une maladie génétique ou rare (trisomie 21, asplénisme, déficience en complément) ?",
    en: () => "Does the person have a genetic or rare disease (Down syndrome, asplenia, complement deficiency)?",
  }),
  "question.cluster.other_risk_factors": s({
    de: () => "Hat die Person andere Risikofaktoren (hohes BMI, neurologische Erkrankung)?",
    fr: () => "La personne a-t-elle d'autres facteurs de risque (IMC élevé, maladie neurologique) ?",
    en: () => "Does the person have other risk factors (high BMI, neurological disease)?",
  }),

  "question.why_changes_answer_for": s<{ vaccines: string }>({
    de: (p) => `Ändert die Antwort für: ${vaccineList(p.vaccines, "de")}.`,
    fr: (p) => `Change la réponse pour : ${vaccineList(p.vaccines, "fr")}.`,
    en: (p) => `Changes the answer for: ${vaccineListEn(p.vaccines)}.`,
  }),

  // ── Coadministration ──
  "coadmin.same_day_different_sites": s<{ vaccines: string }>({
    de: (p) =>
      capitalizeFirst(
        `${vaccineList(p.vaccines, "de")}: gleichzeitige Verabreichung möglich, an unterschiedlichen Körperstellen.`,
      ),
    fr: (p) =>
      capitalizeFirst(
        `${vaccineList(p.vaccines, "fr")} : administration le même jour possible, à des sites d'injection différents.`,
      ),
    en: (p) => capitalizeFirst(`${vaccineListEn(p.vaccines)}: same-day administration possible, at different injection sites.`),
  }),

  // ── Refusals ──
  "refusal.brand_choice": s({
    de: () =>
      "Dieses Hilfsmittel empfiehlt keine Marke und kein Produkt. Es nennt nur die Impfstoffart gemäss den offiziellen Dokumenten.",
    fr: () =>
      "Cet outil ne recommande aucune marque ni aucun produit. Il indique seulement le type de vaccin selon les documents officiels.",
    en: () => "This tool does not recommend any brand or product. It only names the type of vaccine according to the official documents.",
  }),
  "refusal.diagnosis": s({
    de: () =>
      "Dieses Hilfsmittel stellt keine Diagnose. Es gibt allgemeine Informationen zu Impfungen; bei medizinischen Fragen an eine Ärztin oder einen Arzt verweisen.",
    fr: () =>
      "Cet outil ne pose pas de diagnostic. Il donne des informations générales sur les vaccinations ; pour une question médicale, adresser à un médecin.",
    en: () => "This tool does not make a diagnosis. It gives general information about vaccinations; for a medical question, refer to a doctor.",
  }),
  "refusal.out_of_scope_vaccine": s<{ raw: string }>({
    de: (p) =>
      `Ich weiss es nicht: «${p.raw}» gehört nicht zu den acht Impfungen dieses Hilfsmittels.`,
    fr: (p) =>
      `Je ne sais pas : « ${p.raw} » ne fait pas partie des huit vaccinations de cet outil.`,
    en: (p) => `I don't know: “${p.raw}” is not one of the eight vaccinations of this tool.`,
  }),
  "refusal.non_vaccination_topic": s({
    de: () => "Dieses Hilfsmittel beantwortet nur Fragen zu Impfungen.",
    fr: () => "Cet outil ne répond qu'aux questions sur les vaccinations.",
    en: () => "This tool only answers questions about vaccinations.",
  }),

  // ── General warnings ──
  "warning.okp_pharmacy_rules_from": s<{ date: string }>({
    de: (p) =>
      `Die OKP-Regeln für Impfungen in der Apotheke gelten ab ${formatDate(p.date)}. Die Übernahme ist für dieses Datum berechnet.`,
    fr: (p) =>
      `Les règles de l'assurance de base pour la vaccination en pharmacie s'appliquent dès le ${formatDate(p.date)}. La prise en charge est calculée pour cette date.`,
    en: (p) => `The statutory health insurance rules for vaccinations in pharmacies apply from ${formatDate(p.date)}. Coverage is calculated for this date.`,
  }),
  "warning.check_contraindications": s<{ title: string; page: number }>({
    de: (p) =>
      `Vor jeder Impfung prüfen: anaphylaktische Reaktion auf eine frühere Impfung oder einen Impfstoffbestandteil (Kontraindikation); schwere akute Erkrankung (Impfung verschieben). Quelle: ${p.title}, Seite ${p.page}.`,
    fr: (p) =>
      `À vérifier avant chaque vaccination : réaction anaphylactique à un vaccin précédent ou à un composant vaccinal (contre-indication) ; maladie aiguë sévère (différer la vaccination). Source : ${p.title}, page ${p.page}.`,
    en: (p) =>
      `Check before every vaccination: anaphylactic reaction to a previous vaccination or to a vaccine component (contraindication); severe acute illness (postpone the vaccination). Source: ${p.title}, page ${p.page}.`,
  }),

  // ── Booklet review issues ──
  "booklet.ambiguous_date": s<{ a: string; b: string }>({
    de: (p) =>
      `Datum nicht eindeutig: ${formatDate(p.a)} oder ${formatDate(p.b)}. Bitte bestätigen.`,
    fr: (p) => `Date ambiguë : ${formatDate(p.a)} ou ${formatDate(p.b)}. À confirmer.`,
    en: (p) => `Ambiguous date: ${formatDate(p.a)} or ${formatDate(p.b)}. Please confirm.`,
  }),
  "booklet.misplaced_section": s<{ vaccine: string }>({
    de: (p) =>
      `Eintrag in einem anderen Abschnitt des Impfausweises gefunden, gelesen als ${vaccineName(p.vaccine, "de")}. Bitte bestätigen.`,
    fr: (p) =>
      `Inscription trouvée dans une autre section du carnet, lue comme ${vaccineName(p.vaccine, "fr")}. À confirmer.`,
    en: (p) => `Entry found in another section of the booklet, read as ${vaccineNameEn(p.vaccine)}. Please confirm.`,
  }),
  "booklet.copied_or_reported_entry": s({
    de: () =>
      "Übertragener oder nicht gestempelter Eintrag: gilt nicht als dokumentierte Dosis, bis er bestätigt ist.",
    fr: () =>
      "Inscription recopiée ou sans tampon : ne compte pas comme dose documentée tant qu'elle n'est pas confirmée.",
    en: () => "Copied or unstamped entry: does not count as a documented dose until it is confirmed.",
  }),

  // ── Rule descriptions ("How it works") ──
  "rule.booster_every_n_years": s<{ bands: string; years: number | null }>({
    de: (p) => {
      const bands = parseBands(p.bands);
      if (bands.length === 0) {
        return p.years === null
          ? "Auffrischimpfung in festen Abständen."
          : `Auffrischimpfung alle ${yearsDe(p.years)}.`;
      }
      const parts = bands.map((b) =>
        b.to === null
          ? `ab ${b.from} Jahren alle ${yearsDe(b.years)}`
          : `im Alter von ${b.from}–${b.to} Jahren alle ${yearsDe(b.years)}`,
      );
      return `Auffrischimpfung je nach Alter bei der letzten Dosis: ${parts.join("; ")}.`;
    },
    fr: (p) => {
      const bands = parseBands(p.bands);
      if (bands.length === 0) {
        return p.years === null
          ? "Rappel à intervalles fixes."
          : `Rappel tous les ${yearsFr(p.years)}.`;
      }
      const parts = bands.map((b) =>
        b.to === null
          ? `dès ${b.from} ans, tous les ${yearsFr(b.years)}`
          : `entre ${b.from} et ${b.to} ans, tous les ${yearsFr(b.years)}`,
      );
      return `Rappel selon l'âge lors de la dernière dose : ${parts.join(" ; ")}.`;
    },
    en: (p) => {
      const bands = parseBands(p.bands);
      if (bands.length === 0) {
        return p.years === null ? "Booster at fixed intervals." : `Booster every ${yearsEn(p.years)}.`;
      }
      const parts = bands.map((b) =>
        b.to === null
          ? `from ${b.from} years, every ${yearsEn(b.years)}`
          : `at the age of ${b.from}–${b.to} years, every ${yearsEn(b.years)}`,
      );
      return `Booster depending on the age at the last dose: ${parts.join("; ")}.`;
    },
  }),
  "rule.interval": s<{ months: number | null }>({
    de: (p) =>
      p.months === null
        ? "Mindestabstand seit dem letzten Ereignis."
        : `Mindestabstand von ${monthsDeDative(p.months)} seit der letzten Dosis oder bestätigten Infektion.`,
    fr: (p) =>
      p.months === null
        ? "Intervalle minimal depuis le dernier événement."
        : `Intervalle minimal de ${monthsFr(p.months)} depuis la dernière dose ou une infection confirmée.`,
    en: (p) => (p.months === null ? "Minimum interval since the last event." : `Minimum interval of ${monthsEn(p.months)} since the last dose or a confirmed infection.`),
  }),
  "rule.insurance_coverage": s<{ setting: string; slCheck: boolean }>({
    de: (p) => {
      const base =
        p.setting === "not_covered"
          ? "Keine OKP-Übernahme für diese Indikation."
          : p.setting === "medical_order_only"
            ? "OKP-Übernahme nur auf ärztliche Anordnung."
            : "OKP-Indikation, in der Apotheke ohne ärztliche Anordnung möglich.";
      return p.slCheck ? `${base} Limitierungen der Spezialitätenliste beachten.` : base;
    },
    fr: (p) => {
      const base =
        p.setting === "not_covered"
          ? "Pas de prise en charge par l'assurance de base pour cette indication."
          : p.setting === "medical_order_only"
            ? "Prise en charge par l'assurance de base seulement sur ordonnance médicale."
            : "Indication prise en charge par l'assurance de base, possible en pharmacie sans ordonnance médicale.";
      return p.slCheck ? `${base} Tenir compte des limitations de la liste des spécialités.` : base;
    },
    en: (p) => {
      const base =
        p.setting === "not_covered"
          ? "No statutory health insurance coverage for this indication."
          : p.setting === "medical_order_only"
            ? "Covered by statutory health insurance only on a medical prescription."
            : "Statutory health insurance indication, possible in a pharmacy without a medical prescription.";
      return p.slCheck ? `${base} Note the limitations of the specialties list.` : base;
    },
  }),
  "rule.coadministration": s<{ sameDay: boolean; differentSites: boolean }>({
    de: (p) =>
      p.sameDay
        ? `Gleichzeitige Verabreichung verschiedener Impfstoffe möglich${p.differentSites ? ", an verschiedenen Stellen" : ""}.`
        : "Keine gleichzeitige Verabreichung: Abstand einhalten.",
    fr: (p) =>
      p.sameDay
        ? `Administration simultanée de vaccins différents possible${p.differentSites ? ", à des sites différents" : ""}.`
        : "Pas d'administration simultanée : respecter un intervalle.",
    en: (p) => (p.sameDay ? `Same-day administration of different vaccines possible${p.differentSites ? ", at different sites" : ""}.` : "No same-day administration: keep an interval."),
  }),
  "rule.generic": s<{ id: string; type: string }>({
    de: (p) => `Regel ${p.id} (Typ ${p.type}): siehe zitierte Passage.`,
    fr: (p) => `Règle ${p.id} (type ${p.type}) : voir le passage cité.`,
    en: (p) => `Rule ${p.id} (type ${p.type}): see the cited passage.`,
  }),
};

// ───────────────────────────── Typed access ─────────────────────────────

/** Every template key that exists. */
export type AnswerKey = keyof typeof sentences;

/** Parameters of one sentence. */
export type ParamsOf<K extends AnswerKey> = Parameters<(typeof sentences)[K]["de"]>[0];

/** Builds a `TemplateRef` with the key and its parameters checked at compile time. */
export function ref<K extends AnswerKey>(key: K, params: ParamsOf<K>): TemplateRef {
  return { key, params };
}

/** True when `key` is a known template key. */
export function hasTemplate(key: string): key is AnswerKey {
  return Object.prototype.hasOwnProperty.call(sentences, key);
}

let strictTemplates = false;

/**
 * Strict mode: an unknown key throws instead of rendering the fallback sentence.
 * Turned on by the test setup (src/test/setup.ts). Production keeps it off so that a missing
 * template shows "information missing" instead of breaking the screen.
 */
export function setStrictTemplates(strict: boolean): void {
  strictTemplates = strict;
}

/** Renders one template sentence. EN and IT fall back to German when a sentence has no translation. */
export function render(templateRef: TemplateRef, lang: Lang): string {
  if (!hasTemplate(templateRef.key)) {
    if (strictTemplates) throw new Error(`Unknown template key: "${templateRef.key}"`);
    const fallback = sentences["fallback.information_missing"];
    return (lang === "fr" ? fallback.fr : fallback.de)({});
  }
  const sentence = sentences[templateRef.key] as Sentence<never>;
  const write = sentence[lang] ?? sentence.de;
  return write(templateRef.params as never);
}
