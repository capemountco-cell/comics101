import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/portrait")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // Imported lazily so server code never reaches the browser bundle.
        const { handlePortrait } = await import("@/server/portrait");
        return handlePortrait(request);
      },
    },
  },
});
