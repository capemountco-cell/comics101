// POST /api/upload-check {images: base64[], walletId?}: moderates photos the customer just picked,
// before they are saved as her reference photos. Reply: {results: [{ok, categories}]}.
// GET /api/moderation-report?days=30&limit=200: the dashboard's data (admin token required).
import { isAdmin, moderateImage, moderationReport } from "./moderation";

const MAX_IMAGES = 6;
const MAX_B64 = 2_000_000;
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 10;
const hits = new Map<string, number[]>();

function ipOf(request: Request): string {
  return (
    request.headers.get("cf-connecting-ip") ??
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "unknown"
  );
}

function decode(item: unknown): Uint8Array | null {
  if (typeof item !== "string" || item.length > MAX_B64) return null;
  try {
    const bin = atob(item.replace(/^data:image\/[a-z+.-]+;base64,/i, ""));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes.length ? bytes : null;
  } catch {
    return null;
  }
}

export async function handleUploadCheck(request: Request): Promise<Response> {
  const ip = ipOf(request);
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= MAX_PER_WINDOW) {
    return Response.json({ error: "Slow down a little." }, { status: 429 });
  }
  hits.set(ip, [...recent, now]);
  if (hits.size > 5000) hits.clear();

  let raw: { images?: unknown; walletId?: unknown };
  try {
    raw = (await request.json()) as typeof raw;
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (!Array.isArray(raw.images) || !raw.images.length) {
    return Response.json({ error: "No images." }, { status: 400 });
  }
  const results = await Promise.all(
    raw.images.slice(0, MAX_IMAGES).map(async (item) => {
      const bytes = decode(item);
      if (!bytes) return { ok: false, categories: [], reason: "unreadable" };
      const v = await moderateImage(bytes, { source: "upload", walletId: raw.walletId });
      return {
        ok: !v.blocked,
        categories: v.categories,
        ...(v.error ? { reason: "unchecked" } : {}),
      };
    }),
  );
  return Response.json({ results });
}

export async function handleModerationReport(request: Request): Promise<Response> {
  if (!isAdmin(request)) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const q = new URL(request.url).searchParams;
  const days = Math.min(365, Math.max(1, Number(q.get("days")) || 30));
  const limit = Math.min(1000, Math.max(1, Number(q.get("limit")) || 200));
  try {
    return Response.json(await moderationReport(days, limit), {
      headers: { "cache-control": "no-store" },
    });
  } catch (err) {
    console.error(err);
    return Response.json({ error: String(err).slice(0, 300) }, { status: 502 });
  }
}
