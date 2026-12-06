import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/photo-unlock")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // Imported lazily so server code never reaches the browser bundle.
        const { handlePhotoUnlock } = await import("@/server/photo-lock");
        return handlePhotoUnlock(request);
      },
    },
  },
});
