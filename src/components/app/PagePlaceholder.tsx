import { useT, type UiKey } from "@/i18n/ui";

export function PagePlaceholder({ titleKey }: { titleKey: UiKey }) {
  const t = useT();
  return (
    <section className="mx-auto w-full max-w-[1200px] px-4 py-6 lg:px-6">
      <h1 className="text-[26px] font-semibold leading-tight">{t(titleKey)}</h1>
      <p className="mt-2 text-muted-foreground">{t("page.placeholder")}</p>
    </section>
  );
}
