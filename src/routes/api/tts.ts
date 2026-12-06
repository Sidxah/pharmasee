import { createFileRoute } from "@tanstack/react-router";
import { speechResponse } from "@/server/voice";

// POST { vaccines: VaccineId[], lang: "de" | "fr" } -> audio/mpeg of the stored patient explainer, or { error }.
// The request carries no text and no patient data; nothing is logged.
export const Route = createFileRoute("/api/tts")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let body: unknown;
        try {
          body = await request.json();
        } catch {
          return Response.json({ error: "bad_request" }, { status: 400 });
        }
        return speechResponse(body);
      },
    },
  },
});
