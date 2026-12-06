import type { ReactNode } from "react";

/** Shared pieces of the "How it works" page. Display only. */

/** Lower case, with every kind of space (line break, no-break space) folded into one plain space. */
export function searchText(text: string): string {
  return text.toLowerCase().replace(/[\s  ]+/g, " ").trim();
}

export function Tag({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center rounded-full border border-border px-[10px] py-[2px] text-[12.5px] text-muted-foreground">
      {children}
    </span>
  );
}

/** One titled block of the page; `id` is the anchor of the contents list. */
export function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-6">
      <h2 id={`${id}-title`} className="mb-3 text-[20px] leading-tight">{title}</h2>
      {children}
    </section>
  );
}
