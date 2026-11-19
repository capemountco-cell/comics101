# Elena: adult-themed AI companion chat (18+)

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

1. Add `OPENAI_API_KEY` in Lovable under **Project Settings > Secrets** (or copy `.env.example`
   to `.env` for local development).
2. `npm install` then `npm run dev`.

That's it: no database to set up.

## Change the character

Edit [`src/lib/character.ts`](src/lib/character.ts): name, look (used for every photo), personality,
backstory and texting style. The age must stay 21 or older.

Her pictures live in `public/elena/` (served publicly, so anyone can open them):

- `collage/01.jpg`–`12.jpg`: the tilted photo grid on the landing page, left to right, row by row.
- `ref/1.jpg`–`3.jpg`: clear face shots sent to OpenAI with every photo request (image edits with
  high input fidelity), so the photos she sends keep the same face. If that request fails for any
  reason other than a content refusal, the app falls back to her written description.

Use only AI-generated images of adults that you have the rights to, never photos of real people.

## How it works

- **Main chat**: opens automatically with no pattern. Its key is random and stored on the device.
- **Pattern-locked chats** (optional; `src/lib/pattern.ts`, `src/lib/vault.ts`, `src/components/PatternLock.tsx`):
  - A pattern must connect at least 4 dots. Dots crossed on a straight line are added automatically.
  - The pattern is run through PBKDF2 (310,000 rounds, with a random per-device salt). The result
    gives an AES-GCM encryption key and the id of that chat's database.
  - A pattern the device hasn't seen asks to be drawn twice, then starts a new chat. There is no
    "wrong pattern" message: an unknown pattern simply offers to start a new chat. (Someone
    inspecting the browser's storage could count the chats, but not open them.)
  - The key is kept only in memory: reloading the page or tapping the lock icon locks that chat and
    returns to the main chat.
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
- **Photos** (`src/server/photos.ts`): she calls a `send_photo` tool with a scene, outfit and pose.
  The server tries, stopping at the first image that works:
  1. her reference photos + the full prompt (best likeness),
  2. the full prompt from her written description,
  3. a toned-down outfit and scene,
  4. the toned-down prompt on a fallback model (`OPENAI_IMAGE_FALLBACK_MODEL`, default `dall-e-3`).

  If every attempt fails she writes a fresh in-character line (never one she just used), and the
  real reason is logged on the server and in the browser console.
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

## Models

Override through environment variables: `OPENAI_CHAT_MODEL` (default `gpt-4.1`),
`OPENAI_MEMORY_MODEL` (`gpt-4.1-mini`), `OPENAI_IMAGE_MODEL` (`gpt-image-1`) and
`OPENAI_IMAGE_FALLBACK_MODEL` (`dall-e-3`; set to `none` to turn the fallback off).
`OPENAI_BASE_URL` points requests at a different OpenAI-compatible endpoint (used for testing).

## Lovable

This repo is connected to [Lovable](https://lovable.dev/projects/42c0da62-4f32-41f4-bbac-9c47718a3db8).
It doesn't use Lovable Cloud or the Lovable AI gateway.
