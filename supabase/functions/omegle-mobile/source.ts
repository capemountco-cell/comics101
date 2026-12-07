// omegle-mobile: the server for the native iOS app, deployed to the "fillsign" Supabase project.
//
// It serves the web app's own API handlers (src/server), bundled into index.js by
// `node scripts/build-mobile-function.mjs`, so the iOS app gets exactly the same Elena, photos,
// voice notes, calls, voicemails, coins and checkout as the web. Each endpoint matches the web's
// /api/<name>:
//
//   POST /functions/v1/omegle-mobile/chat        (streamed, like /api/chat)
//   POST /functions/v1/omegle-mobile/photo | photo-unlock | discover | personal | portrait | voicemail | call | wallet | checkout
//   POST /functions/v1/omegle-mobile?status=1    which secrets are set (names only) and the models
//
// The handlers run as if the request had reached the web app (same origin), so her reference
// photos load from the web app and Stripe sends buyers back to it. Secrets live in this project's
// Edge Function secrets: OMEGLE_OPENAI_KEY, WALLET_DB_URL, WALLET_DB_SERVICE_KEY, STRIPE_SECRET_KEY.
import { character } from "@/lib/character";
import { handleCall } from "@/server/call-endpoint";
import { handleChat } from "@/server/chat";
import { handleDiscover } from "@/server/discover-endpoint";
import { models } from "@/server/openai";
import { handlePersonal } from "@/server/personal-endpoint";
import { handlePhoto } from "@/server/photo-endpoint";
import { handlePhotoUnlock } from "@/server/photo-lock";
import { handlePortrait } from "@/server/portrait";
import { handleCheckout } from "@/server/stripe";
import { handleVoicemail } from "@/server/voicemail-endpoint";
import { handleWallet } from "@/server/wallet-endpoint";

declare const Deno: {
  env: { toObject(): Record<string, string>; get(k: string): string | undefined };
  serve(h: (req: Request) => Response | Promise<Response>): void;
};

/** The web app: her reference photos are served there and Stripe returns buyers there. */
export const WEB_ORIGIN = "https://omegle.omniiii.com";

type Handler = (request: Request) => Promise<Response> | Response;

export const ROUTES: Record<string, Handler> = {
  chat: handleChat,
  photo: handlePhoto,
  "photo-unlock": handlePhotoUnlock,
  personal: handlePersonal,
  portrait: handlePortrait,
  voicemail: handleVoicemail,
  call: handleCall,
  wallet: handleWallet,
  checkout: handleCheckout,
  discover: handleDiscover,
};

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-omegle-device",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "content-type": "application/json" },
  });
}

/** The endpoint a request is for: the last path segment after the function name. */
export function routeName(pathname: string): string | null {
  const parts = pathname.split("/").filter(Boolean);
  const at = parts.lastIndexOf("omegle-mobile");
  const name = at >= 0 ? parts[at + 1] : parts[parts.length - 1];
  return name && name !== "omegle-mobile" ? name : null;
}

/** Secret names this function needs and whether each is set (never the values). */
export function secretStatus(names: string[]): Record<string, boolean> {
  const has = (n: string) => names.includes(n);
  return {
    openai: has("OMEGLE_OPENAI_KEY") || has("OPENAI_API_KEY"),
    wallet: has("WALLET_DB_URL") && has("WALLET_DB_SERVICE_KEY"),
    stripe: has("STRIPE_SECRET_KEY"),
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  const url = new URL(req.url);
  const name = routeName(url.pathname);
  if (!name) {
    if (url.searchParams.get("status") === "1") {
      return json(200, {
        secrets: secretStatus(Object.keys(Deno.env.toObject())),
        chatModel: models.chat(),
        imageModel: models.image(),
        character: character.name,
        routes: Object.keys(ROUTES),
      });
    }
    return json(404, { error: "Not found" });
  }
  const handler = ROUTES[name];
  if (!handler) return json(404, { error: "Not found" });
  if (req.method !== "POST") return json(405, { error: "POST only" });

  // Hand the handler the request as the web app would have received it.
  const forwarded = new Request(`${WEB_ORIGIN}/api/${name}${url.search}`, {
    method: req.method,
    headers: req.headers,
    body: await req.arrayBuffer(),
  });
  try {
    const res = await handler(forwarded);
    const headers = new Headers(res.headers);
    for (const [k, v] of Object.entries(cors)) headers.set(k, v);
    return new Response(res.body, { status: res.status, headers });
  } catch (err) {
    console.error(err);
    return json(502, { error: "She can't reply right now. Try again in a minute." });
  }
});
