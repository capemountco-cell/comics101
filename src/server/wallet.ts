// Coin wallets, kept in the owner's Supabase project (tables in the private `omegle` schema)
// and changed only through the database functions omegle_create_wallet, omegle_wallet_balance,
// omegle_spend_coins, omegle_refund_coins, omegle_use_message and omegle_credit_purchase,
// called with the service role from the server. Until WALLET_DB_URL and
// WALLET_DB_SERVICE_KEY are set, coins are switched off and everything stays free.
// (Lovable reserves the SUPABASE_ prefix for its own secrets, hence these names.)
import { COIN_PRICES, FREE_MESSAGES_PER_DAY, isWalletId, STARTER_COINS } from "@/lib/coins";

import { env } from "./openai";

const url = () => env("WALLET_DB_URL")?.replace(/\/+$/, "");
const serviceKey = () => env("WALLET_DB_SERVICE_KEY");

/** Coins are charged only once the database is connected. */
export const coinsEnabled = () => !!(url() && serviceKey());

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  // The functions are prefixed so they sit alongside other apps' in a shared project.
  const res = await fetch(`${url()}/rest/v1/rpc/omegle_${fn}`, {
    method: "POST",
    headers: {
      apikey: serviceKey() ?? "",
      Authorization: `Bearer ${serviceKey()}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(args),
  });
  if (!res.ok) throw new Error(`Wallet ${fn} failed (${res.status}): ${await res.text()}`);
  return (await res.json()) as T;
}

/** The wallet's balance, creating a wallet (with starter coins) when the id is unknown. */
export async function openWallet(id: unknown): Promise<{ walletId: string; balance: number }> {
  if (isWalletId(id)) {
    const balance = await rpc<number | null>("wallet_balance", { p_wallet: id });
    if (typeof balance === "number") return { walletId: id, balance };
  }
  const walletId = await rpc<string>("create_wallet", { p_starter: STARTER_COINS });
  return { walletId, balance: STARTER_COINS };
}

export type Charge = { ok: true; balance: number } | { ok: false; balance: number | null };

/** Takes coins, or reports there weren't enough. */
export async function spend(id: unknown, amount: number): Promise<Charge> {
  if (!isWalletId(id)) return { ok: false, balance: null };
  const balance = await rpc<number>("spend_coins", { p_wallet: id, p_amount: amount });
  return balance >= 0 ? { ok: true, balance } : { ok: false, balance: await balanceOf(id) };
}

export async function refund(id: string, amount: number): Promise<void> {
  await rpc<number>("refund_coins", { p_wallet: id, p_amount: amount }).catch((err) =>
    console.error(err),
  );
}

async function balanceOf(id: string): Promise<number | null> {
  return rpc<number | null>("wallet_balance", { p_wallet: id }).catch(() => null);
}

/** Uses one of today's free messages, or charges for the message. */
export async function chargeMessage(
  id: unknown,
): Promise<{ ok: boolean; balance: number | null; freeLeft: number; charged: number }> {
  if (!isWalletId(id)) return { ok: false, balance: null, freeLeft: 0, charged: 0 };
  const r = await rpc<{
    ok: boolean;
    balance: number | null;
    free_left?: number;
    charged?: number;
  }>("use_message", {
    p_wallet: id,
    p_free_per_day: FREE_MESSAGES_PER_DAY,
    p_cost: COIN_PRICES.message,
  });
  return { ok: r.ok, balance: r.balance, freeLeft: r.free_left ?? 0, charged: r.charged ?? 0 };
}

/** Takes one of today's locked (blurred, unpaid) photos; false when none are left. */
export async function takeLockedPhoto(id: string, perDay: number): Promise<boolean> {
  return (await rpc<boolean>("use_locked_photo", { p_wallet: id, p_per_day: perDay })) === true;
}

/** Gives a locked photo back when none came out (e.g. the model refused). */
export async function returnLockedPhoto(id: string): Promise<void> {
  await rpc<null>("return_locked_photo", { p_wallet: id }).catch((err) => console.error(err));
}

/** Takes one of today's free Discover uses (card, photo or hello) for a wallet or IP key. */
export async function takeDiscover(key: string, kind: string, perDay: number): Promise<boolean> {
  return (
    (await rpc<boolean>("take_discover", { p_key: key, p_kind: kind, p_per_day: perDay })) === true
  );
}

/** Gives a Discover use back when nothing came out. */
export async function returnDiscover(key: string, kind: string): Promise<void> {
  await rpc<null>("return_discover", { p_key: key, p_kind: kind }).catch((err) =>
    console.error(err),
  );
}

/** Adds a paid pack's coins once (repeat calls for the same checkout do nothing). */
export async function creditPurchase(
  sessionId: string,
  walletId: string,
  coins: number,
  amountCents: number,
): Promise<number> {
  return rpc<number>("credit_purchase", {
    p_session: sessionId,
    p_wallet: walletId,
    p_coins: coins,
    p_amount_cents: amountCents,
  });
}

/** The response sent when someone needs more coins; the browser opens the wallet. */
export function needCoinsResponse(cost: number, balance: number | null): Response {
  return Response.json({ error: "need_coins", cost, balance }, { status: 402 });
}
