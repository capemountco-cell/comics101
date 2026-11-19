import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, ImagePlus, RotateCcw, Sparkles, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { PhotoProgress } from "@/components/PhotoProgress";
import { character } from "@/lib/character";
import { drainSSE } from "@/lib/companion";
import {
  ageConfirmed,
  clearCustomization,
  loadCustomization,
  openCurrentChat,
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
// The photo service uses at most 3 reference images.
const MAX_PORTRAITS = 3;
const MAX_SIDE = 1024;

/** Loads an image (file or URL), shrinks it to at most 1024px and returns base64 JPEG. */
async function toPortrait(source: Blob | string): Promise<string> {
  const url = typeof source === "string" ? source : URL.createObjectURL(source);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("no canvas");
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.86).replace(/^data:image\/jpeg;base64,/, "");
  } finally {
    if (typeof source !== "string") URL.revokeObjectURL(url);
  }
}

// "How close to her photos": how far a new look may move away from her current photos.
const CLOSENESS = [
  { id: "subtle", label: "Subtle", hint: "Keeps her face. Only what you change, gently." },
  {
    id: "balanced",
    label: "Balanced",
    hint: "Clearly your changes, still shaped by her photos.",
  },
  { id: "full", label: "Full change", hint: "A new woman built from your choices." },
] as const;
type Closeness = (typeof CLOSENESS)[number]["id"];
const CLOSENESS_KEY = "elena.closeness";

function loadCloseness(): Closeness {
  try {
    const v = localStorage.getItem(CLOSENESS_KEY);
    if (v === "subtle" || v === "full") return v;
  } catch {
    // ignore
  }
  return "balanced";
}

