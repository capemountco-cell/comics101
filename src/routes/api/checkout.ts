import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/checkout")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // Imported lazily so server code never reaches the browser bundle.
        const { handleCheckout } = await import("@/server/stripe");
        return handleCheckout(request);
      },
    },
  },
});
