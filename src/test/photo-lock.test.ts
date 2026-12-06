import { encode } from "jpeg-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

const spend = vi.fn();
const refund = vi.fn();
vi.mock("@/server/wallet", () => ({
  coinsEnabled: () => true,
  spend: (...a: unknown[]) => spend(...a),
  refund: (...a: unknown[]) => refund(...a),
  needCoinsResponse: (cost: number, balance: number | null) =>
    Response.json({ error: "need_coins", cost, balance }, { status: 402 }),
}));

const { handlePhotoUnlock, lockPhoto, openLockedPhoto, pixelate, PREVIEW_W, PREVIEW_H } =
  await import("@/server/photo-lock");

const WALLET = "11111111-2222-3333-4444-555555555555";
const OTHER = "99999999-2222-3333-4444-555555555555";

/** A 90×140 JPEG, top half red, bottom half blue. */
function jpeg(): Uint8Array {
  const w = 90;
  const h = 140;
  const data = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      data[i] = y < h / 2 ? 230 : 10;
      data[i + 2] = y < h / 2 ? 10 : 230;
      data[i + 3] = 255;
    }
  return new Uint8Array(encode({ data, width: w, height: h }, 90).data);
}

const unlock = (body: unknown) =>
  handlePhotoUnlock(
    new Request("http://x/api/photo-unlock", { method: "POST", body: JSON.stringify(body) }),
  );

beforeEach(() => {
  process.env["WALLET_DB_SERVICE_KEY"] = "test-service-key";
  spend.mockReset();
  refund.mockReset();
});

describe("locked photos", () => {
  it("previews only a few pixels, keeping the colours", () => {
    const px = pixelate(jpeg())!;
    expect(px.length).toBe(PREVIEW_W * PREVIEW_H * 3);
    expect(px[0]).toBeGreaterThan(180); // top-left is red
    expect(px[px.length - 1]).toBeGreaterThan(180); // bottom-right is blue
  });

  it("opens only for the same wallet and price", async () => {
    const photo = jpeg();
    const locked = await lockPhoto(photo, WALLET, 5);
    expect(locked.preview).not.toBe("");
    expect(await openLockedPhoto(locked.token, WALLET, 5)).toEqual(photo);
    expect(await openLockedPhoto(locked.token, OTHER, 5)).toBeNull();
    expect(await openLockedPhoto(locked.token, WALLET, 1)).toBeNull();
    expect(await openLockedPhoto("garbage", WALLET, 5)).toBeNull();
  });

  it("charges the coins and returns the photo", async () => {
    const photo = jpeg();
    const { token } = await lockPhoto(photo, WALLET, 5);
    spend.mockResolvedValue({ ok: true, balance: 20 });
    const res = await unlock({ walletId: WALLET, token, cost: 5 });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { base64: string; balance: number };
    expect(spend).toHaveBeenCalledWith(WALLET, 5);
    expect(Buffer.from(body.base64, "base64")).toEqual(Buffer.from(photo));
    expect(body.balance).toBe(20);
  });

  it("asks for coins when short, and never charges for a bad token", async () => {
    const { token } = await lockPhoto(jpeg(), WALLET, 5);
    spend.mockResolvedValue({ ok: false, balance: 2 });
    expect((await unlock({ walletId: WALLET, token, cost: 5 })).status).toBe(402);

    spend.mockReset();
    expect((await unlock({ walletId: WALLET, token, cost: 1 })).status).toBe(400);
    expect((await unlock({ walletId: OTHER, token, cost: 5 })).status).toBe(400);
    expect(spend).not.toHaveBeenCalled();
  });
});
