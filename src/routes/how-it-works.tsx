import { createFileRoute } from "@tanstack/react-router";
import { HowItWorksPage } from "@/components/kb/HowItWorksPage";

export const Route = createFileRoute("/how-it-works")({
  head: () => ({ meta: [
    { title: "So funktioniert es | PharmaSee" },
    { name: "description", content: "Quellen und Arbeitsweise des Impf-Navigators für Schweizer Apotheken." },
    { property: "og:title", content: "So funktioniert es | PharmaSee" },
    { property: "og:description", content: "Quellen und Arbeitsweise des Impf-Navigators für Schweizer Apotheken." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: HowItWorksPage,
});
