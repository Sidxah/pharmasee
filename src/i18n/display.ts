/** Display-only helpers: syntax conversion, never a decision. */
export function formatDateCH(iso: string | null | undefined): string {
  if (!iso) return "";
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (m) return `${m[3]}.${m[2]}.${m[1]}`;
  m = /^(\d{4})-(\d{2})$/.exec(iso);
  if (m) return `${m[2]}.${m[1]}`;
  if (/^\d{4}$/.test(iso)) return iso;
  return iso;
}

/** dd.mm.yyyy -> YYYY-MM-DD, or null. Syntax only. */
export function parseDateCH(text: string): string | null {
  const m = /^\s*(\d{1,2})\.(\d{1,2})\.(\d{4})\s*$/.exec(text);
  if (!m) return null;
  const d = Number(m[1]);
  const mo = Number(m[2]);
  if (d < 1 || d > 31 || mo < 1 || mo > 12) return null;
  return `${m[3]}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}
