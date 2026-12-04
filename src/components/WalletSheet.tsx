// "Your wallet": coin balance and packs to buy, opened from the menu or when something costs
// more coins than she has left. Purchases go through Stripe Checkout.
import { Coins, Sparkles } from "lucide-react";
import { useState } from "react";

import { GlassSheet } from "@/components/GlassSheet";
import { formatPrice } from "@/lib/coins";
import { buyPack, closeWalletSheet, useWallet } from "@/lib/wallet-client";

const GOLD = "#e9c46a";

function CoinBadge({ size = "size-14" }: { size?: string }) {
  return (
    <span
      aria-hidden
      className={`grid ${size} shrink-0 place-items-center rounded-2xl border border-[#5c4f25] bg-[#25210f]`}
    >
      <Coins className="size-6" style={{ color: GOLD }} strokeWidth={1.9} />
    </span>
  );
}

export function WalletSheet({ name }: { name: string }) {
  const w = useWallet();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!w.enabled) return null;

  const why = w.open?.reason;
  const subtitle =
    why === "photo"
      ? `You need ${w.open?.cost ?? w.prices.photo} coins for ${name}'s photo. It'll send as soon as you top up.`
      : why === "voicemailMore"
        ? `Top up and ${name} will leave you 2 more voicemails.`
        : why === "voicemail"
          ? `Listening to ${name}'s voicemail costs ${w.open?.cost ?? w.prices.voicemail} coins. Top up, then tap it again.`
          : why === "personal"
            ? `Your personal ${name} photo costs ${w.open?.cost ?? w.prices.personalQuick} coins. Top up, then tap Order again.`
            : why === "look"
              ? `Creating her new look costs ${w.open?.cost ?? w.prices.look} coins.`
              : why === "message"
                ? `You've used today's ${w.freeMessagesPerDay} free messages. Each message after that is ${w.prices.message} coin.`
                : `Coins pay for her photos (${w.prices.photo} each), new looks (${w.prices.look}) and messages after your ${w.freeMessagesPerDay} free ones each day.`;

  async function buy(id: Parameters<typeof buyPack>[0]) {
    setError(null);
    setBusy(id);
    const err = await buyPack(id);
    if (err) {
      setError(err);
      setBusy(null);
    }
  }

  return (
    <GlassSheet open={!!w.open} onClose={closeWalletSheet} labelledBy="wallet-title">
      <div className="flex items-center gap-4 pr-12">
        <CoinBadge />
        <div className="flex min-w-0 flex-col gap-1">
          <h2 id="wallet-title" className="text-2xl font-extrabold tracking-tight">
            {why && why !== "browse" ? "Get more coins" : "Your wallet"}
          </h2>
          <p className="text-sm leading-snug text-white/65">{subtitle}</p>
        </div>
      </div>

      <div className="flex items-center justify-between rounded-[22px] border border-white/10 bg-white/[0.03] px-5 py-5">
        <span className="text-xs font-semibold tracking-[0.3em] text-white/55">BALANCE</span>
        <span className="flex items-baseline gap-2">
          <span className="text-4xl font-extrabold">{w.balance}</span>
          <span className="text-lg text-white/65">coins</span>
        </span>
      </div>

      {w.payments ? (
        <ul className="flex flex-col gap-2.5">
          {w.packs.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                disabled={!!busy}
                onClick={() => void buy(p.id)}
                className="flex w-full items-center gap-4 rounded-[22px] border border-white/10 bg-white/[0.03] p-3.5 text-left transition hover:bg-white/[0.07] active:scale-[0.99] disabled:opacity-60"
              >
                <CoinBadge />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="text-lg font-bold">{p.name}</span>
                    {p.badge && (
                      <span className="flex items-center gap-1 rounded-full border border-white/15 bg-white/[0.06] px-2 py-0.5 text-[10px] font-bold tracking-[0.18em] text-white/80">
                        <Sparkles className="size-3" /> {p.badge.toUpperCase()}
                      </span>
                    )}
                  </span>
                  <span className="text-[15px] text-white/65">{p.coins} coins</span>
                </span>
                <span className="flex flex-col items-end">
                  <span className="text-lg font-bold">
                    {busy === p.id ? "…" : formatPrice(p.cents)}
                  </span>
                  <span className="text-xs text-white/50">one-time</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-[22px] border border-white/10 bg-white/[0.03] p-4 text-sm text-white/65">
          Buying coins isn&apos;t available yet. Check back soon.
        </p>
      )}

      {error && (
        <p role="alert" className="text-center text-sm text-red-300">
          {error}
        </p>
      )}
      <p className="text-center text-xs text-white/50">
        Secure checkout by Stripe. Coins never expire.
      </p>
    </GlassSheet>
  );
}
