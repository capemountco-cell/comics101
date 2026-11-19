import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";

import { character } from "@/lib/character";
import { ageConfirmed, confirmAge, requestPersistence } from "@/lib/device";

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

  useEffect(() => {
    if (ageConfirmed()) navigate({ to: "/chat" });
  }, [navigate]);

  function enter() {
    confirmAge();
    void requestPersistence();
    navigate({ to: "/chat" });
  }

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
            onClick={enter}
            className="h-14 rounded-full bg-white text-base font-semibold tracking-tight text-black shadow-[0_10px_40px_-10px_rgba(255,255,255,0.4)] transition hover:bg-white/95 active:scale-[0.98]"
          >
            I'm 18+ · Start chatting
          </button>
          <p className="text-center text-xs leading-relaxed text-white/55">
            Adults only. {character.name} is a fictional AI character.
            <br />
            No sign-up. Your chats stay on this device.
          </p>
        </div>
      </div>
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
