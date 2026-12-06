/**
 * format.ts: Swiss formats used inside the answer templates (src/i18n/answers.ts).
 * Syntax only: these helpers never decide anything. Pure module (no I/O, no env access).
 */
import type { Lang } from "@/lib/contracts";

/** "YYYY-MM-DD" -> "dd.mm.yyyy"; "YYYY-MM" -> "mm.yyyy"; "YYYY" -> "yyyy". Anything else is returned as is. */
export function formatDate(iso: string): string {
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (day) return `${day[3]}.${day[2]}.${day[1]}`;
  const month = /^(\d{4})-(\d{2})$/.exec(iso);
  if (month) return `${month[2]}.${month[1]}`;
  return iso;
}

/**
 * Picks the singular or plural form. German and English use the singular for exactly 1;
 * French and Italian also use it for 0 ("0 dose", "1 dose", "2 doses").
 */
export function plural(lang: Lang, n: number, one: string, other: string): string {
  const singular = lang === "fr" || lang === "it" ? Math.abs(n) < 2 : Math.abs(n) === 1;
  return singular ? one : other;
}

/** "a, b und c" / "a, b et c". */
export function joinList(lang: Lang, items: string[]): string {
  const and = { de: "und", fr: "et", en: "and", it: "e" }[lang];
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} ${and} ${items[items.length - 1]}`;
}

/** Upper-cases the first letter of a sentence ("zona et grippe : ..." -> "Zona et grippe : ..."). */
export function capitalizeFirst(text: string): string {
  return text.length === 0 ? text : text.charAt(0).toLocaleUpperCase("de-CH") + text.slice(1);
}
