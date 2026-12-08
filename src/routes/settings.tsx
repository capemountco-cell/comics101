import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  ImageIcon,
  Plus,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { GlassSheet } from "@/components/GlassSheet";
import { WalletSheet } from "@/components/WalletSheet";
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
import { handleNeedCoins, refreshWallet, useWallet, walletId } from "@/lib/wallet-client";

class UploadCheckError extends Error {}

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
  "tattoos",
];
const SECTIONS: { title: string; keys: PersonaKey[] }[] = [
  { title: "Her look", keys: ["age", "ethnicity", "eyes", "hairStyle", "hairColor"] },
  { title: "Her body", keys: ["body", "bust", "butt", "tattoos"] },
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
    balayage: "#8a6240",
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

const DEFAULT_PORTRAITS = character.referencePhotos;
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
  const wallet = useWallet();
  useEffect(() => void refreshWallet(), []);
  const libraryRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  // Which photo the next picked file replaces (null = add, or replace from the first when full).
  const target = useRef<number | null>(null);
  // The photo whose Replace sheet is open.
  const [sheetIndex, setSheetIndex] = useState<number | null>(null);
  // Photos added here and not saved yet, marked NEW.
  const [added, setAdded] = useState<Set<string>>(new Set());
  const [notice, setNotice] = useState<string | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  function showNotice(text: string) {
    setNotice(text);
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(null), 2200);
  }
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
      navigate({ to: "/welcome" });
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

  const shownCount = shownPortraits.length;
  const newCount = (preview ?? portraits).filter((b) => added.has(b)).length;

  function pick(index: number | null, camera = false) {
    target.current = index;
    setSheetIndex(null);
    (camera ? cameraRef : libraryRef).current?.click();
  }

  async function removePortrait(index: number) {
    setError(null);
    setSheetIndex(null);
    const list = await editablePortraits();
    setPreview(null);
    setPortraits(list.filter((_, i) => i !== index));
    showNotice(`Photo ${index + 1} removed`);
  }

  /** Runs picked photos through upload moderation; keeps the ones that pass. */
  async function allowedOnly(photos: string[]): Promise<string[]> {
    const res = await fetch("/api/upload-check", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ images: photos, walletId: walletId() }),
    }).catch(() => null);
    const data = (await res?.json().catch(() => null)) as {
      results?: { ok: boolean; reason?: string }[];
    } | null;
    if (!res?.ok || !data?.results) {
      throw new UploadCheckError("Couldn't check that photo right now. Try again shortly.");
    }
    const kept = photos.filter((_, i) => data.results?.[i]?.ok);
    const refused = photos.length - kept.length;
    if (refused) {
      setError(
        data.results.some((r) => r.reason === "unchecked")
          ? "Couldn't check that photo right now. Try again shortly."
          : refused === 1 && photos.length === 1
            ? "That photo isn't allowed. Use a clothed, face-and-upper-body AI image."
            : `${refused} of ${photos.length} photos aren't allowed and were skipped.`,
      );
    }
    return kept;
  }

  async function onFiles(input: HTMLInputElement) {
    const files = [...(input.files ?? [])].filter((f) => f.type.startsWith("image/") || !f.type);
    input.value = "";
    if (!files.length) return;
    setError(null);
    setAdding(true);
    try {
      const list = [...(await editablePortraits())];
      const index = target.current;
      if (index !== null && index < list.length) {
        // Replace one photo.
        const [file] = files;
        if (!file) return;
        const [photo] = await allowedOnly([await toPortrait(file)]);
        if (!photo) return;
        list[index] = photo;
        setAdded((a) => new Set(a).add(photo));
        showNotice(`Photo ${index + 1} replaced`);
      } else {
        // Add into free slots; when all three are used, replace from the first.
        const fresh = await allowedOnly(
          await Promise.all(files.slice(0, MAX_PORTRAITS).map((f) => toPortrait(f))),
        );
        if (!fresh.length) return;
        const room = MAX_PORTRAITS - list.length;
        const into = fresh.slice(0, Math.max(room, 0));
        const over = fresh.slice(into.length);
        list.push(...into);
        over.forEach((photo, i) => (list[i] = photo));
        setAdded((a) => new Set([...a, ...fresh]));
        showNotice(
          fresh.length === 1
            ? into.length
              ? "Photo added"
              : "Photo 1 replaced"
            : `${fresh.length} photos added`,
        );
      }
      setPreview(null);
      setPortraits(list);
    } catch (err) {
      setError(
        err instanceof UploadCheckError
          ? err.message
          : "Couldn't read that photo. Try a JPEG or PNG.",
      );
    } finally {
      setAdding(false);
    }
  }

  function undoPhotos() {
    setPreview(null);
    setPortraits(saved.portraits);
    setAdded(new Set());
    setError(null);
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
          walletId: walletId(),
        }),
      });
      if (await handleNeedCoins(res, "look")) return;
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
      if (wallet.enabled) void refreshWallet();
    }
  }

  async function save(portraits: string[]) {
    setAdded(new Set());
    await saveCustomization({ persona: draft, portraits });
    navigate({ to: "/" });
  }

  async function resetToDefault() {
    if (!window.confirm(`Reset her to the original ${character.name}?`)) return;
    await clearCustomization();
    navigate({ to: "/" });
  }

  const chip = (on: boolean) =>
    `inline-flex min-h-10 items-center gap-2 rounded-full border px-3.5 text-[13.5px] font-bold transition ${
      on
        ? "border-[#7B2FF2] bg-[#7B2FF2] text-white"
        : "border-[#F4F3F9] bg-[#F4F3F9] text-[#111] hover:bg-[#ECEAF4]"
    }`;

  return (
    <div
      className="min-h-dvh bg-[#EEEDF6] text-[#111]"
      style={{ fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif" }}
    >
      <header className="sticky top-0 z-10 flex items-center gap-3 bg-[#EEEDF6]/90 px-4 pb-2.5 pt-[max(1rem,env(safe-area-inset-top))] backdrop-blur-2xl">
        <Link
          to="/"
          aria-label="Back to chat"
          className="grid size-11 place-items-center rounded-full bg-white text-[#111] shadow-[0_2px_8px_rgba(40,20,90,.08)]"
        >
          <ChevronLeft className="size-5" strokeWidth={2.6} />
        </Link>
        <h1 className="text-[26px] font-extrabold tracking-tight">Customize her</h1>
      </header>

      <main className="mx-auto flex max-w-xl flex-col gap-3 px-4 pb-40 pt-1.5">
        <a
          href="/discover?filters=1"
          className="flex h-[64px] items-center gap-3 rounded-[20px] bg-white px-4 text-[15px] font-extrabold text-[#111] no-underline shadow-[0_2px_8px_rgba(40,20,90,.08)] transition active:scale-[0.99]"
        >
          <span className="grid size-[34px] place-items-center rounded-full bg-[#F3EEFF] text-[#7B2FF2]">
            <SlidersHorizontal className="size-[18px]" strokeWidth={2.4} />
          </span>
          <span className="flex flex-1 flex-col">
            <span>Choose your type</span>
            <span className="text-[12px] font-semibold text-[#5B5670]">
              Age, hair, body &amp; personality
            </span>
          </span>
          <ChevronRight className="size-5 text-[#B9B6C6]" strokeWidth={2.6} />
        </a>
        <section
          aria-labelledby="photos-title"
          className="flex flex-col gap-3.5 rounded-[22px] bg-white p-4 shadow-[0_2px_8px_rgba(40,20,90,.08)]"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex flex-col gap-0.5">
              <h2 id="photos-title" className="text-[17px] font-extrabold">
                Her photos
              </h2>
              <span className="text-[12.5px] font-semibold text-[#5B5670]">
                {shownCount} of {MAX_PORTRAITS} ·{" "}
                {preview
                  ? "her new look"
                  : newCount
                    ? `${newCount} new, not saved yet`
                    : shownCount < MAX_PORTRAITS
                      ? "add one more for a better likeness"
                      : "tap one to replace it"}
              </span>
            </div>
            {portraitsChanged && !preview ? (
              <button
                type="button"
                onClick={undoPhotos}
                className="h-10 shrink-0 rounded-full bg-[#F3EEFF] px-4 text-[13.5px] font-extrabold text-[#7B2FF2]"
              >
                Undo
              </button>
            ) : (
              <button
                type="button"
                disabled={!ready || adding || !!creating}
                onClick={() => pick(null)}
                className="flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-[#7B2FF2] px-3.5 text-[13.5px] font-extrabold text-white disabled:opacity-50"
              >
                <Upload className="size-4" strokeWidth={2.2} /> {adding ? "Adding…" : "Upload"}
              </button>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2">
            {(preview ?? (portraits.length ? portraits : null))?.map((b, i) => (
              <PhotoCard
                key={`${i}-${b.slice(-24)}`}
                src={`data:image/jpeg;base64,${b}`}
                index={i}
                isNew={added.has(b)}
                disabled={!!creating}
                onOpen={() => setSheetIndex(i)}
              />
            )) ??
              DEFAULT_PORTRAITS.map((src, i) => (
                <PhotoCard
                  key={src}
                  src={src}
                  index={i}
                  isNew={false}
                  disabled={!!creating}
                  onOpen={() => setSheetIndex(i)}
                />
              ))}
            {shownCount < MAX_PORTRAITS && !creating && (
              <button
                type="button"
                disabled={!ready || adding}
                onClick={() => pick(null)}
                className="flex h-[148px] flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[#CFC8E6] bg-[#F8F6FD] text-[12.5px] font-extrabold text-[#7B2FF2] disabled:opacity-50"
              >
                <span className="grid size-9 place-items-center rounded-full bg-[#7B2FF2] text-white">
                  <Plus className="size-5" strokeWidth={2.4} />
                </span>
                {adding ? "Adding…" : "Add photo"}
              </button>
            )}
          </div>
          <input
            ref={libraryRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => void onFiles(e.currentTarget)}
          />
          <input
            ref={cameraRef}
            type="file"
            accept="image/*"
            capture="user"
            className="hidden"
            onChange={(e) => void onFiles(e.currentTarget)}
          />
          <p className="text-[12.5px] font-semibold leading-relaxed text-[#5B5670]">
            {preview
              ? "Her new look. Use it, or try again for different portraits."
              : newCount
                ? "Save to use the new photos. Set her look below to match them, like hair colour and eyes."
                : "Every photo she sends is based on these. Use AI-generated images, not photos of real people. A clear face and upper body work best."}
          </p>
        </section>

        <section
          aria-labelledby="closeness-title"
          className="flex flex-col gap-3 rounded-[22px] bg-white p-4 shadow-[0_2px_8px_rgba(40,20,90,.08)]"
        >
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="closeness-title" className="text-[15px] font-extrabold">
              How close to her photos
            </h2>
            <span className="text-sm font-extrabold text-[#7B2FF2]">
              {CLOSENESS[closenessIndex]?.label}
            </span>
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
            className="h-11 w-full cursor-pointer accent-[#7B2FF2]"
          />
          <div className="-mt-2 flex justify-between text-[12.5px] font-bold text-[#5B5670]">
            {CLOSENESS.map((c, i) => (
              <button
                key={c.id}
                type="button"
                onClick={() => chooseCloseness(i)}
                className={`min-h-8 ${i === closenessIndex ? "font-extrabold text-[#7B2FF2]" : ""}`}
              >
                {c.label}
              </button>
            ))}
          </div>
          <p className="text-[12.5px] font-semibold leading-relaxed text-[#5B5670]">
            {CLOSENESS[closenessIndex]?.hint} Used when you create her new look.
          </p>
        </section>

        <label className="flex flex-col gap-2 text-xs font-extrabold uppercase tracking-[0.12em] text-[#5B5670] rounded-[22px] bg-white p-4 shadow-[0_2px_8px_rgba(40,20,90,.08)]">
          Name
          <input
            value={draft.name}
            maxLength={20}
            onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
            className="h-12 rounded-[14px] bg-[#F4F3F9] px-3.5 text-base font-bold normal-case tracking-normal text-[#111] outline-none focus:ring-2 focus:ring-[#7B2FF2]/40"
          />
        </label>

        {SECTIONS.map((section) => (
          <section
            key={section.title}
            className="flex flex-col gap-4 rounded-[22px] bg-white p-4 shadow-[0_2px_8px_rgba(40,20,90,.08)]"
          >
            <h2 className="text-xs font-extrabold tracking-[0.12em] text-[#5B5670]">
              {section.title.toUpperCase()}
            </h2>
            {section.keys.map((key) => (
              <div
                key={key}
                role="group"
                aria-label={PERSONA_LABELS[key]}
                className="flex flex-col gap-2.5"
              >
                <span className="text-sm font-extrabold">{PERSONA_LABELS[key]}</span>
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
                            className="size-3.5 rounded-full border border-black/15"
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
          className="flex min-h-11 items-center justify-center gap-2 rounded-xl text-sm font-bold text-[#5B5670] hover:text-[#111]"
        >
          <RotateCcw className="size-4" /> Reset to the original {character.name}
        </button>
      </main>

      <GlassSheet
        open={sheetIndex !== null}
        onClose={() => setSheetIndex(null)}
        labelledBy="replace-title"
      >
        {sheetIndex !== null && (
          <>
            <div className="flex items-center gap-3.5 pr-12">
              <img
                src={shownPortraits[sheetIndex]}
                alt={`Photo ${sheetIndex + 1}`}
                className="h-[72px] w-14 rounded-xl object-cover"
              />
              <div className="flex flex-col gap-0.5">
                <h2 id="replace-title" className="text-lg font-semibold">
                  Replace photo {sheetIndex + 1}
                </h2>
                <span className="text-[13px] text-[#5B5670]">
                  Pick a new photo to put in its place.
                </span>
              </div>
            </div>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => pick(sheetIndex)}
                className="flex h-14 items-center justify-center gap-2.5 rounded-full bg-[#7B2FF2] text-base font-semibold text-white"
              >
                <ImageIcon className="size-5" strokeWidth={2} /> Choose from photos
              </button>
              <button
                type="button"
                onClick={() => pick(sheetIndex, true)}
                className="flex h-14 items-center justify-center gap-2.5 rounded-full border border-[#E4E1F0] bg-[#F4F3FA] text-base font-semibold"
              >
                <Camera className="size-5" strokeWidth={1.9} /> Take a photo
              </button>
              <button
                type="button"
                onClick={() => void removePortrait(sheetIndex)}
                className="flex h-12 items-center justify-center gap-2.5 rounded-xl text-[15px] font-semibold text-[#C8264F]"
              >
                <Trash2 className="size-[18px]" strokeWidth={1.9} /> Remove this photo
              </button>
              <button
                type="button"
                onClick={() => setSheetIndex(null)}
                className="h-11 text-[15px] font-semibold text-[#5B5670]"
              >
                Cancel
              </button>
            </div>
          </>
        )}
      </GlassSheet>

      {notice && (
        <div
          role="status"
          className="pointer-events-none fixed inset-x-0 bottom-[calc(6.5rem+env(safe-area-inset-bottom))] z-30 flex justify-center"
        >
          <span className="flex items-center gap-2 rounded-full bg-white px-4 py-2 text-[13px] font-semibold text-black shadow-lg">
            <Check className="size-4" strokeWidth={2.4} /> {notice}
          </span>
        </div>
      )}

      <footer className="fixed inset-x-0 bottom-0 z-20 bg-gradient-to-b from-[#EEEDF6]/0 via-[#EEEDF6] to-[#EEEDF6] px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-5">
        <div className="mx-auto flex max-w-xl flex-col gap-2">
          {error && (
            <p role="alert" className="text-sm font-semibold text-[#C0262D]">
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
                className="h-14 rounded-full bg-white font-extrabold text-[#111] shadow-[0_2px_8px_rgba(40,20,90,.08)]"
              >
                Try again
              </button>
              <button
                type="button"
                onClick={() => void save(preview)}
                className="h-14 rounded-full bg-[#7B2FF2] font-extrabold text-white"
              >
                Use this look
              </button>
            </div>
          ) : portraitsChanged ? (
            <button
              type="button"
              disabled={!ready || adding}
              onClick={() => void save(portraits)}
              className="h-14 rounded-full bg-[#7B2FF2] text-base font-extrabold text-white disabled:opacity-40"
            >
              Save her photos
            </button>
          ) : lookChanged ? (
            <button
              type="button"
              disabled={!ready}
              onClick={() => void createLook()}
              className="flex h-14 items-center justify-center gap-2 rounded-full bg-[#7B2FF2] text-base font-extrabold text-white disabled:opacity-50"
            >
              <Sparkles className="size-5" /> Create her new look
              {wallet.enabled && (
                <span className="text-sm font-semibold text-white/75">
                  · {wallet.prices.look} coins
                </span>
              )}
            </button>
          ) : (
            <button
              type="button"
              disabled={!ready || !changed}
              onClick={() => void save(saved.portraits)}
              className="h-14 rounded-full bg-[#7B2FF2] text-base font-extrabold text-white disabled:bg-[#DCD8E8] disabled:text-[#5B5670]"
            >
              {changed ? "Save" : "No changes"}
            </button>
          )}
        </div>
      </footer>

      <WalletSheet name={draft.name || character.name} />
    </div>
  );
}

function PhotoCard({
  src,
  index,
  isNew,
  disabled,
  onOpen,
}: {
  src: string;
  index: number;
  isNew: boolean;
  disabled: boolean;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={`Replace photo ${index + 1}`}
      disabled={disabled}
      onClick={onOpen}
      className={`relative block h-[148px] overflow-hidden rounded-2xl text-left active:scale-[0.98] disabled:active:scale-100 ${
        isNew ? "outline outline-2 outline-offset-2 outline-[#7B2FF2]" : ""
      }`}
    >
      <img src={src} alt="" className="size-full object-cover" />
      {isNew && (
        <span className="absolute left-1.5 top-1.5 rounded-full bg-[#7B2FF2] px-2.5 py-1 text-[11px] font-extrabold tracking-wide text-white">
          NEW
        </span>
      )}
      {!disabled && (
        <span className="absolute inset-x-1.5 bottom-1.5 flex h-[30px] items-center justify-center gap-1.5 rounded-full bg-white/95 text-xs font-extrabold text-[#111]">
          <RefreshCw className="size-3.5" strokeWidth={2.2} /> Replace
        </span>
      )}
    </button>
  );
}
