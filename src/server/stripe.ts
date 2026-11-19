// Coin purchases through Stripe Checkout, using Stripe's REST API directly (no SDK).
// Needs the STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET secrets set in Lovable.
import { findPack, isWalletId } from "@/lib/coins";

import { env } from "./openai";
import { coinsEnabled, creditPurchase } from "./wallet";

// STRIPE_API_BASE only points tests at a fake Stripe.
const STRIPE = env("STRIPE_API_BASE") || "https://api.stripe.com/v1";

export const paymentsEnabled = () => coinsEnabled() && !!env("STRIPE_SECRET_KEY");

async function stripe<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${STRIPE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${env("STRIPE_SECRET_KEY")}`,
      "content-type": "application/x-www-form-urlencoded",
      ...init.headers,
    },
  });
  const body = (await res.json()) as T & { error?: { message?: string } };
  if (!res.ok) throw new Error(`Stripe ${path} failed (${res.status}): ${body.error?.message}`);
  return body;
}

type Session = {
  id: string;
  url?: string;
  payment_status?: string;
  amount_total?: number;
  metadata?: Record<string, string>;
};

/** POST /api/checkout {walletId, pack}: starts a Stripe Checkout for a coin pack. */
export async function handleCheckout(request: Request): Promise<Response> {
  if (!paymentsEnabled())
    return Response.json({ error: "Payments aren't set up yet." }, { status: 503 });
  let raw: { walletId?: unknown; pack?: unknown };
  try {
    raw = (await request.json()) as typeof raw;
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const pack = findPack(raw.pack);
  if (!pack || !isWalletId(raw.walletId))
    return Response.json({ error: "Unknown pack or wallet." }, { status: 400 });

  const origin = new URL(request.url).origin;
  const form = new URLSearchParams({
    mode: "payment",
    success_url: `${origin}/chat?paid={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/chat`,
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": "usd",
    "line_items[0][price_data][unit_amount]": String(pack.cents),
    "line_items[0][price_data][product_data][name]": `${pack.coins} coins`,
    "metadata[wallet_id]": raw.walletId,
    "metadata[coins]": String(pack.coins),
    "metadata[pack]": pack.id,
    client_reference_id: raw.walletId,
  });
  try {
    const session = await stripe<Session>("/checkout/sessions", { method: "POST", body: form });
    return Response.json({ url: session.url });
  } catch (err) {
    console.error(err);
    return Response.json({ error: "Checkout couldn't start. Try again." }, { status: 502 });
  }
}

/** Credits a paid session's coins (safe to call more than once). */
async function creditSession(session: Session): Promise<number | null> {
  const walletId = session.metadata?.["wallet_id"];
  const coins = Number(session.metadata?.["coins"]);
  if (session.payment_status !== "paid" || !isWalletId(walletId) || !(coins > 0)) return null;
  return creditPurchase(session.id, walletId, coins, session.amount_total ?? 0);
}

/**
 * Confirms a checkout the browser came back from (`/chat?paid=<session id>`), so coins
 * arrive even if the webhook is slow. Returns the new balance and the pack's coins, or null
 * if not paid.
 */
export async function confirmCheckout(
  sessionId: string,
  walletId: string,
): Promise<{ balance: number; coins: number } | null> {
  if (!paymentsEnabled() || !/^cs_[A-Za-z0-9_]+$/.test(sessionId)) return null;
  const session = await stripe<Session>(`/checkout/sessions/${sessionId}`);
  if (session.metadata?.["wallet_id"] !== walletId) return null;
  const balance = await creditSession(session);
  return balance === null ? null : { balance, coins: Number(session.metadata?.["coins"]) };
}

const hex = (buf: ArrayBuffer) =>
  [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

/** Checks Stripe's signature header (HMAC-SHA256 of "<timestamp>.<body>"). */
export async function verifyStripeSignature(
  body: string,
  header: string | null,
  secret: string,
  now = Date.now(),
): Promise<boolean> {
  if (!header) return false;
  const parts = Object.fromEntries(
    header.split(",").map((p) => p.split("=") as [string, string]),
  ) as Record<string, string>;
  const signatures = header
    .split(",")
    .filter((p) => p.startsWith("v1="))
    .map((p) => p.slice(3));
  const t = parts["t"];
  if (!t || !signatures.length || Math.abs(now / 1000 - Number(t)) > 300) return false;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const expected = hex(
    await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${t}.${body}`)),
  );
  return signatures.some((s) => s.length === expected.length && timingSafeEqual(s, expected));
}

function timingSafeEqual(a: string, b: string): boolean {
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** POST /api/stripe-webhook: Stripe tells us a checkout was paid. */
export async function handleStripeWebhook(request: Request): Promise<Response> {
  const secret = env("STRIPE_WEBHOOK_SECRET");
  if (!secret || !coinsEnabled()) return new Response("Not configured", { status: 503 });
  const body = await request.text();
  if (!(await verifyStripeSignature(body, request.headers.get("stripe-signature"), secret)))
    return new Response("Bad signature", { status: 400 });
  const event = JSON.parse(body) as { type?: string; data?: { object?: Session } };
  if (
    (event.type === "checkout.session.completed" ||
      event.type === "checkout.session.async_payment_succeeded") &&
    event.data?.object
  ) {
    try {
      await creditSession(event.data.object);
    } catch (err) {
      console.error(err);
      return new Response("Retry later", { status: 500 });
    }
  }
  return new Response("ok");
}
