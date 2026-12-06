import { createFileRoute } from "@tanstack/react-router";
import { KbAgentPanel } from "@/components/kbagent/KbAgentPanel";

// Team tool, local only: the button talks to the knowledge-base agent (`bun run kb:agent`). Not linked from the counter flow.
export const Route = createFileRoute("/kb-agent")({
  head: () => ({
    meta: [
      { title: "Wissensbasis-Agent | PharmaSee" },
      {
        name: "description",
        content:
          "Prüft, ob die Quelldateien der Wissensbasis geändert wurden, und schlägt neue Regeln vor.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: () => <KbAgentPanel />,
});