const samePortraits = (a: string[], b: string[]) =>
  a.length === b.length && a.every((x, i) => x === b[i]);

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
  // Her reference portraits as edited here (empty = the original photos).
  const [portraits, setPortraits] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [closeness, setCloseness] = useState<Closeness>("balanced");
  useEffect(() => setCloseness(loadCloseness()), []);
  const closenessIndex = CLOSENESS.findIndex((c) => c.id === closeness);

  function chooseCloseness(index: number) {
    const c = CLOSENESS[index]?.id ?? "balanced";
    setCloseness(c);
    try {
      localStorage.setItem(CLOSENESS_KEY, c);
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    if (!ageConfirmed()) {
      navigate({ to: "/" });
      return;
    }
    (async () => {
      await openCurrentChat();
      const c = await loadCustomization();
      const s = { persona: c?.persona ?? DEFAULT_PERSONA, portraits: c?.portraits ?? [] };
      setSaved(s);
      setDraft(s.persona);
      setPortraits(s.portraits);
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
  const portraitsChanged = !samePortraits(portraits, saved.portraits);
  const shownPortraits = preview
    ? preview.map((b) => `data:image/jpeg;base64,${b}`)
    : portraits.length
      ? portraits.map((b) => `data:image/jpeg;base64,${b}`)
      : DEFAULT_PORTRAITS;

  // Editing starts from what's shown: a new look's preview, her custom photos, or the originals.
  async function editablePortraits(): Promise<string[]> {
    if (preview) return preview;
    if (portraits.length) return portraits;
    return Promise.all(DEFAULT_PORTRAITS.map((u) => toPortrait(u)));
  }

  async function removePortrait(index: number) {
    setError(null);
    const list = await editablePortraits();
    setPreview(null);
    setPortraits(list.filter((_, i) => i !== index));
  }

  async function addPortraits(files: FileList | null) {
    if (!files?.length) return;
    setError(null);
    setAdding(true);
    try {
      const list = await editablePortraits();
      const room = MAX_PORTRAITS - list.length;
      const picked = [...files].filter((f) => f.type.startsWith("image/") || !f.type);
      if (room <= 0) {
        setError(`She can have up to ${MAX_PORTRAITS} photos. Remove one first.`);
        return;
      }
      const added = await Promise.all(picked.slice(0, room).map((f) => toPortrait(f)));
      setPreview(null);
      setPortraits([...list, ...added]);
      if (picked.length > room)
        setError(`Only ${MAX_PORTRAITS} photos fit, so some were left out.`);
    } catch {
      setError("Couldn't read that photo. Try a JPEG or PNG.");
    } finally {
      setAdding(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function createLook() {
    setError(null);
    setPreview(null);
    // A new ethnicity makes the two portraits one after the other, so it takes longer.
    const fresh = draft.ethnicity !== saved.persona.ethnicity || closeness === "full";
    setCreating({ ...newProgress(), expectMs: fresh ? 60000 : 30000 });
    try {
      const res = await fetch("/api/portrait", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          persona: draft,
          references: portraits,
          basePersona: saved.persona,
          closeness,
        }),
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
            {shownPortraits.map((src, i) => (
              <div key={`${i}-${src.slice(-40)}`} className="relative h-44 w-36 shrink-0">
                <img
                  src={src}
                  alt={`Her reference portrait ${i + 1}`}
                  className="size-full rounded-2xl object-cover"
                />
                {!creating && (
                  <button
                    type="button"
                    aria-label={`Remove portrait ${i + 1}`}
                    onClick={() => void removePortrait(i)}
                    className="absolute right-1.5 top-1.5 grid size-8 place-items-center rounded-full bg-black/65 text-white backdrop-blur-md transition hover:bg-black/85"
                  >
                    <X className="size-4" strokeWidth={2.25} />
                  </button>
                )}
              </div>
            ))}
            {shownPortraits.length < MAX_PORTRAITS && !creating && (
              <button
                type="button"
                disabled={!ready || adding}
                onClick={() => fileRef.current?.click()}
                className="flex h-44 w-36 shrink-0 flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-white/25 bg-white/[0.03] text-sm font-semibold text-white/80 transition hover:bg-white/[0.07] disabled:opacity-50"
              >
                <ImagePlus className="size-6" strokeWidth={1.75} />
                {adding ? "Adding…" : "Add photo"}
              </button>
            )}
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => void addPortraits(e.target.files)}
            />
          </div>
          <p className="mt-2 text-xs leading-relaxed text-white/55">
            {preview
              ? "Her new look. Use it, or try again for different portraits."
              : `Every photo she sends is based on these portraits. Remove any, or add your own (up to ${MAX_PORTRAITS}). A clear face and upper body work best. Use AI-generated images only, not photos of real people. Set her look below to match.`}
          </p>
        </section>

        <section aria-labelledby="closeness-title" className="flex flex-col gap-3">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="closeness-title" className="text-sm font-semibold text-white/80">
              How close to her photos
            </h2>
            <span className="text-sm font-semibold">{CLOSENESS[closenessIndex]?.label}</span>
          </div>
          <input
            type="range"
            min={0}
            max={CLOSENESS.length - 1}
            step={1}
            value={closenessIndex}
            aria-labelledby="closeness-title"
            aria-valuetext={CLOSENESS[closenessIndex]?.label}
            onChange={(e) => chooseCloseness(Number(e.target.value))}
            className="h-11 w-full cursor-pointer accent-white"
          />
          <div className="-mt-2 flex justify-between text-xs font-semibold text-white/50">
            {CLOSENESS.map((c, i) => (
              <button
                key={c.id}
                type="button"
                onClick={() => chooseCloseness(i)}
                className={`min-h-8 ${i === closenessIndex ? "text-white" : ""}`}
              >
                {c.label}
              </button>
            ))}
          </div>
          <p className="text-xs leading-relaxed text-white/55">
            {CLOSENESS[closenessIndex]?.hint} Used when you create her new look.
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
          ) : portraitsChanged ? (
            <button
              type="button"
              disabled={!ready || adding}
              onClick={() => void save(portraits)}
              className="h-14 rounded-full bg-white text-base font-semibold text-black disabled:opacity-40"
            >
              Save her photos
            </button>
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
