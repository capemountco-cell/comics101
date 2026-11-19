import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/chat")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // Imported lazily so OpenAI/Supabase server code never reaches the browser bundle.
        const { handleChat } = await import("@/server/chat");
        return handleChat(request);
      },
    },
  },
});
