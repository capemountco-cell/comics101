# Omegle: adult-themed AI companion chat (18+)

The companion is called Elena.

A live chat with a fictional adult character who texts naturally, remembers you across
conversations, and sends flirty photos of herself on request.

- **No sign-up or login.** One tap on "I'm 18+ · Start chatting" and you're in. Returning visitors
  go straight to the chat.
- **Optional pattern-locked chats.** From the lock icon, visitors can draw a pattern on a 5x5 grid.
  Each pattern keeps its own chat history, encrypted with a key made from the pattern.
- **Everything is saved on the visitor's device**: messages, photos, memories and the
  conversation summary live in the browser (IndexedDB). The server stores nothing.
- **Your own OpenAI API key** powers the chat, memory and photos. It stays on the server.

## Set up

1. Add `OMEGLE_OPENAI_KEY` (this project's own OpenAI key; `OPENAI_API_KEY` works as a fallback) in Lovable under **Project Settings > Secrets** (or copy `.env.example`
   to `.env` for local development).
2. `npm install` then `npm run dev`.

That's it: no database to set up.

## Change the character

Edit [`src/lib/character.ts`](src/lib/character.ts): name, look (used for every photo), personality,
backstory and texting style. The age must stay 21 or older.

Her pictures live in `public/elena/` (served publicly, so anyone can open them):

- `collage/01.jpg`–`12.jpg`: the tilted photo grid on the landing page, left to right, row by row.
- `ref/3.jpg`, `ref/4.jpg`: clothed head-and-shoulders portraits sent to OpenAI with every photo
  request (image edits), so the photos she sends keep the same face. Keep them neutral: suggestive
  references make the image filter refuse everyday requests. If that request fails for any
  reason other than a content refusal, the app falls back to her written description.

Use only AI-generated images of adults that you have the rights to, never photos of real people.

## Customize her

Tap her name and photo at the top of the chat to open **Customize her**: name, age (21+ only),
ethnicity, eye colour, hair style and colour, body type, bust, butt, personality and relationship.
Every option is a fixed choice (`src/lib/persona.ts`), validated on the server.

Changing her look creates two new head-to-chest reference portraits (`POST /api/portrait`), starting
from her current ones so small changes keep her face. You can **Try again** or **Use this look**.
The look and portraits are saved per chat on the device, and every photo she sends then uses them as
references. **Reset to the original** goes back to the default.

## How it works

- **Main chat**: opens automatically with no pattern. Its key is random and stored on the device
  twice (localStorage and a separate IndexedDB database), so one being cleared doesn't lose the
  history. If saved messages ever can't be opened, the app says so and offers "Restore a backup"
  or "Start a new chat"; it never silently starts over. Chats are only deleted with the
  **Delete this chat** button (trash icon).
