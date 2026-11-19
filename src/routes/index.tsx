import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";

import { character } from "@/lib/character";
import { MIN_USER_AGE, isAdult } from "@/lib/companion";
import { supabase, supabaseConfigured } from "@/lib/supabase";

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
  const [mode, setMode] = useState<"signin" | "signup">("signup");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [birthdate, setBirthdate] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!supabaseConfigured) return;
    supabase()
      .auth.getSession()
      .then(({ data }) => {
        if (data.session) navigate({ to: "/chat" });
      });
  }, [navigate]);

  if (!supabaseConfigured) return <SetupNeeded />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const sb = supabase();
      if (mode === "signin") {
        const { error } = await sb.auth.signInWithPassword({ email, password });
        if (error) throw error;
        navigate({ to: "/chat" });
        return;
      }
      if (!isAdult(birthdate))
        throw new Error(`You must be ${MIN_USER_AGE} or older to use this app.`);
      if (!agreed) throw new Error("Please confirm you're an adult and agree to the terms.");
      const { data, error } = await sb.auth.signUp({
        email,
        password,
        options: { data: { display_name: name.trim() || null, birthdate } },
      });
      if (error) throw error;
      if (data.session) {
        navigate({ to: "/chat" });
      } else {
        setNotice("Check your email to confirm your account, then sign in.");
        setMode("signin");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  const field =
    "w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-[15px] text-white placeholder:text-white/40 outline-none focus:border-rose-300/60";

  return (
    <main className="min-h-screen bg-[#120b10] text-white">
      <div className="mx-auto flex min-h-screen max-w-5xl flex-col items-center justify-center gap-12 px-4 py-12 md:flex-row md:gap-16">
        <section className="flex-1 text-center md:text-left">
          <span className="inline-block rounded-full border border-rose-300/40 px-3 py-1 text-xs font-semibold tracking-wider text-rose-200">
            18+ ONLY
          </span>
          <h1 className="mt-6 font-serif text-6xl leading-none md:text-7xl">{character.name}</h1>
          <p className="mt-4 max-w-md text-lg text-white/70">{character.tagline}</p>
          <p className="mt-6 max-w-md text-sm text-white/50">
            She remembers what you tell her, texts like a real person, and sends photos when you
            ask. Fictional character. All characters are adults.
          </p>
        </section>

        <section className="w-full max-w-sm rounded-3xl border border-white/10 bg-white/[0.03] p-6">
          <div
            role="tablist"
            aria-label="Account"
            className="mb-6 grid grid-cols-2 rounded-full bg-white/5 p-1 text-sm font-semibold"
          >
            {(["signup", "signin"] as const).map((m) => (
              <button
                key={m}
                role="tab"
                aria-selected={mode === m}
                type="button"
                onClick={() => setMode(m)}
                className={`min-h-11 rounded-full ${mode === m ? "bg-white text-[#120b10]" : "text-white/70"}`}
              >
                {m === "signup" ? "Create account" : "Sign in"}
              </button>
            ))}
          </div>

          <form onSubmit={submit} className="flex flex-col gap-4">
            {mode === "signup" && (
              <label className="flex flex-col gap-1.5 text-sm text-white/70">
                What should she call you?
                <input
                  className={field}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={40}
                  autoComplete="nickname"
                />
              </label>
            )}
            <label className="flex flex-col gap-1.5 text-sm text-white/70">
              Email
              <input
                className={field}
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
              />
            </label>
            <label className="flex flex-col gap-1.5 text-sm text-white/70">
              Password
              <input
                className={field}
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={mode === "signup" ? "new-password" : "current-password"}
              />
            </label>
            {mode === "signup" && (
              <>
                <label className="flex flex-col gap-1.5 text-sm text-white/70">
                  Date of birth
                  <input
                    className={field}
                    type="date"
                    required
                    value={birthdate}
                    onChange={(e) => setBirthdate(e.target.value)}
                  />
                </label>
                <label className="flex items-start gap-3 text-sm text-white/70">
                  <input
                    type="checkbox"
                    className="mt-1 size-4 accent-rose-300"
                    checked={agreed}
                    onChange={(e) => setAgreed(e.target.checked)}
                  />
                  I'm {MIN_USER_AGE} or older, I want to see adult-themed content, and I understand{" "}
                  {character.name} is a fictional AI character.
                </label>
              </>
            )}

            {error && (
              <p role="alert" className="text-sm text-rose-300">
                {error}
              </p>
            )}
            {notice && (
              <p role="status" className="text-sm text-emerald-300">
                {notice}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="mt-2 min-h-12 rounded-xl bg-rose-300 font-semibold text-[#120b10] transition hover:bg-rose-200 disabled:opacity-60"
            >
              {busy ? "One sec…" : mode === "signup" ? `Meet ${character.name}` : "Sign in"}
            </button>
          </form>
        </section>
      </div>
    </main>
  );
}

export function SetupNeeded() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#120b10] px-4 text-white">
      <div className="max-w-lg space-y-3 text-white/80">
        <h1 className="text-2xl font-semibold text-white">Connect your Supabase project</h1>
        <p>
          Add <code>VITE_SUPABASE_URL</code>, <code>VITE_SUPABASE_ANON_KEY</code> and{" "}
          <code>OPENAI_API_KEY</code> to your environment (see <code>.env.example</code>), run{" "}
          <code>db/schema.sql</code> in the Supabase SQL editor, then reload.
        </p>
      </div>
    </main>
  );
}
