# Elena: adult-themed AI companion chat (18+)

A live chat with a fictional adult character who texts naturally, remembers you across
conversations, and sends flirty photos of herself on request.

- **No sign-up or login.** One tap on "I'm 18+ · Start chatting" and you're in. Returning visitors
  go straight to the chat.
- **Optional pattern vaults.** From the lock icon, visitors can draw a pattern on a 5x5 grid. Each
  pattern opens its own private chat, encrypted with a key made from the pattern.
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

## How it works

- **Everyday chat**: opens automatically with no pattern. Its key is random and stored on the device.
- **Pattern vaults** (optional; `src/lib/pattern.ts`, `src/lib/vault.ts`, `src/components/PatternLock.tsx`):
  - A pattern must connect at least 4 dots. Dots crossed on a straight line are added automatically.
  - The pattern is run through PBKDF2 (310,000 rounds, with a random per-device salt). The result
    gives an AES-GCM encryption key and the id of that vault's database.
  - A pattern the device hasn't seen asks to be drawn twice, then creates a new vault. There is no
    "wrong pattern" message: an unknown pattern simply offers to start a new vault. (Someone
    inspecting the browser's storage could count the vaults, but not open them.)
  - The key is kept only in memory: reloading the page or tapping the lock icon locks the vault and
    returns to the everyday chat.
  - **A forgotten pattern can't be recovered.** Nothing on the device or server can open that vault.
- **Device storage** (`src/lib/device.ts`): the 18+ confirmation is in `localStorage`. Each vault is its own
  IndexedDB database with encrypted messages, photos, memories, summary and name. From the memory
  sheet (brain icon) people can:
  - delete individual memories,
  - **Back up** the vault to a file and **Restore** it into a vault on another device or browser
    (the backup file itself is not encrypted, so keep it private),
  - **Erase** the open chat or vault.
- **Chat** (`src/server/chat.ts`):
  - With each message the browser sends the last 30 messages, its memories and its summary to
    `POST /api/chat`.
  - The server builds her prompt and streams the reply back live.
  - After the reply it sends back any new memories and an updated summary for the browser to save.
- **Memory**: a smaller model pulls durable facts about the user from each exchange. Once 20+ older
  messages pile up beyond the recent 30, they're folded into a diary-style summary so long chats
  keep their context.
- **Photos**: she calls a `send_photo` tool with a scene, outfit and pose. The server renders it with
  `gpt-image-1` using her fixed appearance and streams it to the browser, which stores it on the
  device. If OpenAI refuses an image, she replies in character instead of showing an error.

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
`OPENAI_MEMORY_MODEL` (`gpt-4.1-mini`) and `OPENAI_IMAGE_MODEL` (`gpt-image-1`).
`OPENAI_BASE_URL` points requests at a different OpenAI-compatible endpoint (used for testing).

## Lovable

This repo is connected to [Lovable](https://lovable.dev/projects/42c0da62-4f32-41f4-bbac-9c47718a3db8).
It doesn't use Lovable Cloud or the Lovable AI gateway.
