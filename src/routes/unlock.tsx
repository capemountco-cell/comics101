import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";

import { PatternLock } from "@/components/PatternLock";
import { character } from "@/lib/character";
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
      { title: `Unlock · ${character.name}` },
      { name: "description", content: "Draw your pattern to open your vault." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Unlock,
});

type Stage = "draw" | "confirm" | "name";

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
    navigate({ to: "/chat" });
  }

  const copy = {
    draw: {
      kicker: "PRIVATE VAULTS",
      title: "Draw your pattern",
      sub: "Optional. Each pattern opens its own private, encrypted chat.",
    },
    confirm: {
      kicker: "NEW VAULT",
      title: "Draw it again",
      sub: "That pattern is new on this device. Draw it once more to create its vault.",
    },
    name: {
      kicker: "VAULT CREATED",
      title: `What should ${character.name} call you?`,
      sub: "Optional. Only stored inside this vault.",
    },
  }[stage];

  return (
    <main className="flex min-h-dvh flex-col items-center bg-[radial-gradient(circle_at_50%_45%,#181818_0%,#0b0b0b_70%)] px-6 pb-10 pt-[max(3rem,env(safe-area-inset-top))] font-sans text-white">
      <div className="flex w-full max-w-md flex-col items-center gap-3 text-center">
        <span className="text-xs font-semibold tracking-[0.35em] text-white/55">{copy.kicker}</span>
        <h1 className="text-[34px] font-extrabold leading-tight tracking-tight sm:text-5xl">
          {copy.title}
        </h1>
        <p className="text-[15px] leading-relaxed text-white/60">{copy.sub}</p>
      </div>

      {stage === "name" ? (
        <form onSubmit={finishName} className="mt-12 flex w-full max-w-sm flex-col gap-3">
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
        <div className="mt-10 w-full max-w-md">
          <PatternLock onComplete={(p) => void onPattern(p)} disabled={busy} error={!!error} />
          <p role="status" aria-live="polite" className="mt-6 min-h-6 text-center text-sm">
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
          {stage === "draw" && !busy && (
            <div className="mt-4 flex justify-center">
              <button
                type="button"
                onClick={async () => {
                  await openDeviceVault();
                  navigate({ to: "/chat" });
                }}
                className="h-12 rounded-full border border-white/10 bg-white/[0.06] px-6 text-sm font-semibold text-white/90 backdrop-blur-2xl transition hover:bg-white/10"
              >
                Back to my everyday chat
              </button>
            </div>
          )}
          {stage === "confirm" && (
            <p className="mx-auto mt-2 max-w-xs text-center text-xs leading-relaxed text-white/45">
              Remember it. The pattern is the only key to this vault: if you forget it, nobody can
              open it again.
            </p>
          )}
        </div>
      )}
    </main>
  );
}
