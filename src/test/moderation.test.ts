import { Blob as NodeBlob } from "node:buffer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const calls: { url: string; body: Record<string, unknown> }[] = [];

function mockFetch(flaggedFor: (b64: string) => boolean | "error") {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body)) as Record<string, unknown>;
      calls.push({ url, body });
      if (url.endsWith("/moderations")) {
        const input = body["input"] as { image_url: { url: string } }[];
        const verdict = flaggedFor(input[0]!.image_url.url);
        if (verdict === "error") return new Response("down", { status: 500 });
        return Response.json({
          results: [
            {
              flagged: verdict,
              categories: { sexual: verdict, violence: false },
              category_scores: { sexual: verdict ? 0.97 : 0.01, violence: 0.001 },
            },
          ],
        });
      }
      return Response.json(1);
    }),
  );
}

const img = (n: number) =>
  new NodeBlob([new Uint8Array([0xff, 0xd8, 0xff, n])], { type: "image/jpeg" }) as unknown as Blob;

beforeEach(() => {
  calls.length = 0;
  vi.resetModules();
  process.env["OMEGLE_OPENAI_KEY"] = "test-key";
  process.env["WALLET_DB_URL"] = "https://db.example.co";
  process.env["WALLET_DB_SERVICE_KEY"] = "service";
  process.env["MODERATION_ADMIN_TOKEN"] = "0123456789abcdef-token";
});
afterEach(() => vi.unstubAllGlobals());

describe("upload moderation", () => {
  it("drops flagged reference photos and logs every check", async () => {
    // Bytes ending in 2 are "flagged".
    mockFetch((url) => atob(url.split(",")[1]!).charCodeAt(3) === 2);
    const { screenReferences } = await import("@/server/moderation");
    const kept = await screenReferences([img(1), img(2), img(3)], "photo", null);
    expect(kept).toHaveLength(2);
    const logs = calls.filter((c) => c.url.endsWith("/rpc/omegle_log_moderation"));
    expect(logs).toHaveLength(3);
    const blocked = logs.find((l) => l.body["p_blocked"]);
    expect(blocked?.body["p_categories"]).toEqual(["sexual"]);
    expect(blocked?.body["p_source"]).toBe("photo");
  });

  it("fails closed when the moderation call errors", async () => {
    mockFetch(() => "error");
    const { screenReferences } = await import("@/server/moderation");
    expect(await screenReferences([img(9)], "upload", null)).toBeNull();
    const log = calls.find((c) => c.url.endsWith("/rpc/omegle_log_moderation"));
    expect(log?.body["p_blocked"]).toBe(true);
    expect(String(log?.body["p_error"])).toContain("500");
  });

  it("caches by image hash", async () => {
    mockFetch(() => false);
    const { screenReferences } = await import("@/server/moderation");
    await screenReferences([img(4)], "photo", null);
    await screenReferences([img(4)], "photo", null);
    expect(calls.filter((c) => c.url.endsWith("/moderations"))).toHaveLength(1);
  });

  it("requires the admin token for the report", async () => {
    const { isAdmin } = await import("@/server/moderation");
    const req = (t?: string) =>
      new Request(
        "https://x/api/moderation-report",
        t ? { headers: { authorization: `Bearer ${t}` } } : {},
      );
    expect(isAdmin(req())).toBe(false);
    expect(isAdmin(req("wrong"))).toBe(false);
    expect(isAdmin(req("0123456789abcdef-token"))).toBe(true);
  });
});
