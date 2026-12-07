// Order a personal photo (and voice note): she holds a handwritten note with your name in a
// scene you pick. No customer photos are uploaded or used.
import { Mic, PenLine } from "lucide-react";
import { useState, type FormEvent } from "react";

import { GlassSheet } from "@/components/GlassSheet";
import {
  CUSTOM_SCENE_MAX,
  MESSAGE_MAX,
  NAME_MAX,
  PERSONAL_SCENES,
  PERSONAL_TIERS,
  cleanName,
  type PersonalTier,
} from "@/lib/personal";

export type PersonalOrderInput = {
  tier: PersonalTier;
  name: string;
  sceneId: string;
  sceneLabel: string;
  customScene: string;
  message: string;
};

type Props = {
  open: boolean;
  onClose: () => void;
  /** Her name (she may be customized). */
  name: string;
  /** Prefills the note with the name she knows them by. */
  defaultName?: string | null;
  balance?: number;
  coinsEnabled?: boolean;
  busy?: boolean;
  onOrder: (order: PersonalOrderInput) => void;
};

export function PersonalSheet({
  open,
  onClose,
  name,
  defaultName,
  balance,
  coinsEnabled,
  busy,
  onOrder,
}: Props) {
  const [tier, setTier] = useState<PersonalTier>("quick");
  const [noteName, setNoteName] = useState(defaultName ?? "");
  const [sceneId, setSceneId] = useState(PERSONAL_SCENES[0]!.id);
  const [customScene, setCustomScene] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);

  const chosen = PERSONAL_TIERS.find((t) => t.id === tier)!;

  function submit(e: FormEvent) {
    e.preventDefault();
    const clean = cleanName(noteName);
    if (!clean) return setError("Enter the name for her note (letters only).");
    if (sceneId === "custom" && !customScene.trim()) return setError("Describe your scene.");
    setError(null);
    const preset = PERSONAL_SCENES.find((s) => s.id === sceneId);
    onOrder({
      tier,
      name: clean,
      sceneId,
      sceneLabel: preset?.label ?? customScene.trim(),
      customScene: sceneId === "custom" ? customScene.trim() : "",
      message: tier === "full" ? message.trim() : "",
    });
  }

  const chip = (active: boolean) =>
    `flex h-10 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-sm font-semibold transition active:scale-[0.97] ${
      active
        ? "border-[#7B2FF2] bg-[#7B2FF2] text-white"
        : "border-[#E4E1F0] bg-[#F4F3FA] text-[#111] hover:bg-[#F4F3FA]"
    }`;

  return (
    <GlassSheet open={open} onClose={onClose} labelledBy="personal-title">
      <form onSubmit={submit} className="-mx-6 flex min-h-0 flex-col">
        {/* The fields scroll; the order button stays pinned at full size below them. */}
        <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-6 pb-4">
          <div className="flex flex-col gap-1 pr-12">
            <h2 id="personal-title" className="text-2xl font-semibold tracking-tight">
              A personal photo from {name}
            </h2>
            <p className="text-sm leading-snug text-[#5B5670]">
              She holds up a handwritten note with your name, in the scene you pick.
            </p>
          </div>

          <div role="radiogroup" aria-label="Package" className="grid grid-cols-2 gap-2.5">
            {PERSONAL_TIERS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="radio"
                aria-checked={tier === t.id}
                onClick={() => setTier(t.id)}
                className={`flex flex-col gap-1 rounded-2xl border p-3.5 text-left transition active:scale-[0.99] ${
                  tier === t.id
                    ? "border-[#7B2FF2] bg-[#F1E9FE]"
                    : "border-[#E4E1F0] bg-[#F4F3FA] hover:bg-[#F4F3FA]"
                }`}
              >
                <span className="flex items-center gap-1.5 text-base font-semibold">
                  {t.id === "full" ? (
                    <Mic className="size-4" strokeWidth={2} />
                  ) : (
                    <PenLine className="size-4" strokeWidth={2} />
                  )}
                  {t.label}
                </span>
                <span className="text-xs leading-snug text-[#5B5670]">{t.detail}</span>
                <span className="mt-1 text-sm font-semibold text-[#e9c46a]">{t.cost} coins</span>
              </button>
            ))}
          </div>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold tracking-[0.2em] text-[#5B5670]">
              NAME ON HER NOTE
            </span>
            <input
              value={noteName}
              maxLength={NAME_MAX}
              onChange={(e) => setNoteName(e.target.value)}
              placeholder="Your name"
              autoComplete="given-name"
              className="h-12 rounded-2xl border border-[#E4E1F0] bg-[#F4F3FA] px-4 text-base outline-none placeholder:text-[#8A86A0] focus:border-[#7B2FF2]/60"
            />
          </label>

          <fieldset className="flex flex-col gap-1.5">
            <legend className="mb-1.5 text-xs font-semibold tracking-[0.2em] text-[#5B5670]">
              SCENE
            </legend>
            <div className="flex flex-wrap gap-2">
              {PERSONAL_SCENES.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  aria-pressed={sceneId === s.id}
                  onClick={() => setSceneId(s.id)}
                  className={chip(sceneId === s.id)}
                >
                  <span aria-hidden>{s.emoji}</span> {s.label}
                </button>
              ))}
              <button
                type="button"
                aria-pressed={sceneId === "custom"}
                onClick={() => setSceneId("custom")}
                className={chip(sceneId === "custom")}
              >
                <span aria-hidden>✨</span> Your idea
              </button>
            </div>
            {sceneId === "custom" && (
              <input
                aria-label="Your scene"
                value={customScene}
                maxLength={CUSTOM_SCENE_MAX}
                onChange={(e) => setCustomScene(e.target.value)}
                placeholder="e.g. a ski lodge by the fire, snowy window behind her"
                className="mt-1 h-12 rounded-2xl border border-[#E4E1F0] bg-[#F4F3FA] px-4 text-base outline-none placeholder:text-[#8A86A0] focus:border-[#7B2FF2]/60"
              />
            )}
          </fieldset>

          {tier === "full" && (
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold tracking-[0.2em] text-[#5B5670]">
                WHAT SHOULD SHE SAY?
              </span>
              <textarea
                value={message}
                maxLength={MESSAGE_MAX}
                rows={2}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="e.g. Happy birthday, wish I was there to celebrate with you"
                className="resize-none rounded-2xl border border-[#E4E1F0] bg-[#F4F3FA] px-4 py-3 text-base outline-none placeholder:text-[#8A86A0] focus:border-[#7B2FF2]/60"
              />
              <span className="text-xs text-[#5B5670]">
                She says your name and puts your message in her own words.
              </span>
            </label>
          )}
        </div>

        <div className="flex shrink-0 flex-col gap-2.5 border-t border-[#E4E1F0] px-6 pt-3.5">
          {error && (
            <p role="alert" className="text-center text-sm text-[#C8264F]">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={busy}
            className="flex h-[54px] shrink-0 items-center justify-center gap-2 rounded-full bg-[#7B2FF2] px-5 text-base font-semibold text-white transition active:scale-[0.98] disabled:opacity-50"
          >
            {busy ? "She's on it…" : `Order for ${chosen.cost} coins`}
          </button>
          {coinsEnabled && typeof balance === "number" && (
            <p className="text-center text-xs text-[#5B5670]">
              You have {balance} coins · 18+ only · your coins come back if it doesn&apos;t work out
            </p>
          )}
        </div>
      </form>
    </GlassSheet>
  );
}
