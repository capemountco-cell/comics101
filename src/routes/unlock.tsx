import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { KeyRound, UserRound } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";

import { PatternLock } from "@/components/PatternLock";
import { APP_NAME, character } from "@/lib/character";
import {
  ageConfirmed,
  openDeviceVault,
  requestPersistence,
  saveName,
  unlockVault,
  vaultExists,
} from "@/lib/device";
import { MIN_DOTS, samePattern } from "@/lib/pattern";
import { deriveVault } from "@/lib/vault";

export const Route = createFileRoute("/unlock")({
  head: () => ({
    meta: [
      { title: `Log in · ${APP_NAME}` },
      { name: "description", content: "Draw your pattern to log in to your private chat." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Unlock,
});

type Stage = "draw" | "confirm" | "name";

// Tells the chat screen to show a "Logged in" note once.
function markJustLoggedIn() {
  try {
    sessionStorage.setItem("elena.justLoggedIn", "1");
  } catch {
    // ignore
  }
}

function Unlock() {
  const navigate = useNavigate();
  const [stage, setStage] = useState<Stage>("draw");
  const [first, setFirst] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");

  useEffect(() => {
    if (!ageConfirmed()) navigate({ to: "/" });
  }, [navigate]);

  async function onPattern(pattern: number[]) {
    setError(null);
    if (pattern.length < MIN_DOTS) {
      setError(`Connect at least ${MIN_DOTS} dots.`);
      return;
    }

    if (stage === "confirm") {
      if (!samePattern(pattern, first)) {
        setStage("draw");
        setFirst([]);
        setError("Those didn't match. Start again.");
        return;
      }
      setBusy(true);
      await unlockVault(await deriveVault(pattern), { create: true });
      void requestPersistence();
      setBusy(false);
      setStage("name");
      return;
    }

    setBusy(true);
    const vault = await deriveVault(pattern);
    if (vaultExists(vault.id)) {
      await unlockVault(vault, { create: false });
      markJustLoggedIn();
      navigate({ to: "/chat" });
      return;
    }
    setBusy(false);
    setFirst(pattern);
    setStage("confirm");
  }

  async function finishName(e?: FormEvent) {
    e?.preventDefault();
    await saveName(name.trim() || null);
    markJustLoggedIn();
    navigate({ to: "/chat" });
  }

  const copy = {
    draw: {
      kicker: "LOG IN",
      title: "Draw your pattern",
      sub: "Your pattern opens your private chats. No email or password.",
    },
    confirm: {
      kicker: "CREATE YOUR LOGIN",
      title: "Draw it again",
      sub: "This pattern is new, so it becomes your login. Draw it once more to confirm.",
    },
    name: {
      kicker: "YOU'RE IN",
      title: `What should ${character.name} call you?`,
      sub: "Optional. Only saved in this private chat.",
    },
  }[stage];

  return (
    <main className="flex min-h-dvh flex-col items-center bg-[radial-gradient(circle_at_50%_45%,#181818_0%,#0b0b0b_70%)] px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1.75rem,env(safe-area-inset-top))] font-sans text-white">
      {/* Compact so the whole screen fits in Safari's visible area without scrolling. */}
      <div className="flex w-full max-w-md flex-col items-center gap-1.5 text-center">
        <div className="flex items-center gap-2.5">
          <span
            aria-hidden
            className="grid size-9 place-items-center rounded-full border border-white/10 bg-white/[0.06]"
          >
            {stage === "draw" ? (
              <KeyRound className="size-[17px]" strokeWidth={1.9} />
            ) : (
              <UserRound className="size-[17px]" strokeWidth={1.9} />
            )}
          </span>
          <span className="text-xs font-semibold tracking-[0.3em] text-white/60">
            {copy.kicker}
          </span>
        </div>
        <h1 className="mt-1.5 text-[28px] font-extrabold leading-tight tracking-tight sm:text-4xl">
          {copy.title}
        </h1>
        <p className="max-w-[300px] text-sm leading-snug text-white/65">{copy.sub}</p>
      </div>

      {stage === "name" ? (
        <form onSubmit={finishName} className="mt-8 flex w-full max-w-sm flex-col gap-3">
          <label htmlFor="name" className="sr-only">
            Your name
          </label>
          <input
            id="name"
            autoFocus
            value={name}
            maxLength={40}
            onChange={(e) => setName(e.target.value)}
            placeholder="Your name"
            className="h-14 rounded-2xl border border-white/10 bg-white/5 px-4 text-base outline-none placeholder:text-white/40 focus:border-white/30"
          />
          <button
            type="submit"
            className="mt-2 h-14 rounded-full bg-white text-base font-semibold text-black shadow-[0_10px_40px_-10px_rgba(255,255,255,0.4)] transition hover:bg-white/95 active:scale-[0.98]"
          >
            {name.trim() ? "Continue" : "Skip"}
          </button>
        </form>
      ) : (
        <div className="mt-5 flex w-full max-w-md flex-1 flex-col">
          <PatternLock onComplete={(p) => void onPattern(p)} disabled={busy} error={!!error} />
          <p role="status" aria-live="polite" className="mt-3 min-h-5 text-center text-sm">
            {busy ? (
              <span className="text-white/60">Opening…</span>
            ) : error ? (
              <span className="text-red-300">{error}</span>
            ) : stage === "confirm" ? (
              <button
                type="button"
                onClick={() => {
                  setStage("draw");
                  setFirst([]);
                }}
                className="min-h-11 px-4 text-white/60 underline-offset-4 hover:text-white hover:underline"
              >
                Use a different pattern
              </button>
            ) : null}
          </p>
          {stage === "draw" && !busy && !error && (
            <p className="mx-auto max-w-[290px] text-center text-[13px] leading-snug text-white/55">
              First time? Draw any pattern you&apos;ll remember to create your login.
            </p>
          )}
          {stage === "draw" && !busy && (
            <div className="mt-auto flex justify-center pt-4">
              <button
                type="button"
                onClick={async () => {
                  await openDeviceVault();
                  navigate({ to: "/chat" });
                }}
                className="h-12 rounded-full border border-white/10 bg-white/[0.06] px-6 text-sm font-semibold text-white/90 backdrop-blur-2xl transition hover:bg-white/10"
              >
                Continue without logging in
              </button>
            </div>
          )}
          {stage === "confirm" && (
            <p className="mx-auto mt-2 max-w-xs text-center text-xs leading-relaxed text-white/45">
              Remember it. There&apos;s no reset: if you forget this pattern, this chat can&apos;t
              be opened again.
            </p>
          )}
        </div>
      )}
    </main>
  );
}
