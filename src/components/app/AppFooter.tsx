import { useT } from "@/i18n/ui";

/** The demo notice, and the credits on the right: team, members, event. "New patient" lives in the header. */
export function AppFooter() {
  const t = useT();
  return (
    <footer className="mt-auto flex flex-none flex-wrap items-end justify-between gap-x-6 gap-y-1 px-7 pb-[14px] pt-2 text-[12.5px] text-faint">
      <span>{t("app.demoNotice")}</span>
      <span data-credits className="ml-auto text-right">
        <span className="font-medium text-muted-foreground">{t("brand.credit")}</span>
        {" · "}{t("brand.members")}{" · "}{t("brand.event")}
      </span>
    </footer>
  );
}
