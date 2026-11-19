import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/photo")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // Imported lazily so server code never reaches the browser bundle.
        const { handlePhoto } = await import("@/server/photo-endpoint");
        return handlePhoto(request);
      },
    },
  },
});
