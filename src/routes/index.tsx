import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";

import { GlassSheet } from "@/components/GlassSheet";
import { character } from "@/lib/character";
import { MIN_USER_AGE, isAdult } from "@/lib/companion";
import { loadProfile, requestPersistence, saveProfile } from "@/lib/device";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: `${character.name} · 18+` },
      { name: "description", content: character.tagline },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Landing,
});

function Landing() {
  const navigate = useNavigate();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [name, setName] = useState("");
  const [birthdate, setBirthdate] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const p = loadProfile();
    if (p && isAdult(p.birthdate)) navigate({ to: "/chat" });
  }, [navigate]);

  function enter(e: FormEvent) {
    e.preventDefault();
    if (!isAdult(birthdate)) {
      setError(`You must be ${MIN_USER_AGE} or older to continue.`);
      return;
    }
    if (!agreed) {
      setError("Please confirm the statement above.");
      return;
    }
    saveProfile({ name: name.trim() || null, birthdate, confirmedAt: new Date().toISOString() });
    void requestPersistence();
    navigate({ to: "/chat" });
  }

  const field =
    "h-12 w-full rounded-2xl border border-white/10 bg-white/5 px-4 text-[15px] text-white outline-none placeholder:text-white/40 focus:border-white/30 [color-scheme:dark]";

  return (
    <main className="relative h-dvh overflow-hidden bg-black font-sans text-white">
      <PhotoBackdrop />
      <div
        aria-hidden
        className="absolute inset-x-0 bottom-0 h-[70%] bg-gradient-to-t from-black from-20% via-black/70 to-transparent"
      />

      <header className="absolute inset-x-5 top-6 flex items-center justify-between">
        <span className="bg-white px-2 pb-0.5 pt-px font-display text-[22px] leading-tight tracking-wide text-black">
          {character.name.toUpperCase()}
        </span>
        <span className="rounded-full border border-white/10 bg-white/[0.06] px-3 py-1.5 text-[13px] font-semibold text-white/90 backdrop-blur-2xl">
          18+
        </span>
      </header>

      <div className="absolute inset-x-5 bottom-8 mx-auto flex max-w-xl flex-col gap-8 sm:inset-x-10">
        <section className="flex flex-col gap-3.5">
          <span className="text-[11px] tracking-[0.25em] text-white/60">FICTIONAL · 18+</span>
          <h1 className="text-[40px] font-extrabold leading-[1.05] tracking-tight sm:text-6xl">
            Someone who actually
            <br />
            <span className="text-white/60">remembers you.</span>
          </h1>
          <p className="max-w-sm text-[15px] leading-relaxed text-white/75">
            She texts like a real person, never forgets what you tell her, and sends a pic when you
            ask.
          </p>
        </section>

        <div className="flex flex-col gap-4">
          <button
            type="button"
            onClick={() => setSheetOpen(true)}
            className="h-14 rounded-full bg-white text-base font-semibold tracking-tight text-black shadow-[0_10px_40px_-10px_rgba(255,255,255,0.4)] transition hover:bg-white/95 active:scale-[0.98]"
          >
            Start chatting
          </button>
          <p className="text-center text-xs text-white/55">
            No account. Everything is saved only on this device.
          </p>
        </div>
      </div>

      <GlassSheet open={sheetOpen} onClose={() => setSheetOpen(false)} labelledBy="age-title">
        <div className="flex flex-col gap-1.5 pr-12">
          <span className="text-[11px] tracking-[0.25em] text-white/55">18+ ONLY</span>
          <h2 id="age-title" className="text-[26px] font-extrabold tracking-tight">
            Quick age check
          </h2>
        </div>
        <form onSubmit={enter} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1.5 text-[13px] text-white/70">
            What should she call you? (optional)
            <input
              className={field}
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={40}
              autoComplete="nickname"
              placeholder="Your name"
            />
          </label>
          <label className="flex flex-col gap-1.5 text-[13px] text-white/70">
            Date of birth
            <input
              className={field}
              type="date"
              required
              value={birthdate}
              onChange={(e) => setBirthdate(e.target.value)}
            />
          </label>
          <label className="mt-1 flex items-start gap-2.5 text-[13px] leading-snug text-white/70">
            <input
              type="checkbox"
              className="mt-0.5 size-[18px] accent-white"
              checked={agreed}
              onChange={(e) => setAgreed(e.target.checked)}
            />
            I'm {MIN_USER_AGE} or older, I want adult-themed content, and I understand{" "}
            {character.name} is a fictional AI character.
          </label>
          {error && (
            <p role="alert" className="text-sm text-red-300">
              {error}
            </p>
          )}
          <button
            type="submit"
            className="mt-2 h-14 rounded-full bg-white text-base font-semibold text-black shadow-[0_10px_40px_-10px_rgba(255,255,255,0.4)] transition hover:bg-white/95 active:scale-[0.98]"
          >
            Enter
          </button>
        </form>
      </GlassSheet>
    </main>
  );
}

/** Full-bleed backdrop. Shows her latest photo when given one, a warm tone otherwise. */
export function PhotoBackdrop({
  src,
  blurred = false,
}: {
  src?: string | null | undefined;
  blurred?: boolean;
}) {
  return (
    <div aria-hidden className="absolute inset-0">
      {src ? (
        <img
          src={src}
          alt=""
          className={`size-full object-cover ${blurred ? "scale-110 blur-2xl" : ""}`}
        />
      ) : (
        <div className="size-full bg-[#3b2a22] shadow-[inset_0_0_220px_40px_rgba(0,0,0,0.85)]" />
      )}
      {blurred && <div className="absolute inset-0 bg-black/60" />}
    </div>
  );
}
