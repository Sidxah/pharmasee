import { useT } from "@/i18n/ui";

export interface ContentsItem {
  id: string; // id of the element on the page
  label: string;
  sub: string | null;
  /** CSS variable of the dot colour, or null for no dot. */
  token: string | null;
}

/** Contents: one line per section that is really on the screen. */
export function ContentsRail({ items, onGo }: { items: ContentsItem[]; onGo?: (id: string) => void }) {
  const t = useT();
  return (
    <nav aria-label={t("v3.contents")} className="pt-[2px]">
      <p className="mb-[10px] text-[12.5px] text-faint">{t("v3.contents")}</p>
      <div className="flex flex-col border-l border-border">
        {items.map((item) => (
          <a
            key={item.id}
            href={`#${item.id}`}
            className="block py-[7px] pl-[14px] text-foreground no-underline"
            onClick={(event) => {
              event.preventDefault();
              onGo?.(item.id);
              document.getElementById(item.id)?.scrollIntoView({ behavior: "smooth", block: "start" });
            }}
          >
            <span className="flex items-center gap-2 text-[14px] font-medium leading-[1.35]">
              {item.token && <span aria-hidden="true" className="size-[7px] flex-none rounded-full" style={{ background: `var(${item.token})` }} />}
              {item.label}
            </span>
            {item.sub && <span className="mt-px block text-[12.5px] leading-[1.35] text-muted-foreground">{item.sub}</span>}
          </a>
        ))}
      </div>
    </nav>
  );
}
