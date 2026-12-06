import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/upload-check")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // Imported lazily so server code never reaches the browser bundle.
        const { handleUploadCheck } = await import("@/server/moderation-endpoint");
        return handleUploadCheck(request);
      },
    },
  },
});
