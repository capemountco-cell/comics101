import { describe, expect, it, vi } from "vitest";

// The function calls Deno.serve when it loads; give it a stand-in.
vi.stubGlobal("Deno", { serve: vi.fn(), env: { toObject: () => ({}), get: () => undefined } });

const { routeName, secretStatus, ROUTES, WEB_ORIGIN } =
  await import("../../supabase/functions/omegle-mobile/source");

describe("omegle-mobile", () => {
  it("finds the endpoint after the function name", () => {
    expect(routeName("/omegle-mobile/chat")).toBe("chat");
    expect(routeName("/functions/v1/omegle-mobile/photo")).toBe("photo");
    expect(routeName("/omegle-mobile")).toBeNull();
    expect(routeName("/omegle-mobile/")).toBeNull();
  });

  it("serves every web API endpoint the app needs", () => {
    expect(Object.keys(ROUTES).sort()).toEqual(
      [
        "call",
        "chat",
        "checkout",
        "personal",
        "photo",
        "photo-unlock",
        "discover",
        "portrait",
        "voicemail",
        "wallet",
      ].sort(),
    );
    expect(WEB_ORIGIN).toBe("https://omegle.omniiii.com");
  });

  it("reports which secrets are set by name only", () => {
    expect(secretStatus(["OMEGLE_OPENAI_KEY", "WALLET_DB_URL"])).toEqual({
      openai: true,
      wallet: false,
      stripe: false,
    });
    expect(
      secretStatus([
        "OPENAI_API_KEY",
        "WALLET_DB_URL",
        "WALLET_DB_SERVICE_KEY",
        "STRIPE_SECRET_KEY",
      ]),
    ).toEqual({ openai: true, wallet: true, stripe: true });
  });
});
