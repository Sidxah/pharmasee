import { createFileRoute } from "@tanstack/react-router";
import { NewPatientPage } from "@/components/flow/NewPatientPage";

export const Route = createFileRoute("/")({
  head: () => ({ meta: [
    { title: "Start | PharmaSee" },
    { name: "description", content: "Impfberatung starten oder Impfausweis prüfen – mit Quelle, Version und Datum. Demo für Schweizer Apotheken." },
    { property: "og:title", content: "Start | PharmaSee" },
    { property: "og:description", content: "Impfberatung starten oder Impfausweis prüfen – mit Quelle, Version und Datum. Demo für Schweizer Apotheken." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: HomePage,
});

/** Home = the form first, then the answer (docs/design/v3). */
export function HomePage() {
  return <NewPatientPage />;
}
