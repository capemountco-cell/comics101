import { useEffect } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";

import { APP_NAME, character } from "@/lib/character";
import { confirmAge, requestPersistence } from "@/lib/device";

export const Route = createFileRoute("/welcome")({
  head: () => ({
    meta: [
      { title: `${APP_NAME} · 18+` },
      { name: "description", content: character.tagline },
      // The public landing page: the one page search engines should index.
      { name: "robots", content: "index, follow" },
      // This page is dark, so Safari's bars are too.
      { name: "theme-color", content: "#0e0e0f" },
      { property: "og:title", content: `${APP_NAME} · 18+` },
      { property: "og:description", content: character.tagline },
      { property: "og:url", content: "/welcome" },
    ],
    links: [{ rel: "canonical", href: "/welcome" }],
  }),
  component: Landing,
});

function Landing() {
  const navigate = useNavigate();

  // Dark page behind Safari's bars while this page shows.
  useEffect(() => {
    document.documentElement.classList.add("page-dark");
    return () => document.documentElement.classList.remove("page-dark");
  }, []);

  function enter() {
    confirmAge();
    void requestPersistence();
    navigate({ to: "/" });
  }

  return (
    <main className="relative h-dvh overflow-hidden bg-[#0e0e0f] font-sans text-white">
      <Collage />
      <div
        aria-hidden
        className="absolute inset-x-0 bottom-0 h-[68%] bg-gradient-to-t from-black from-30% via-black/80 to-transparent"
      />

      <header className="absolute inset-x-5 top-[max(1.5rem,env(safe-area-inset-top))] flex items-center justify-between">
        <span className="bg-white px-2 pb-0.5 pt-px font-display text-[22px] leading-tight tracking-wide text-black">
          {APP_NAME.toUpperCase()}
        </span>
        <span className="rounded-full border border-[#262628] bg-[#171718] px-3 py-1.5 text-[13px] font-semibold text-white/90 backdrop-blur-2xl">
          18+
        </span>
      </header>

      <div className="absolute inset-x-5 bottom-8 mx-auto flex max-w-xl flex-col gap-8 sm:inset-x-10">
        <section className="flex flex-col gap-3.5">
          <span className="text-[11px] font-semibold tracking-[0.25em] text-white/65">
            FICTIONAL · ON-DEVICE · NO ACCOUNT
          </span>
          <h1 className="text-[40px] font-semibold leading-[1.05] tracking-tight sm:text-6xl">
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

/** Tilted grid of her 12 photos behind the landing page. */
function Collage() {
  return (
    <div aria-hidden className="absolute inset-0 overflow-hidden bg-[#0a0a0a]">
      <div className="absolute left-1/2 top-[-18%] grid w-[160%] max-w-[1100px] -translate-x-1/2 -rotate-[8deg] grid-cols-3 gap-3.5 sm:w-[120%] sm:grid-cols-4">
        {character.collage.map((src, i) => (
          <div key={src} className="aspect-[3/4] overflow-hidden rounded-2xl bg-[#2a2420]">
            <img
              src={src}
              alt=""
              loading={i < 6 ? "eager" : "lazy"}
              decoding="async"
              className="size-full object-cover object-[50%_25%]"
            />
          </div>
        ))}
      </div>
    </div>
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
