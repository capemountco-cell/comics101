// The coin wallet in the browser: one shared store, so the chat, Customize her and the wallet
// sheet all show the same balance. The server holds the real balance and does all charging.
import { useSyncExternalStore } from "react";

import type { CoinPack } from "./coins";
import { loadWalletId, saveWalletId } from "./device";

export type WalletState = {
  /** Coins are switched on (the server's database is connected). */
  enabled: boolean;
  /** Buying coins works (Stripe is set up). */
  payments: boolean;
  walletId: string | null;
  balance: number;
  packs: CoinPack[];
  prices: {
    photo: number;
    look: number;
    message: number;
    personalQuick: number;
    personalFull: number;
    callPerMinute: number;
    voicemail: number;
  };
  freeMessagesPerDay: number;
  /** The wallet sheet is open, and why. */
  open: null | {
    reason: "browse" | "photo" | "look" | "message" | "personal" | "voicemail" | "voicemailMore";
    cost?: number;
  };
  /** Coins just added by a purchase, for a thank-you note. */
  justAdded: number;
};

let state: WalletState = {
  enabled: false,
  payments: false,
  walletId: null,
  balance: 0,
  packs: [],
  prices: {
    photo: 0,
    look: 0,
    message: 0,
    personalQuick: 0,
    personalFull: 0,
    callPerMinute: 0,
    voicemail: 0,
  },
  freeMessagesPerDay: 0,
  open: null,
  justAdded: 0,
};
const listeners = new Set<() => void>();

function set(patch: Partial<WalletState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

export const useWallet = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => state,
  );

export const walletId = () => state.walletId;

/**
 * Loads (or creates) this device's wallet. `paid` is a Stripe checkout id the browser just
 * returned with, so its coins are added right away.
 */
export async function refreshWallet(paid?: string): Promise<void> {
  try {
    const res = await fetch("/api/wallet", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ walletId: state.walletId ?? (await loadWalletId()), paid }),
    });
    const w = (await res.json()) as Partial<WalletState> & {
      enabled?: boolean;
      added?: number;
    };
    if (!w.enabled || !w.walletId) {
      set({ enabled: false });
      return;
    }
    if (w.walletId !== (await loadWalletId())) await saveWalletId(w.walletId);
    set({
      enabled: true,
      payments: !!w.payments,
      walletId: w.walletId,
      balance: w.balance ?? 0,
      packs: w.packs ?? [],
      prices: w.prices ?? state.prices,
      freeMessagesPerDay: w.freeMessagesPerDay ?? 0,
      ...(w.added ? { justAdded: w.added, open: null } : {}),
    });
  } catch {
    // Offline or the wallet is down: keep what we have.
  }
}

export const openWalletSheet = (
  reason: NonNullable<WalletState["open"]>["reason"],
  cost?: number,
) => set({ open: { reason, ...(cost ? { cost } : {}) } });
export const closeWalletSheet = () => set({ open: null });
export const clearJustAdded = () => set({ justAdded: 0 });

/** Sends the person to Stripe Checkout for a pack. */
export async function buyPack(pack: CoinPack["id"]): Promise<string | null> {
  try {
    const res = await fetch("/api/checkout", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ walletId: state.walletId, pack }),
    });
    const body = (await res.json()) as { url?: string; error?: string };
    if (body.url) {
      window.location.href = body.url;
      return null;
    }
    return body.error ?? "Checkout couldn't start. Try again.";
  } catch {
    return "Checkout couldn't start. Try again.";
  }
}

/** Reads a 402 "need_coins" reply; opens the wallet and returns true if it was one. */
export async function handleNeedCoins(
  res: Response,
  reason: "photo" | "look" | "message",
): Promise<boolean> {
  if (res.status !== 402) return false;
  const body = (await res
    .clone()
    .json()
    .catch(() => ({}))) as { error?: string; cost?: number; balance?: number | null };
  if (body.error !== "need_coins") return false;
  if (typeof body.balance === "number") set({ balance: body.balance });
  openWalletSheet(reason, body.cost);
  return true;
}

export const setBalance = (balance: number | null) => {
  if (typeof balance === "number") set({ balance });
};
