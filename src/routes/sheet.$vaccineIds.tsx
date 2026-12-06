import { createFileRoute } from "@tanstack/react-router";
import { PublicSheet } from "@/components/patient/PublicSheet";
import { patientLanguage } from "@/components/patient/presentation";
import { translate } from "@/i18n/ui";
import type { MandatoryLang } from "@/lib/contracts";

/** Public, anonymous patient sheet opened by the QR code: vaccine ids and language only. */
export const Route = createFileRoute("/sheet/$vaccineIds")({
  validateSearch: (search: Record<string, unknown>): { lang?: MandatoryLang } => ({ lang: patientLanguage(search["lang"]) }),
  head: ({ matches }) => {
    const lang = patientLanguage(matches.at(-1)?.search.lang);
    const title = `${translate(lang, "v3.sheetTitle")} | ${translate(lang, "app.name")}`;
    const description = translate(lang, "patient.general");
    return { meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ] };
  },
  component: SheetPage,
});

function SheetPage() {
  const { vaccineIds } = Route.useParams();
  const { lang } = Route.useSearch();
  const navigate = Route.useNavigate();
  return <PublicSheet ids={vaccineIds} lang={lang ?? "de"} onLanguageChange={(next) => { void navigate({ search: { lang: next } }); }} />;
}
