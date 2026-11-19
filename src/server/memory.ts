// Long-term memory: pull relevant facts in before a reply, learn new ones after it,
// and fold old messages into a rolling summary so long chats keep their context.
import type { SupabaseClient } from "@supabase/supabase-js";

import { character } from "@/lib/character";
import type { Memory } from "@/lib/companion";

import { chatJSON, embed } from "./openai";

/** Messages always sent verbatim. Older ones get folded into the summary. */
export const RECENT_WINDOW = 30;
const SUMMARIZE_BATCH = 20;

export async function recallMemories(sb: SupabaseClient, query: string): Promise<Memory[]> {
  const [vector] = await embed([query]);
  const [relevant, important] = await Promise.all([
    sb.rpc("match_memories", { query_embedding: vector, match_count: 8 }),
    // Always include the few most important facts (name, partner, job...) even if off-topic.
    sb
      .from("memories")
      .select("content, kind, importance")
      .gte("importance", 5)
      .order("created_at")
      .limit(6),
  ]);
  const seen = new Set<string>();
  const out: Memory[] = [];
  for (const m of [...(important.data ?? []), ...(relevant.data ?? [])] as Memory[]) {
    if (seen.has(m.content)) continue;
    seen.add(m.content);
    out.push(m);
  }
  return out;
}

type Extracted = { memories?: { content: string; kind: string; importance: number }[] };

export async function learnFromExchange(
  sb: SupabaseClient,
  userId: string,
  exchange: string,
  known: Memory[],
): Promise<void> {
  const result = await chatJSON<Extracted>(
    `You maintain ${character.name}'s long-term memory about the person she is texting.
From the latest exchange, extract NEW durable facts worth remembering for weeks: their name, job, family, friends, pets, plans and dates, likes and dislikes, what they find attractive, how they're feeling about life, running jokes, and insights about their personality. Also note promises ${character.name} made.
Skip greetings, small talk and anything already known. Write each memory as a short third-person sentence about "the user" (or "Elena promised...").
kind is one of: fact, preference, event, relationship, insight. importance 1-5 (5 = core identity like their name).
Return JSON: {"memories": [{"content": "...", "kind": "...", "importance": 3}]}. Return {"memories": []} if nothing new.`,
    `Already known:\n${known.map((m) => `- ${m.content}`).join("\n") || "- (nothing)"}\n\nLatest exchange:\n${exchange}`,
  );

  const fresh = (result.memories ?? [])
    .filter((m) => typeof m.content === "string" && m.content.trim().length > 3)
    .slice(0, 6);
  if (fresh.length === 0) return;

  const vectors = await embed(fresh.map((m) => m.content));
  const rows = [];
  for (let i = 0; i < fresh.length; i++) {
    const m = fresh[i]!;
    const vector = vectors[i]!;
    // Skip near-duplicates of something already stored.
    const { data: nearest } = await sb.rpc("match_memories", {
      query_embedding: vector,
      match_count: 1,
    });
    const top = (nearest as { similarity: number }[] | null)?.[0];
    if (top && top.similarity > 0.92) continue;
    rows.push({
      user_id: userId,
      content: m.content.trim().slice(0, 500),
      kind: ["fact", "preference", "event", "relationship", "insight"].includes(m.kind)
        ? m.kind
        : "fact",
      importance: Math.min(5, Math.max(1, Math.round(Number(m.importance) || 3))),
      embedding: vector,
    });
  }
  if (rows.length) await sb.from("memories").insert(rows);
}

/** Folds messages older than the recent window into the rolling summary. */
export async function maybeSummarize(sb: SupabaseClient, userId: string): Promise<void> {
  const { data: state } = await sb
    .from("conversation_state")
    .select("summary, summarized_until")
    .maybeSingle();

  // The oldest message still inside the recent window: everything before it is fair game.
  const { data: windowStart } = await sb
    .from("messages")
    .select("created_at")
    .order("created_at", { ascending: false })
    .range(RECENT_WINDOW - 1, RECENT_WINDOW - 1)
    .maybeSingle();
  if (!windowStart) return;

  let q = sb
    .from("messages")
    .select("role, content, created_at")
    .lt("created_at", windowStart.created_at)
    .order("created_at", { ascending: true })
    .limit(SUMMARIZE_BATCH * 3);
  if (state?.summarized_until) q = q.gt("created_at", state.summarized_until);
  const { data: old } = await q;
  if (!old || old.length < SUMMARIZE_BATCH) return;

  const transcript = old
    .map((m) => `${m.role === "user" ? "User" : character.name}: ${m.content}`)
    .join("\n");
  const result = await chatJSON<{ summary?: string }>(
    `You keep a running diary-style summary of ${character.name}'s relationship with the user, written from her point of view in the past tense.
Merge the new messages into the existing summary. Keep emotional beats, inside jokes, plans, photos she sent and how the relationship is developing. Drop filler. Stay under 350 words.
Return JSON: {"summary": "..."}`,
    `Existing summary:\n${state?.summary || "(none)"}\n\nNew messages:\n${transcript}`,
  );
  if (!result.summary) return;

  await sb.from("conversation_state").upsert({
    user_id: userId,
    summary: result.summary.slice(0, 4000),
    summarized_until: old[old.length - 1]!.created_at,
    updated_at: new Date().toISOString(),
  });
}
