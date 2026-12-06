// Coins: what things cost and the packs people can buy. Shared by the server (which charges)
// and the browser (which shows prices). Change prices here.

export const COIN_PRICES = {
  /** Each photo she sends. */
  photo: 5,
  /** Each "Create her new look" (two portraits). */
  look: 10,
  /** Each message after the free ones for the day. */
  message: 1,
  /** Personal photo: her holding a handwritten note with your name, in a scene you pick. */
  personalQuick: 20,
  /** Personal photo plus a voice note saying your name and your message. */
  personalFull: 40,
  /** Live voice calls, per started minute. */
  callPerMinute: 10,
  /** Listening to one of her voicemails (the first time; replays are free). */
  voicemail: 5,
} as const;

/** Voice calls are free while in preview: the meter shows what they would cost. */
export const CALLS_FREE = true;

/** Coins for a call of `seconds`: every started minute counts, from the first second. */
export const callCost = (seconds: number, perMinute: number = COIN_PRICES.callPerMinute) =>
  seconds > 0 ? Math.ceil(seconds / 60) * perMinute : 0;

/** Messages a day that cost nothing. */
export const FREE_MESSAGES_PER_DAY = 20;

/**
 * Photos a day made for someone without the coins, sent blurred until paid. Each one costs an
 * image generation, so this stays small; past it, the wallet opens and no photo is made.
 */
export const LOCKED_PHOTOS_PER_DAY = 1;

/** Coins every new wallet starts with, so people can try photos before paying. */
export const STARTER_COINS = 30;

export type CoinPack = {
  id: "starter" | "popular" | "best";
  name: string;
  coins: number;
  cents: number;
  badge?: string;
};

export const COIN_PACKS: CoinPack[] = [
  { id: "starter", name: "Starter", coins: 25, cents: 99 },
  { id: "popular", name: "Popular", coins: 150, cents: 499, badge: "Most popular" },
  { id: "best", name: "Best Value", coins: 400, cents: 999, badge: "Best value" },
];

export const findPack = (id: unknown) => COIN_PACKS.find((p) => p.id === id) ?? null;

export const formatPrice = (cents: number) => `$${(cents / 100).toFixed(2)}`;

/** A wallet id as the browser keeps it: a UUID, nothing else accepted. */
export const isWalletId = (v: unknown): v is string =>
  typeof v === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

/** Shown to people when OpenAI itself is out of credits: not something they can pay to fix. */
export const SERVICE_UNAVAILABLE = "She's unavailable right now. Try again in a little while.";