- **Pattern-locked chats** (optional; `src/lib/pattern.ts`, `src/lib/vault.ts`, `src/components/PatternLock.tsx`):
  - A pattern must connect at least 4 dots. Dots crossed on a straight line are added automatically.
  - The pattern is run through PBKDF2 (310,000 rounds, with a random per-device salt). The result
    gives an AES-GCM encryption key and the id of that chat's database.
  - A pattern the device hasn't seen asks to be drawn twice, then starts a new chat. There is no
    "wrong pattern" message: an unknown pattern simply offers to start a new chat. (Someone
    inspecting the browser's storage could count the chats, but not open them.)
  - The open chat survives reloads in the same tab (its key is kept in sessionStorage for that tab).
    Closing the tab or tapping the lock icon locks it and returns to the main chat.
  - **A forgotten pattern can't be recovered.** Nothing on the device or server can open that chat.
- **Device storage** (`src/lib/device.ts`): the 18+ confirmation is in `localStorage`. Each chat is its own
  IndexedDB database with encrypted messages, photos, memories, summary and name. From the memory
  sheet (brain icon) people can:
  - delete individual memories,
  - **Back up** the chat to a file and **Restore** it into a chat on another device or browser
    (the backup file itself is not encrypted, so keep it private),
  - **Erase** the open chat.
- **Chat** (`src/server/chat.ts`):
  - With each message the browser sends the last 30 messages, its memories and its summary to
    `POST /api/chat`.
  - The server builds her prompt and streams the reply back live.
  - After the reply it sends back any new memories and an updated summary for the browser to save.
- **Memory**: a smaller model pulls durable facts about the user from each exchange. Once 20+ older
  messages pile up beyond the recent 30, they're folded into a diary-style summary so long chats
  keep their context.
- **Photos** (`src/server/photos.ts`): she calls a `send_photo` tool with a scene, outfit and pose,
  always in the same reply when asked. If she wrote nothing herself, a short teaser line goes first.
  A repeated outfit is swapped for a different one, and each photo gets a random camera angle and
  light. The server then tries in rounds (tuned against the live API, Nov 2026); attempts in a round
  run in parallel and the one closest to the request wins:
  1. main model (`OPENAI_IMAGE_MODEL`, `gpt-image-2.6-sunburst`) + her head-to-chest reference photos;
  2. second model (`OPENAI_IMAGE_FALLBACK_MODEL`, `gpt-image-2`) with the full outfit, **face hidden**;
     the same model with lighter lingerie (no garters, stockings or see-through pieces), face hidden;
     and the main model + references with the request rewritten to pass the filter (keeping props and
     costume colours);
  3. toned-down versions of both models (the second model's still face hidden).

  The second model can't use her reference photos, so its photos never show her face (phone over
  the face in a mirror selfie, cropped below the eyes, or face turned away); her hair, hoops, fish
  necklace and figure stay visible. If every attempt fails she writes a fresh in-character line.
  A photo interrupted by leaving the app or a dropped connection is finished automatically via
  `POST /api/photo` when the app is opened again.

- **Diagnosing photos**: open `/api/image-check` on your site. It runs the whole chain once with a
  simple request and shows OpenAI's answer at each step (for example "organization must be
  verified" or a safety refusal). Limited to 3 calls per 10 minutes.

### Things to know

- **Clearing browser data erases her memory.** The app asks the browser to keep its storage
  persistent, and people can make a backup file from the memory sheet.
- **Protect your key from abuse.** With no accounts, anyone who finds the site can use it, and every
  message costs you OpenAI credits. The server has a basic per-visitor limit (20 messages a minute),
  but it only lives in one server instance's memory. Add a rate-limiting rule at your host (e.g. a
  Cloudflare rate limiting rule on `/api/chat`) and set a monthly spend limit in your OpenAI account.
- **Content limits.** OpenAI's image models allow lingerie, swimwear and suggestive shots but refuse
  nudity. The app also blocks photo requests that hint at minors and always describes her as an
  adult. To use a different image provider, replace `generateImage` in `src/server/openai.ts`.
- **Age check.** It's a single self-declared "I'm 18+" tap, remembered on the device. Many places now
  require real age verification for adult content; add a verification provider before launching
  publicly in those regions.

## Personal photos and voice notes

"Personal photo & voice note" (above the message box, and in the ⋯ menu) is a paid order:

- **Quick** (`COIN_PRICES.personalQuick`, 20 coins): she holds up a handwritten card reading
  "For <name> ♡" in a scene the customer picks (six presets or their own idea).
- **Full** (`personalFull`, 40 coins): the photo plus a voice note. She says their name and their
  message in her own words (rewritten to stay non-explicit), spoken with OpenAI text-to-speech.

No customer photos are used, only her own reference portraits. `/api/personal` cleans the name
(letters only), blocks minor-related terms, runs customer text through OpenAI moderation, charges up
front, and refunds everything if the photo fails, or the voice part if only the voice fails. Coins
are bought with the existing Stripe packs. Voice notes are kept on the device with the photos.

## Voicemails

After your first call, she starts leaving voicemails. The first arrives 12 hours after that call,
then more come at random gaps of 10 to 30 hours, 3 in all. Buying coins unlocks 2 more (5 in
all, the list offers a **Top up** once the free 3 are in), and then she stops. They're scheduled
on the device and appear when the app is open. They're listed under
**Voicemails (N)** on the call screen. Each one is locked until you pay `COIN_PRICES.voicemail`
(5 coins). Her words are only written and recorded then (`/api/voicemail`: OpenAI text plus
speech, refunded if it fails), and the audio is kept on the device, so replays are free.

## Her contact photo

Any photo she has sent can be her contact photo: tap her picture on the call screen (the camera
badge) and pick one, or open a photo and tap **Contact photo**. It shows on calls and in the chat
header, and is kept on the device (encrypted with the rest of the chat). "Use her default picture"
goes back to her custom portrait or latest photo.

## Live voice calls

