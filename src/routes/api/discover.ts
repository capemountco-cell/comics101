import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/discover")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // Imported lazily so server code never reaches the browser bundle.
        const { handleDiscover } = await import("@/server/discover-endpoint");
        return handleDiscover(request);
      },
    },
  },
});
