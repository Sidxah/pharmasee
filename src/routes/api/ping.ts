import { createFileRoute } from "@tanstack/react-router";

// Smoke route: says whether the server sees its keys, never their values.
export const Route = createFileRoute("/api/ping")({
  server: {
    handlers: {
      GET: () =>
        Response.json({
          ok: true,
          hasNebiusKey: Boolean(process.env["NEBIUS_API_KEY"]),
          hasElevenLabsKey: Boolean(process.env["ELEVENLABS_API_KEY"]),
          model: process.env["NEBIUS_MODEL"] || null,
        }),
    },
  },
});