The green phone button opens a call with her: the customer picks one of three voices (Velvet,
Honey, Midnight; ElevenLabs premade voices with preview clips), then talks to her live. Calls are
free for now (per-minute coins come later). After a call, a "📞 Voice call · m:ss" line is saved in
the chat.

- The ElevenLabs key never reaches this app or the browser. It lives as a secret in the "kazaa"
  Supabase project, used by the Edge Function `omegle-voice` (source:
  `supabase/functions/omegle-voice/index.ts`). That function creates the ElevenLabs agent once,
  with a fixed flirty, non-explicit prompt, and hands out short-lived signed URLs (a wallet id is
  checked when coins are on; calls are rate-limited per caller IP).
- Her voices come from the ElevenLabs account: all of its own voices (up to 12) ("My Voices": made,
  cloned or added from the Voice Library), newest first, or exactly the ones listed in `PINNED`;
  in the function (voice ids or names). For now `VOICE_LOCKED` is on: every call uses
  `DEFAULT_VOICE` (Hope, "Smooth talker") and the call screen shows no voice picker
  (`VOICE_PICKER` in `CallScreen.tsx`). With none of its own, three premade voices are used.
  Each voice has its own agent (`omegle-elena-v3-<voice id>`, created on its first call) and her
  opening line is the `{{first_message}}` dynamic variable: calls use no overrides, which
  ElevenLabs refused ("Override for field 'first_message' is not allowed by config").
- If a call drops, the call screen shows ElevenLabs' reason. `?status=1` also reports the agent's
  voice settings and how its last 5 calls ended (never what was said).
- `/api/call` forwards to it using `WALLET_DB_URL`. The browser connects with `@elevenlabs/client`
  and passes only her look, the customer's name, memories and summary as dynamic variables, plus
  the chosen voice.
- Personal from the first word: the browser sends his name, up to 20 memories about him, the
  running summary and the last 12 texts. `/api/call` has gpt-4.1-mini write her opening line (his
  name, found in memories if it isn't set, plus one thing she remembers; flirty, never explicit)
  and passes it as the call's first message; the agent's prompt gets the same context.
- Setup: add the ElevenLabs key as the Edge Function secret `ELEVENLABS_API_KEY` in the kazaa
  project (Supabase → Edge Functions → Secrets). `POST …/functions/v1/omegle-voice?status=1`
  reports which secret it found (its name only) and the account's own voices.

## Models

Override through environment variables: `OPENAI_CHAT_MODEL` (default `gpt-4.1`),
`OPENAI_MEMORY_MODEL` (`gpt-4.1-mini`), `OPENAI_IMAGE_MODEL` (`gpt-image-2.6-sunburst`) and
`OPENAI_IMAGE_FALLBACK_MODEL` (`gpt-image-2`; set to `none` to use only the main model),
`OPENAI_TTS_MODEL` (`gpt-4o-mini-tts`) and `OPENAI_TTS_VOICE` (`shimmer`) for voice notes.
OpenAI retires models regularly (`gpt-image-1` was shut down in October 2026): if photos stop
working, open `/api/image-check` and check the model list in your OpenAI dashboard.
`OPENAI_BASE_URL` points requests at a different OpenAI-compatible endpoint (used for testing).

## Lovable

This repo is connected to [Lovable](https://lovable.dev/projects/42c0da62-4f32-41f4-bbac-9c47718a3db8).
It doesn't use Lovable Cloud or the Lovable AI gateway.

## Coins (wallet and Stripe)

People get 30 free coins and 20 free messages a day. A photo costs 5 coins, a new look 10,
and each message after the free ones 1 (prices and packs: `src/lib/coins.ts`). Coins stay
switched off, and everything is free, until all of this is set up:

1. **Supabase**: the owner's Supabase project holds the wallets in a private `omegle` schema
   (tables `wallets` and `coin_purchases`), changed only through the `public.omegle_*`
   functions, which only the service role may call. The server reads `WALLET_DB_URL` (the project
   URL) and `WALLET_DB_SERVICE_KEY` (its service_role key), set as secrets in Lovable.
   Lovable reserves the `SUPABASE_` prefix, so never name a secret `SUPABASE_…`.
2. **Secrets** in Lovable: `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`.
3. **A Stripe webhook** to `https://<your site>/api/stripe-webhook` for the
   `checkout.session.completed` event (its signing secret is `STRIPE_WEBHOOK_SECRET`).

Coins are also added when the buyer returns from checkout, so a slow webhook doesn't delay
them. Coins for a photo or new look are refunded if it fails.
