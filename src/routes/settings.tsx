import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, RotateCcw, Sparkles } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { PhotoProgress } from "@/components/PhotoProgress";
import { character } from "@/lib/character";
import { drainSSE } from "@/lib/companion";
import {
  ageConfirmed,
  clearCustomization,
  isUnlocked,
  loadCustomization,
  openDeviceVault,
  restoreOpenChat,
  saveCustomization,
} from "@/lib/device";
import {
  DEFAULT_PERSONA,
  PERSONA_LABELS,
  PERSONA_OPTIONS,
  type Persona,
  type PersonaKey,
} from "@/lib/persona";
import { newProgress, type ProgressState } from "@/lib/progress";

export const Route = createFileRoute("/settings")({
  head: () => ({
    meta: [
      { title: `Customize ${character.name}` },
      { name: "description", content: "Change her look and personality." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Settings,
});

const LOOK_KEYS: PersonaKey[] = [
  "age",
  "ethnicity",
  "eyes",
  "hairStyle",
  "hairColor",
  "body",
  "bust",
  "butt",
];
const SECTIONS: { title: string; keys: PersonaKey[] }[] = [
  { title: "Her look", keys: ["age", "ethnicity", "eyes", "hairStyle", "hairColor"] },
  { title: "Her body", keys: ["body", "bust", "butt"] },
  { title: "Her vibe", keys: ["personality", "relationship"] },
];

const SWATCHES: Partial<Record<PersonaKey, Record<string, string>>> = {
  hairColor: {
    "honey-blonde": "#d9b26f",
    platinum: "#ece3cf",
    brunette: "#5b3a22",
    black: "#151110",
    auburn: "#8c3a1f",
    copper: "#c4622d",
  },
  eyes: {
    "blue-grey": "#7d93a3",
    blue: "#3d7fd0",
    green: "#4f8a55",
    hazel: "#8a6a35",
    brown: "#6a4224",
    "dark-brown": "#3a2416",
  },
};

const DEFAULT_PORTRAITS = ["/elena/ref/1.jpg", "/elena/ref/2.jpg", "/elena/ref/3.jpg"];

function Settings() {
  const navigate = useNavigate();
  const [ready, setReady] = useState(false);
  const [saved, setSaved] = useState<{ persona: Persona; portraits: string[] }>({
    persona: DEFAULT_PERSONA,
    portraits: [],
  });
  const [draft, setDraft] = useState<Persona>(DEFAULT_PERSONA);
  const [creating, setCreating] = useState<ProgressState | null>(null);
  const [preview, setPreview] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!ageConfirmed()) {
      navigate({ to: "/" });
      return;
    }
    (async () => {
      if (!isUnlocked() && !(await restoreOpenChat())) await openDeviceVault();
      const c = await loadCustomization();
      const s = { persona: c?.persona ?? DEFAULT_PERSONA, portraits: c?.portraits ?? [] };
      setSaved(s);
      setDraft(s.persona);
      setReady(true);
    })().catch(() => setError("This browser blocked on-device storage."));
  }, [navigate]);

  const lookChanged = useMemo(
    () => LOOK_KEYS.some((k) => draft[k] !== saved.persona[k]),
    [draft, saved.persona],
  );
  const changed = useMemo(
    () => (Object.keys(draft) as (keyof Persona)[]).some((k) => draft[k] !== saved.persona[k]),
    [draft, saved.persona],
  );
  const shownPortraits = preview
    ? preview.map((b) => `data:image/jpeg;base64,${b}`)
    : saved.portraits.length
      ? saved.portraits.map((b) => `data:image/jpeg;base64,${b}`)
      : DEFAULT_PORTRAITS;

  async function createLook() {
    setError(null);
    setPreview(null);
    setCreating({ ...newProgress(), expectMs: 30000 });
    try {
      const res = await fetch("/api/portrait", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ persona: draft, references: saved.portraits }),
      });
      if (!res.ok || !res.body) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? "Couldn't create her new look. Try again.");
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
          const e = JSON.parse(raw) as { type: string; images?: string[]; message?: string };
          if (e.type === "portraits" && e.images?.length) setPreview(e.images);
          if (e.type === "error") throw new Error(e.message);
        }
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "";
      setError(
        err instanceof TypeError || /load failed|failed to fetch/i.test(message)
          ? "Connection dropped. Try again."
          : message || "Couldn't create her new look. Try again.",
      );
    } finally {
      setCreating(null);
    }
  }

  async function save(portraits: string[]) {
    await saveCustomization({ persona: draft, portraits });
    navigate({ to: "/chat" });
  }

  async function resetToDefault() {
    if (!window.confirm(`Reset her to the original ${character.name}?`)) return;
    await clearCustomization();
    navigate({ to: "/chat" });
  }

  const chip = (on: boolean) =>
    `inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm font-semibold transition ${
      on
        ? "border-white bg-white text-black"
        : "border-white/15 bg-white/[0.04] text-white/85 hover:bg-white/10"
    }`;

  return (
    <div className="min-h-dvh bg-black font-sans text-white">
      <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-white/[0.06] bg-black/80 px-3 pb-3 pt-[max(1rem,env(safe-area-inset-top))] backdrop-blur-2xl">
        <Link
          to="/chat"
          aria-label="Back to chat"
          className="grid size-11 place-items-center rounded-full border border-white/10 bg-white/[0.04] text-white"
        >
          <ArrowLeft className="size-5" />
        </Link>
        <h1 className="text-lg font-bold">Customize her</h1>
      </header>

      <main className="mx-auto flex max-w-xl flex-col gap-8 px-4 pb-40 pt-6">
        <section aria-label="Her reference portraits">
          <div className="flex gap-2 overflow-x-auto pb-1">
            {shownPortraits.map((src) => (
              <img
                key={src.slice(-40)}
                src={src}
                alt="Her reference portrait"
                className="h-44 w-36 shrink-0 rounded-2xl object-cover"
              />
            ))}
          </div>
          <p className="mt-2 text-xs leading-relaxed text-white/55">
            {preview
              ? "Her new look. Use it, or try again for different portraits."
              : "Every photo she sends is based on these reference portraits."}
          </p>
        </section>

        <label className="flex flex-col gap-2 text-sm font-semibold text-white/80">
          Name
          <input
            value={draft.name}
            maxLength={20}
            onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
            className="h-12 rounded-2xl border border-white/10 bg-white/5 px-4 text-base font-normal text-white outline-none focus:border-white/30"
          />
        </label>

        {SECTIONS.map((section) => (
          <section key={section.title} className="flex flex-col gap-5">
            <h2 className="text-xs font-semibold tracking-[0.25em] text-white/50">
              {section.title.toUpperCase()}
            </h2>
            {section.keys.map((key) => (
              <div
                key={key}
                role="group"
                aria-label={PERSONA_LABELS[key]}
                className="flex flex-col gap-2.5"
              >
                <span className="text-sm font-semibold text-white/80">{PERSONA_LABELS[key]}</span>
                <div className="flex flex-wrap gap-2">
                  {PERSONA_OPTIONS[key].map((o) => {
                    const on = draft[key] === o.id;
                    const swatch = SWATCHES[key]?.[o.id];
                    return (
                      <button
                        key={o.id}
                        type="button"
                        aria-pressed={on}
                        onClick={() => {
                          setPreview(null);
                          setDraft((d) => ({ ...d, [key]: o.id }));
                        }}
                        className={chip(on)}
                      >
                        {swatch && (
                          <span
                            aria-hidden
                            className="size-4 rounded-full border border-white/30"
                            style={{ backgroundColor: swatch }}
                          />
                        )}
                        {o.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </section>
        ))}

        <button
          type="button"
          onClick={() => void resetToDefault()}
          className="flex min-h-11 items-center justify-center gap-2 rounded-full text-sm font-semibold text-white/60 hover:text-white"
        >
          <RotateCcw className="size-4" /> Reset to the original {character.name}
        </button>
      </main>

      <footer className="fixed inset-x-0 bottom-0 z-20 border-t border-white/[0.06] bg-black/85 px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur-2xl">
        <div className="mx-auto flex max-w-xl flex-col gap-2">
          {error && (
            <p role="alert" className="text-sm text-red-300">
              {error}
            </p>
          )}
          {creating ? (
            <div className="flex justify-center [&>div]:h-auto [&>div]:w-full [&>div]:py-4">
              <PhotoProgress state={creating} label="Creating her new look…" />
            </div>
          ) : preview ? (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void createLook()}
                className="h-14 rounded-full border border-white/15 bg-white/[0.06] font-semibold"
              >
                Try again
              </button>
              <button
                type="button"
                onClick={() => void save(preview)}
                className="h-14 rounded-full bg-white font-semibold text-black"
              >
                Use this look
              </button>
            </div>
          ) : lookChanged ? (
            <button
              type="button"
              disabled={!ready}
              onClick={() => void createLook()}
              className="flex h-14 items-center justify-center gap-2 rounded-full bg-white text-base font-semibold text-black disabled:opacity-50"
            >
              <Sparkles className="size-5" /> Create her new look
            </button>
          ) : (
            <button
              type="button"
              disabled={!ready || !changed}
              onClick={() => void save(saved.portraits)}
              className="h-14 rounded-full bg-white text-base font-semibold text-black disabled:opacity-40"
            >
              {changed ? "Save" : "No changes"}
            </button>
          )}
        </div>
      </footer>
    </div>
  );
}
