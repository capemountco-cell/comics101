# Elena: adult-themed AI companion chat (18+)

A live chat with a fictional adult character who texts naturally, remembers you across
conversations, and sends flirty photos of herself on request.

Runs on **your own OpenAI API key** and **your own Supabase project**, not Lovable Cloud.

## Set up

1. **Supabase**: create a project at supabase.com, open **SQL Editor**, paste the contents of
   [`db/schema.sql`](db/schema.sql) and run it. This creates the tables, the security rules, the
   memory search function and a private bucket for photos.
   - Optional: under **Authentication > Providers > Email**, turn off "Confirm email" for faster testing.
2. **Keys**: copy `.env.example` to `.env` (locally) or add the same names in Lovable under
   **Project Settings > Secrets**:
   - `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`: Supabase **Project Settings > API**.
   - `OPENAI_API_KEY`: platform.openai.com > API keys. Server-only, never exposed to the browser.
3. `npm install` then `npm run dev`.

## Change the character

Edit [`src/lib/character.ts`](src/lib/character.ts): name, look (used for every photo), personality,
backstory and texting style. The age must stay 21 or older.

## How it works

- **Chat** (`src/server/chat.ts`): each message goes to `POST /api/chat`, which builds her prompt from
  the character, what she remembers and a running summary, then streams the reply back live.
- **Memory** (`src/server/memory.ts`):
  - After each reply, a smaller model pulls out durable facts about you (name, job, plans, likes,
    inside jokes) and stores them with embeddings.
  - Before each reply, the most relevant memories are looked up by meaning.
  - Older messages are folded into a diary-style summary, so long chats keep their context.
  - You can see and delete memories from the brain icon in the chat.
- **Photos**: she calls a `send_photo` tool with a scene, outfit and pose. The server renders it with
  `gpt-image-1` using her fixed appearance, saves it to your private Supabase bucket and shows it in chat.
  If OpenAI refuses an image, she replies in character instead of showing an error.

### Content limits

OpenAI's image models allow lingerie, swimwear and suggestive shots but refuse nudity. The app also
blocks any photo request that hints at minors, and always describes her as an adult. To use a different
image provider, replace `generateImage` in `src/server/openai.ts`.

### Age gate

Sign-up asks for a date of birth and enforces 18+ in the app and in the database. Many places now
require stronger age verification for adult content; add a verification provider before launching publicly.

## Models

Override any model through environment variables: `OPENAI_CHAT_MODEL` (default `gpt-4.1`),
`OPENAI_MEMORY_MODEL` (`gpt-4.1-mini`), `OPENAI_IMAGE_MODEL` (`gpt-image-1`) and
`OPENAI_EMBEDDING_MODEL` (`text-embedding-3-small`; the database expects 1536 dimensions).

## Lovable

This repo is connected to [Lovable](https://lovable.dev/projects/42c0da62-4f32-41f4-bbac-9c47718a3db8).
The database setup lives in `db/schema.sql` (run by hand in your own Supabase) rather than in
Lovable-managed migrations.
