import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/wallet")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // Imported lazily so server code never reaches the browser bundle.
        const { handleWallet } = await import("@/server/wallet-endpoint");
        return handleWallet(request);
      },
    },
  },
});
