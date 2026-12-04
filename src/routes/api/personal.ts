import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/personal")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // Imported lazily so server code never reaches the browser bundle.
        const { handlePersonal } = await import("@/server/personal-endpoint");
        return handlePersonal(request);
      },
    },
  },
});
