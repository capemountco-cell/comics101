import { createFileRoute } from "@tanstack/react-router";

// GET /api/image-check: runs the photo pipeline once with a simple request and reports what
// happened at each step. Open it on the live site to see why photos fail with your real key.
// Each call makes up to four low-quality images, so it is limited to 3 calls per 10 minutes.

const WINDOW_MS = 10 * 60_000;
const MAX_CALLS = 3;
const calls = new Map<string, number[]>();

export const Route = createFileRoute("/api/image-check")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const ip =
          request.headers.get("cf-connecting-ip") ??
          request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
          "unknown";
        const now = Date.now();
        const recent = (calls.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
        if (recent.length >= MAX_CALLS) {
          return Response.json({ error: "Try again in a few minutes." }, { status: 429 });
        }
        calls.set(ip, [...recent, now]);

        const { loadReferences, makePhoto } = await import("@/server/photos");
        const { models } = await import("@/server/openai");
        const origin = new URL(request.url).origin;
        const references = await loadReferences(origin);
        const { bytes, attempts } = await makePhoto(
          {
            scene: "a sunny café terrace",
            outfit: "a fitted grey lace tank top with a scoop neckline",
            pose: "smiling at the camera",
            framing: "selfie",
            mood: "relaxed",
          },
          references,
          "low",
        );
        return Response.json({
          ok: bytes !== null,
          imageModel: models.image(),
          fallbackModel: models.imageFallback(),
          referencePhotosLoaded: references.length,
          attempts,
        });
      },
    },
  },
});
