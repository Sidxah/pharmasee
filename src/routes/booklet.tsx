import { createFileRoute } from "@tanstack/react-router";
import { BookletWorkspace } from "@/components/booklet/BookletWorkspace";

export const Route = createFileRoute("/booklet")({
  head: () => ({ meta: [
    { title: "Impfausweis | PharmaSee" },
    { name: "description", content: "Impfausweis prüfen – Demo des Impf-Navigators für Schweizer Apotheken." },
    { property: "og:title", content: "Impfausweis | PharmaSee" },
    { property: "og:description", content: "Impfausweis prüfen – Demo des Impf-Navigators für Schweizer Apotheken." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: BookletWorkspace,
});
