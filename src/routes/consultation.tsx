import { createFileRoute } from "@tanstack/react-router";
import { ConsultationWorkspace } from "@/components/consultation/ConsultationWorkspace";
import { newPatientInput, applyAnswer, parseQuestion, getFollowUpQuestions, evaluateConsultation, render, getKnowledgeBase } from "@/lib/engine";

const operations = { newPatientInput, applyAnswer, parseQuestion, getFollowUpQuestions, evaluateConsultation, render };

export const Route = createFileRoute("/consultation")({
  head: () => ({ meta: [
    { title: "Beratung | PharmaSee" },
    { name: "description", content: "Impfberatung für Schweizer Apotheken – Demo des Impf-Navigators." },
    { property: "og:title", content: "Beratung | PharmaSee" },
    { property: "og:description", content: "Impfberatung für Schweizer Apotheken – Demo des Impf-Navigators." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: () => <ConsultationWorkspace operations={operations} knowledgeVersion={getKnowledgeBase().knowledgeVersion} />,
});
