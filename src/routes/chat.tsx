import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Brain, Camera, LogOut, SendHorizontal, Trash2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { character } from "@/lib/character";
import { drainSSE, isAdult, type ChatEvent } from "@/lib/companion";
import { IMAGE_BUCKET, supabase, supabaseConfigured } from "@/lib/supabase";

import { SetupNeeded } from "./index";

export const Route = createFileRoute("/chat")({
  head: () => ({
    meta: [
      { title: `Chat with ${character.name}` },
      { name: "description", content: character.tagline },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ChatPage,
});

type Msg = {
  id: string;
  role: "user" | "assistant";
  content: string;
  imageUrl?: string;
  photoPending?: boolean;
};

type MemoryRow = { id: string; content: string; kind: string };

function ChatPage() {
  const navigate = useNavigate();
  const [status, setStatus] = useState<"loading" | "ready" | "blocked">("loading");
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [memOpen, setMemOpen] = useState(false);
  const [memories, setMemories] = useState<MemoryRow[]>([]);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!supabaseConfigured) return;
    (async () => {
      const sb = supabase();
      const { data } = await sb.auth.getSession();
      const user = data.session?.user;
      if (!user) {
        navigate({ to: "/" });
        return;
      }

      // Create the profile on first visit from what they entered at sign-up.
      const { data: profile } = await sb.from("profiles").select("birthdate").maybeSingle();
      if (!profile) {
        const meta = user.user_metadata as { display_name?: string | null; birthdate?: string };
        if (!meta.birthdate || !isAdult(meta.birthdate)) {
          setStatus("blocked");
          return;
        }
        const { error } = await sb.from("profiles").insert({
          id: user.id,
          display_name: meta.display_name ?? null,
          birthdate: meta.birthdate,
        });
        if (error) {
          setStatus("blocked");
          return;
        }
      } else if (!isAdult(profile.birthdate)) {
        setStatus("blocked");
        return;
      }

      const { data: rows } = await sb
        .from("messages")
        .select("id, role, content, image_path")
        .order("created_at", { ascending: false })
        .limit(80);
      let history = (rows ?? []).reverse();

      if (history.length === 0) {
        const { data: first } = await sb
          .from("messages")
          .insert({ user_id: user.id, role: "assistant", content: character.opener })
          .select("id, role, content, image_path")
          .single();
        history = first ? [first] : [];
      }

      const paths = history.map((m) => m.image_path).filter((p): p is string => Boolean(p));
      const urls = new Map<string, string>();
      if (paths.length) {
        const { data: signed } = await sb.storage
          .from(IMAGE_BUCKET)
          .createSignedUrls(paths, 60 * 60 * 6);
        for (const s of signed ?? []) if (s.path && s.signedUrl) urls.set(s.path, s.signedUrl);
      }

      setMessages(
        history.map((m) => {
          const url = m.image_path ? urls.get(m.image_path) : undefined;
          return {
            id: m.id,
            role: m.role,
            content: m.image_path ? "" : m.content,
            ...(url ? { imageUrl: url } : {}),
          };
        }),
      );
      setStatus("ready");
    })();
  }, [navigate]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages]);

  const loadMemories = useCallback(async () => {
    const { data } = await supabase()
      .from("memories")
      .select("id, content, kind")
      .order("created_at", { ascending: false })
      .limit(200);
    setMemories(data ?? []);
  }, []);

  async function forget(id: string) {
    await supabase().from("memories").delete().eq("id", id);
    setMemories((ms) => ms.filter((m) => m.id !== id));
  }

  async function send(text: string) {
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    setError(null);
    setSending(true);
    setInput("");

    const replyId = `reply-${Date.now()}`;
    setMessages((ms) => [
      ...ms,
      { id: `me-${Date.now()}`, role: "user", content: trimmed },
      { id: replyId, role: "assistant", content: "" },
    ]);
    const patch = (id: string, fn: (m: Msg) => Msg) =>
      setMessages((ms) => ms.map((m) => (m.id === id ? fn(m) : m)));
    const photoId = `${replyId}-photo`;

    try {
      const { data } = await supabase().auth.getSession();
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${data.session?.access_token ?? ""}`,
        },
        body: JSON.stringify({
          message: trimmed,
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        }),
      });
      if (!res.ok || !res.body) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? `Request failed (${res.status})`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        const { events, rest } = drainSSE(buf + decoder.decode(value, { stream: true }));
        buf = rest;
        for (const raw of events) {
          const e = JSON.parse(raw) as ChatEvent;
          if (e.type === "text") patch(replyId, (m) => ({ ...m, content: m.content + e.delta }));
          else if (e.type === "photo_pending")
            setMessages((ms) => [
              ...ms,
              { id: photoId, role: "assistant", content: "", photoPending: true },
            ]);
          else if (e.type === "photo")
            patch(photoId, (m) => ({ ...m, photoPending: false, imageUrl: e.url }));
          else if (e.type === "photo_failed")
            patch(photoId, (m) => ({ ...m, photoPending: false, content: e.text }));
          else if (e.type === "error") throw new Error(e.message);
        }
      }
      // Drop the empty text bubble when she replied with only a photo.
      setMessages((ms) => ms.filter((m) => !(m.id === replyId && !m.content)));
    } catch (err) {
      setMessages((ms) =>
        ms.filter(
          (m) => !(m.id === replyId && !m.content) && !(m.id === photoId && m.photoPending),
        ),
      );
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setSending(false);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void send(input);
  }

  async function signOut() {
    await supabase().auth.signOut();
    navigate({ to: "/" });
  }

  if (!supabaseConfigured) return <SetupNeeded />;
  if (status === "blocked") {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#120b10] px-4 text-center text-white/80">
        <p>This app is for adults only.</p>
      </main>
    );
  }

  const waitingForFirstWord =
    sending &&
    messages.at(-1)?.role === "assistant" &&
    !messages.at(-1)?.content &&
    !messages.at(-1)?.photoPending;

  return (
    <div className="flex h-dvh flex-col bg-[#120b10] text-white">
      <header className="flex items-center gap-3 border-b border-white/10 px-4 py-3">
        <div
          aria-hidden="true"
          className="grid size-11 place-items-center rounded-full bg-rose-300/20 font-serif text-xl text-rose-100"
        >
          {character.name[0]}
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="font-semibold leading-tight">{character.name}</h1>
          <p className="text-xs text-white/50">{sending ? "typing…" : "online"}</p>
        </div>
        <button
          type="button"
          aria-label="What she remembers"
          onClick={() => {
            setMemOpen(true);
            void loadMemories();
          }}
          className="grid size-11 place-items-center rounded-full text-white/70 hover:bg-white/10"
        >
          <Brain className="size-5" />
        </button>
        <button
          type="button"
          aria-label="Sign out"
          onClick={signOut}
          className="grid size-11 place-items-center rounded-full text-white/70 hover:bg-white/10"
        >
          <LogOut className="size-5" />
        </button>
      </header>

      <main className="flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-2xl flex-col gap-2 px-4 py-6">
          {status === "loading" && <p className="text-center text-sm text-white/40">Loading…</p>}
          {messages.map((m) =>
            m.role === "assistant" && !m.content && !m.imageUrl && !m.photoPending ? null : (
              <Bubble key={m.id} msg={m} />
            ),
          )}
          {waitingForFirstWord && (
            <div
              className="flex w-fit gap-1 rounded-2xl rounded-bl-md bg-white/10 px-4 py-3"
              aria-label={`${character.name} is typing`}
            >
              {[0, 1, 2].map((i) => (
                <span
                  key={i}
                  className="size-2 animate-bounce rounded-full bg-white/50"
                  style={{ animationDelay: `${i * 150}ms` }}
                />
              ))}
            </div>
          )}
          <div ref={bottomRef} />
        </div>
      </main>

      <footer className="border-t border-white/10 px-4 pb-5 pt-3">
        <div className="mx-auto max-w-2xl">
          {error && (
            <p role="alert" className="mb-2 text-sm text-rose-300">
              {error}
            </p>
          )}
          <form onSubmit={onSubmit} className="flex items-end gap-2">
            <button
              type="button"
              aria-label="Ask for a photo"
              disabled={sending || status !== "ready"}
              onClick={() => void send("send me a pic of what you're up to right now 📸")}
              className="grid size-12 shrink-0 place-items-center rounded-full bg-white/10 text-white/80 hover:bg-white/15 disabled:opacity-50"
            >
              <Camera className="size-5" />
            </button>
            <label htmlFor="msg" className="sr-only">
              Message {character.name}
            </label>
            <textarea
              id="msg"
              rows={1}
              value={input}
              maxLength={4000}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void send(input);
                }
              }}
              placeholder={`Message ${character.name}…`}
              className="max-h-40 min-h-12 flex-1 resize-none rounded-3xl border border-white/10 bg-white/5 px-4 py-3 text-[15px] outline-none placeholder:text-white/40 focus:border-rose-300/60"
            />
            <button
              type="submit"
              aria-label="Send"
              disabled={sending || !input.trim() || status !== "ready"}
              className="grid size-12 shrink-0 place-items-center rounded-full bg-rose-300 text-[#120b10] hover:bg-rose-200 disabled:opacity-50"
            >
              <SendHorizontal className="size-5" />
            </button>
          </form>
        </div>
      </footer>

      <Sheet open={memOpen} onOpenChange={setMemOpen}>
        <SheetContent className="border-white/10 bg-[#1a1117] text-white">
          <SheetHeader>
            <SheetTitle className="text-white">What {character.name} remembers</SheetTitle>
            <SheetDescription className="text-white/60">
              She learns these from your chats. Remove anything you want her to forget.
            </SheetDescription>
          </SheetHeader>
          <ul className="mt-4 flex flex-col gap-2 overflow-y-auto px-4 pb-6">
            {memories.length === 0 && (
              <li className="text-sm text-white/50">Nothing yet. Keep talking.</li>
            )}
            {memories.map((m) => (
              <li key={m.id} className="flex items-start gap-2 rounded-xl bg-white/5 p-3 text-sm">
                <span className="flex-1">{m.content}</span>
                <button
                  type="button"
                  aria-label="Forget this"
                  onClick={() => void forget(m.id)}
                  className="grid size-9 shrink-0 place-items-center rounded-full text-white/50 hover:bg-white/10 hover:text-white"
                >
                  <Trash2 className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        </SheetContent>
      </Sheet>
    </div>
  );
}

function Bubble({ msg }: { msg: Msg }) {
  const mine = msg.role === "user";
  if (msg.photoPending) {
    return (
      <div className="flex h-80 w-56 animate-pulse items-end rounded-2xl rounded-bl-md bg-white/10 p-3 text-xs text-white/60">
        {character.name} is taking a photo…
      </div>
    );
  }
  if (msg.imageUrl) {
    return (
      <a
        href={msg.imageUrl}
        target="_blank"
        rel="noreferrer"
        className="block w-64 overflow-hidden rounded-2xl rounded-bl-md"
      >
        <img
          src={msg.imageUrl}
          alt={`Photo from ${character.name}`}
          className="h-auto w-full"
          loading="lazy"
        />
      </a>
    );
  }
  return (
    <div
      className={`max-w-[80%] whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-[15px] leading-relaxed ${
        mine
          ? "self-end rounded-br-md bg-rose-300 text-[#120b10]"
          : "rounded-bl-md bg-white/10 text-white"
      }`}
    >
      {msg.content}
    </div>
  );
}
