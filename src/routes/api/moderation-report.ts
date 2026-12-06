import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/moderation-report")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        // Imported lazily so server code never reaches the browser bundle.
        const { handleModerationReport } = await import("@/server/moderation-endpoint");
        return handleModerationReport(request);
      },
    },
  },
});
