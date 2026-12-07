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
    // Straight to Discover; the chat opens from there.
    navigate({ to: "/discover" });
  }

  return (
    <main className="relative h-dvh overflow-hidden bg-[#0e0e0f] font-sans text-white">
      {/* Her portrait, full screen, fading to black behind the button. */}
      <img
        src={character.referencePhotos[0]}
        alt=""
        aria-hidden
        decoding="async"
        className="absolute inset-0 size-full object-cover object-[50%_30%]"
      />
      <div
        aria-hidden
        className="absolute inset-x-0 bottom-0 h-[55%] bg-gradient-to-t from-black from-25% via-black/70 to-transparent"
      />

      <div
        className="absolute inset-x-5 mx-auto flex max-w-xl flex-col gap-8 sm:inset-x-10"
        style={{ bottom: "max(2rem, env(safe-area-inset-bottom))" }}
      >
        <div className="flex flex-col gap-4">
          <button
            type="button"
            onClick={enter}
            className="h-14 rounded-full bg-white text-base font-semibold tracking-tight text-black shadow-[0_10px_40px_-10px_rgba(255,255,255,0.4)] transition hover:bg-white/95 active:scale-[0.98]"
          >
            I'm 18+ · Enter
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
