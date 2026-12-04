import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/voicemail")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // Imported lazily so server code never reaches the browser bundle.
        const { handleVoicemail } = await import("@/server/voicemail-endpoint");
        return handleVoicemail(request);
      },
    },
  },
});
