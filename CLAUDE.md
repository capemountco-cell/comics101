# Notes for Claude

Read `AGENTS.md` first (Lovable rules). Project-specific lessons:

## Publishing

- **Always auto-publish on Lovable.** Once a change reaches `main` (a merged PR, or Lovable
  edits), publish it right away with the Lovable MCP `deploy_project` for the Omegle App
  project (`42c0da62-4f32-41f4-bbac-9c47718a3db8`, live at https://comics101.lovable.app)
  without asking first, then confirm it went live.

## Secrets in Lovable

- **Never name a secret with the `SUPABASE_` prefix.** Lovable reserves it for its own
  managed secrets and refuses to save names like `SUPABASE_URL` or
  `SUPABASE_SERVICE_ROLE_KEY` ("Reserved secret name prefix"). The owner's own Supabase
  project is configured with:
  - `WALLET_DB_URL`: the Supabase project URL (`https://<ref>.supabase.co`)
  - `WALLET_DB_SERVICE_KEY`: that project's service_role key
- Other secrets this app reads: `OMEGLE_OPENAI_KEY` (this project's own OpenAI key, set in
  Lovable secrets; `OPENAI_API_KEY` is only a fallback) plus optional `OPENAI_*` model overrides,
  `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`. Secret values never go in the repo or chat.

## Supabase

- The app uses the owner's own Supabase project, not Lovable Cloud. Coin wallets live in the
  "kazaa" project (ref `owmjaetntlnugtaelvkr`), shared with another app: tables in the private
  `omegle` schema, accessed only through `public.omegle_*` SECURITY DEFINER functions that
  only `service_role` may execute. Keep new objects in that schema / with that prefix.
- Upload moderation: every uploaded reference photo goes through OpenAI omni-moderation
  (`src/server/moderation.ts`); flagged ones are blocked and each check is logged to
  `omegle.upload_moderation` via `public.omegle_log_moderation` (report:
  `public.omegle_moderation_report`), shown publicly at `/admin/moderation` with wallet ids
  replaced by anonymous tags (a wallet id spends that wallet's coins, so never expose it).
  Images themselves are never stored.
