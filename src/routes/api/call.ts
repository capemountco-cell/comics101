import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/call")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // Imported lazily so server code never reaches the browser bundle.
        const { handleCall } = await import("@/server/call-endpoint");
        return handleCall(request);
      },
    },
  },
});
