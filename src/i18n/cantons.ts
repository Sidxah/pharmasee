/**
 * cantons.ts: the 26 canton names in German and French, with the French article ("canton de Vaud",
 * "canton du Valais", "canton des Grisons"). Used by the answer templates (src/i18n/answers.ts).
 *
 * Names are the usual German and French names of the cantons; they are NOT taken from a document of
 * the data pack (the cantonal table is in English). To be checked by C before the pitch.
 * Pure module: no network call and no environment access.
 */
import type { CantonCode, Lang } from "@/lib/contracts";

export interface CantonName {
  /** German name, used after "Kanton": "Kanton Neuenburg". */
  de: string;
  /** French name with its preposition, used after "canton": "canton de Neuchâtel". */
  fr: string;
  /** English name, used after "canton of": "canton of Neuchâtel". */
  en: string;
}

export const cantonNames: Record<CantonCode, CantonName> = {
  AG: { de: "Aargau", fr: "d'Argovie", en: "Aargau" },
  AI: { de: "Appenzell Innerrhoden", fr: "d'Appenzell Rhodes-Intérieures", en: "Appenzell Inner Rhodes" },
  AR: { de: "Appenzell Ausserrhoden", fr: "d'Appenzell Rhodes-Extérieures", en: "Appenzell Outer Rhodes" },
  BE: { de: "Bern", fr: "de Berne", en: "Bern" },
  BL: { de: "Basel-Landschaft", fr: "de Bâle-Campagne", en: "Basel-Country" },
  BS: { de: "Basel-Stadt", fr: "de Bâle-Ville", en: "Basel-City" },
  FR: { de: "Freiburg", fr: "de Fribourg", en: "Fribourg" },
  GE: { de: "Genf", fr: "de Genève", en: "Geneva" },
  GL: { de: "Glarus", fr: "de Glaris", en: "Glarus" },
  GR: { de: "Graubünden", fr: "des Grisons", en: "Graubünden" },
  JU: { de: "Jura", fr: "du Jura", en: "Jura" },
  LU: { de: "Luzern", fr: "de Lucerne", en: "Lucerne" },
  NE: { de: "Neuenburg", fr: "de Neuchâtel", en: "Neuchâtel" },
  NW: { de: "Nidwalden", fr: "de Nidwald", en: "Nidwalden" },
  OW: { de: "Obwalden", fr: "d'Obwald", en: "Obwalden" },
  SG: { de: "St. Gallen", fr: "de Saint-Gall", en: "St. Gallen" },
  SH: { de: "Schaffhausen", fr: "de Schaffhouse", en: "Schaffhausen" },
  SO: { de: "Solothurn", fr: "de Soleure", en: "Solothurn" },
  SZ: { de: "Schwyz", fr: "de Schwytz", en: "Schwyz" },
  TG: { de: "Thurgau", fr: "de Thurgovie", en: "Thurgau" },
  TI: { de: "Tessin", fr: "du Tessin", en: "Ticino" },
  UR: { de: "Uri", fr: "d'Uri", en: "Uri" },
  VD: { de: "Waadt", fr: "de Vaud", en: "Vaud" },
  VS: { de: "Wallis", fr: "du Valais", en: "Valais" },
  ZG: { de: "Zug", fr: "de Zoug", en: "Zug" },
  ZH: { de: "Zürich", fr: "de Zurich", en: "Zurich" },
};

function isCantonCode(code: string): code is CantonCode {
  return Object.prototype.hasOwnProperty.call(cantonNames, code);
}

/** "NE" -> "Kanton Neuenburg (NE)" / "canton de Neuchâtel (NE)". An unknown code is returned as is. */
export function cantonLabel(code: string, lang: Lang): string {
  if (!isCantonCode(code)) return code;
  const name = cantonNames[code];
  if (lang === "fr") return `canton ${name.fr} (${code})`;
  if (lang === "en") return `canton of ${name.en} (${code})`;
  return `Kanton ${name.de} (${code})`;
}
