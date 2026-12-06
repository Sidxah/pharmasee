import { createFileRoute } from "@tanstack/react-router";
import { readOnePage } from "@/server/booklet";

// Smoke route for curl: POST a ReadBookletRequest (one photo), get the BookletReading. Nothing is logged.
export const Route = createFileRoute("/api/booklet")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let body: unknown;
        try {
          body = await request.json();
        } catch {
          return Response.json({ error: "invalid JSON" }, { status: 400 });
        }
        try {
          return Response.json(await readOnePage(body as never));
        } catch {
          return Response.json({ error: "expected { images: [one { name, mimeType, dataBase64 }] }" }, { status: 400 });
        }
      },
    },
  },
});
