import { createFileRoute } from "@tanstack/react-router";
import { PatientWorkspace } from "@/components/patient/PatientWorkspace";

export const Route = createFileRoute("/explain")({
  head: () => ({ meta: [
    { title: "Patienteninformation | PharmaSee" },
    { name: "description", content: "Patienteninformation zu Impfungen – Demo des Impf-Navigators." },
    { property: "og:title", content: "Patienteninformation | PharmaSee" },
    { property: "og:description", content: "Patienteninformation zu Impfungen – Demo des Impf-Navigators." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: PatientWorkspace,
});
