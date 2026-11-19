// POST /api/wallet {walletId?, paid?}: the browser's coin balance. Creates a wallet with
// starter coins the first time, and confirms a Stripe checkout the browser just returned from.
import { COIN_PACKS, COIN_PRICES, FREE_MESSAGES_PER_DAY } from "@/lib/coins";

import { confirmCheckout, paymentsEnabled } from "./stripe";
import { coinsEnabled, openWallet } from "./wallet";

export async function handleWallet(request: Request): Promise<Response> {
  if (!coinsEnabled()) return Response.json({ enabled: false });
  let raw: { walletId?: unknown; paid?: unknown };
  try {
    raw = (await request.json()) as typeof raw;
  } catch {
    raw = {};
  }
  try {
    const wallet = await openWallet(raw.walletId);
    let balance = wallet.balance;
    let added = 0;
    if (typeof raw.paid === "string") {
      const after = await confirmCheckout(raw.paid, wallet.walletId).catch((err) => {
        console.error(err);
        return null;
      });
      if (after) {
        balance = after.balance;
        added = after.coins;
      }
    }
    return Response.json({
      enabled: true,
      payments: paymentsEnabled(),
      walletId: wallet.walletId,
      balance,
      added,
      prices: COIN_PRICES,
      freeMessagesPerDay: FREE_MESSAGES_PER_DAY,
      packs: COIN_PACKS,
    });
  } catch (err) {
    console.error(err);
    return Response.json({ enabled: false });
  }
}
