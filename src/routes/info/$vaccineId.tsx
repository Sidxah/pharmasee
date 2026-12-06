import { createFileRoute } from "@tanstack/react-router";
import { PublicVaccineInfo } from "@/components/patient/PublicVaccineInfo";
import { patientLanguage, vaccineId } from "@/components/patient/presentation";
import { translate } from "@/i18n/ui";
import type { MandatoryLang } from "@/lib/contracts";

export const Route = createFileRoute("/info/$vaccineId")({
  validateSearch: (search: Record<string, unknown>): { lang?: MandatoryLang } => ({ lang: patientLanguage(search['lang']) }),
  head: ({ params, matches }) => {
    const lang = patientLanguage(matches.at(-1)?.search.lang);
    const vaccine = vaccineId(params.vaccineId);
    const title = `${vaccine ? translate(lang, `vaccine.${vaccine}`) : translate(lang, "page.info")} | ${translate(lang, "app.name")}`;
    const description = translate(lang, "patient.general");
    return { meta: [
    { title },
    { name: "description", content: description },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }; },
  component: InfoPage,
});

function InfoPage() {
  const { vaccineId: id } = Route.useParams();
  const { lang } = Route.useSearch();
  const navigate = Route.useNavigate();
  return <PublicVaccineInfo id={id} lang={lang ?? "de"} onLanguageChange={(next) => { void navigate({ search: { lang: next } }); }} />;
}
