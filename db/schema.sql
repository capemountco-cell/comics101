-- Companion chat: database setup for YOUR OWN Supabase project.
-- Run this once in the Supabase dashboard: SQL Editor > New query > paste > Run.
-- It is safe to re-run: every statement checks whether its object already exists.

create extension if not exists vector;

-- One row per user. Birthdate is checked on sign-up (18+ only).
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  birthdate date not null,
  accepted_terms_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint profiles_adult check (birthdate <= (current_date - interval '18 years'))
);

-- Every chat message. image_path points into the private "companion-images" bucket.
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null default '',
  image_path text,
  created_at timestamptz not null default now()
);
create index if not exists messages_user_created_idx on public.messages (user_id, created_at desc);

-- Long-term memory: durable facts she has learned about the user, searchable by meaning.
create table if not exists public.memories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  content text not null,
  kind text not null default 'fact' check (kind in ('fact', 'preference', 'event', 'relationship', 'insight')),
  importance smallint not null default 3 check (importance between 1 and 5),
  embedding vector(1536),
  created_at timestamptz not null default now()
);
create index if not exists memories_user_idx on public.memories (user_id);

-- Rolling summary of older conversation, so context survives long chats.
create table if not exists public.conversation_state (
  user_id uuid primary key references auth.users (id) on delete cascade,
  summary text not null default '',
  summarized_until timestamptz,
  updated_at timestamptz not null default now()
);

-- Row level security: each user can only see and change their own rows.
alter table public.profiles enable row level security;
alter table public.messages enable row level security;
alter table public.memories enable row level security;
alter table public.conversation_state enable row level security;

drop policy if exists "own profile" on public.profiles;
create policy "own profile" on public.profiles
  for all using (auth.uid() = id) with check (auth.uid() = id);

drop policy if exists "own messages" on public.messages;
create policy "own messages" on public.messages
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "own memories" on public.memories;
create policy "own memories" on public.memories
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "own state" on public.conversation_state;
create policy "own state" on public.conversation_state
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Find the memories most related to what the user just said.
-- security invoker: runs as the calling user, so RLS above still applies.
create or replace function public.match_memories(query_embedding vector(1536), match_count int default 8)
returns table (id uuid, content text, kind text, importance smallint, similarity float)
language sql stable security invoker
set search_path = public
as $$
  select m.id, m.content, m.kind, m.importance, 1 - (m.embedding <=> query_embedding) as similarity
  from public.memories m
  where m.user_id = auth.uid() and m.embedding is not null
  order by m.embedding <=> query_embedding
  limit match_count;
$$;

-- Private storage bucket for generated photos. Each user gets a folder named after their id.
insert into storage.buckets (id, name, public)
values ('companion-images', 'companion-images', false)
on conflict (id) do nothing;

drop policy if exists "own images read" on storage.objects;
create policy "own images read" on storage.objects
  for select using (bucket_id = 'companion-images' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "own images write" on storage.objects;
create policy "own images write" on storage.objects
  for insert with check (bucket_id = 'companion-images' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "own images delete" on storage.objects;
create policy "own images delete" on storage.objects
  for delete using (bucket_id = 'companion-images' and (storage.foldername(name))[1] = auth.uid()::text);
