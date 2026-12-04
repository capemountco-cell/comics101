import { describe, expect, it } from "vitest";

import { COIN_PRICES, callCost } from "@/lib/coins";

describe("call cost", () => {
  it("charges every started minute", () => {
    const r = COIN_PRICES.callPerMinute;
    expect(callCost(0)).toBe(0);
    expect(callCost(1)).toBe(r);
    expect(callCost(60)).toBe(r);
    expect(callCost(61)).toBe(2 * r);
    expect(callCost(134, 3)).toBe(9);
  });
});
