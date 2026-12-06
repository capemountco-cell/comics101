import { createFileRoute } from "@tanstack/react-router";
import { RefreshCw, ShieldAlert } from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";

// Owner-only scorecard of upload moderation: what was checked, what OpenAI flagged and why.
// Data comes from /api/moderation-report, which needs the MODERATION_ADMIN_TOKEN secret.

export const Route = createFileRoute("/admin/moderation")({
  head: () => ({
    meta: [{ title: "Upload moderation" }, { name: "robots", content: "noindex, nofollow" }],
  }),
  component: ModerationDashboard,
});

type Row = {
  id: number;
  created_at: string;
  wallet_id: string | null;
  source: string;
  sha256: string;
  size_bytes: number | null;
  flagged: boolean;
  blocked: boolean;
  categories: string[];
  scores: Record<string, number>;
  error: string | null;
};

type Report = {
  total: number;
  flagged: number;
  blocked: number;
  errors: number;
  by_category: Record<string, number>;
  by_source: Record<string, number>;
  by_day: { day: string; total: number; flagged: number }[];
  rows: Row[];
};

const TOKEN_KEY = "moderation.adminToken";
// Categories omni-moderation scores for images.
const IMAGE_CATEGORIES = [
  "sexual",
  "violence",
  "violence/graphic",
  "self-harm",
  "self-harm/intent",
  "self-harm/instructions",
];

function readToken(): string {
  try {
    return sessionStorage.getItem(TOKEN_KEY) ?? "";
  } catch {
    return "";
  }
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "bad" }) {
  return (
    <div className="rounded-2xl border border-[#2E2E31] bg-[#171718] p-4">
      <div className="text-xs font-medium text-white/55">{label}</div>
      <div
        className={`mt-1 text-2xl font-semibold tabular-nums ${tone === "bad" ? "text-[#FF6B6B]" : "text-white"}`}
      >
        {value}
      </div>
    </div>
  );
}

function Bars({ data, total }: { data: [string, number][]; total: number }) {
  const max = Math.max(1, ...data.map(([, n]) => n));
  if (!data.length) return <p className="text-sm text-white/55">Nothing yet.</p>;
  return (
    <ul className="flex flex-col gap-2">
      {data.map(([label, n]) => (
        <li key={label} className="grid grid-cols-[9rem_1fr_4.5rem] items-center gap-3 text-sm">
          <span className="truncate text-white/80">{label}</span>
          <span className="h-2.5 rounded-full bg-white/10">
            <span
              className="block h-full rounded-full bg-[#FF6B6B]"
              style={{ width: `${(n / max) * 100}%` }}
            />
          </span>
          <span className="text-right tabular-nums text-white/70">
            {n} · {total ? Math.round((n / total) * 100) : 0}%
          </span>
        </li>
      ))}
    </ul>
  );
}

function ModerationDashboard() {
  const [token, setToken] = useState("");
  const [draft, setDraft] = useState("");
  const [days, setDays] = useState(30);
  const [flaggedOnly, setFlaggedOnly] = useState(true);
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => setToken(readToken()), []);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/moderation-report?days=${days}&limit=500`, {
        headers: { authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        setError("Wrong admin token.");
        setToken("");
        try {
          sessionStorage.removeItem(TOKEN_KEY);
        } catch {
          // ignore
        }
        return;
      }
      const data = (await res.json()) as Report & { error?: string };
      if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
      setReport(data);
    } catch (err) {
      setError(`Couldn't load the report: ${String(err)}`);
    } finally {
      setLoading(false);
    }
  }, [token, days]);

  useEffect(() => void load(), [load]);

  function signIn(e: FormEvent) {
    e.preventDefault();
    const t = draft.trim();
    if (!t) return;
    try {
      sessionStorage.setItem(TOKEN_KEY, t);
    } catch {
      // ignore
    }
    setToken(t);
    setDraft("");
  }

  const categories = useMemo(() => {
    if (!report) return [];
    const seen = {
      ...Object.fromEntries(IMAGE_CATEGORIES.map((c) => [c, 0])),
      ...report.by_category,
    };
    return Object.entries(seen).sort((a, b) => b[1] - a[1]) as [string, number][];
  }, [report]);

  const rows = useMemo(
    () => (report?.rows ?? []).filter((r) => !flaggedOnly || r.flagged || r.blocked),
    [report, flaggedOnly],
  );

  if (!token) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-4 bg-black px-4 text-white">
        <ShieldAlert className="size-8 text-white/80" />
        <h1 className="text-xl font-semibold">Upload moderation</h1>
        <p className="text-sm text-white/60">
          Enter the admin token (the <code>MODERATION_ADMIN_TOKEN</code> secret).
        </p>
        <form onSubmit={signIn} className="flex flex-col gap-3">
          <input
            type="password"
            autoComplete="current-password"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            className="h-11 rounded-xl border border-[#2E2E31] bg-[#171718] px-3 text-sm outline-none focus:border-white/40"
            placeholder="Admin token"
          />
          <button
            type="submit"
            className="h-11 rounded-xl bg-white text-sm font-semibold text-black"
          >
            Open dashboard
          </button>
        </form>
        {error && <p className="text-sm text-[#FF6B6B]">{error}</p>}
      </main>
    );
  }

  const total = report?.total ?? 0;
  const pct = (n: number) => (total ? `${Math.round((n / total) * 100)}%` : "0%");

  return (
    <main className="min-h-dvh bg-black px-4 py-6 text-white">
      <div className="mx-auto flex max-w-5xl flex-col gap-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold">Upload moderation</h1>
            <p className="text-sm text-white/55">
              Every uploaded reference photo, checked with OpenAI omni-moderation. Flagged photos
              are blocked; images themselves are never stored.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={days}
              onChange={(e) => setDays(Number(e.target.value))}
              className="h-10 rounded-xl border border-[#2E2E31] bg-[#171718] px-3 text-sm"
            >
              {[1, 7, 30, 90, 365].map((d) => (
                <option key={d} value={d}>
                  Last {d === 1 ? "24 hours" : `${d} days`}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading}
              className="flex h-10 items-center gap-1.5 rounded-xl border border-[#2E2E31] px-3 text-sm disabled:opacity-50"
            >
              <RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} /> Refresh
            </button>
          </div>
        </header>

        {error && <p className="text-sm text-[#FF6B6B]">{error}</p>}

        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label="Images checked" value={String(total)} />
          <Stat
            label="Flagged"
            value={`${report?.flagged ?? 0} · ${pct(report?.flagged ?? 0)}`}
            tone="bad"
          />
          <Stat
            label="Blocked"
            value={`${report?.blocked ?? 0} · ${pct(report?.blocked ?? 0)}`}
            tone="bad"
          />
          <Stat label="Check errors" value={String(report?.errors ?? 0)} />
        </section>

        <section className="grid gap-4 md:grid-cols-2">
          <div className="rounded-2xl border border-[#2E2E31] bg-[#171718] p-4">
            <h2 className="mb-3 text-sm font-semibold text-white/80">Flagged by category</h2>
            <Bars data={categories} total={total} />
          </div>
          <div className="rounded-2xl border border-[#2E2E31] bg-[#171718] p-4">
            <h2 className="mb-3 text-sm font-semibold text-white/80">Checks by source</h2>
            <Bars
              data={Object.entries(report?.by_source ?? {}).sort((a, b) => b[1] - a[1])}
              total={total}
            />
            <h2 className="mb-3 mt-5 text-sm font-semibold text-white/80">By day</h2>
            <ul className="flex max-h-40 flex-col gap-1 overflow-y-auto text-sm tabular-nums">
              {[...(report?.by_day ?? [])].reverse().map((d) => (
                <li key={d.day} className="flex justify-between text-white/75">
                  <span>{d.day}</span>
                  <span>
                    {d.flagged} flagged / {d.total}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="rounded-2xl border border-[#2E2E31] bg-[#171718] p-4">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-white/80">Log ({rows.length})</h2>
            <label className="flex items-center gap-2 text-sm text-white/75">
              <input
                type="checkbox"
                checked={flaggedOnly}
                onChange={(e) => setFlaggedOnly(e.target.checked)}
              />
              Flagged / blocked only
            </label>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="text-xs text-white/50">
                <tr>
                  <th className="py-2 pr-3 font-medium">When</th>
                  <th className="py-2 pr-3 font-medium">Source</th>
                  <th className="py-2 pr-3 font-medium">Wallet</th>
                  <th className="py-2 pr-3 font-medium">Result</th>
                  <th className="py-2 pr-3 font-medium">Why</th>
                  <th className="py-2 pr-3 font-medium">Top scores</th>
                  <th className="py-2 font-medium">Image hash</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const top = Object.entries(r.scores ?? {})
                    .sort((a, b) => b[1] - a[1])
                    .slice(0, 3);
                  return (
                    <tr key={r.id} className="border-t border-white/5 align-top">
                      <td className="py-2 pr-3 whitespace-nowrap text-white/75">
                        {new Date(r.created_at).toLocaleString()}
                      </td>
                      <td className="py-2 pr-3">{r.source}</td>
                      <td className="py-2 pr-3 font-mono text-xs text-white/60">
                        {r.wallet_id ? r.wallet_id.slice(0, 8) : "—"}
                      </td>
                      <td className="py-2 pr-3">
                        {r.error ? (
                          <span className="text-amber-300">Not checked</span>
                        ) : r.blocked ? (
                          <span className="text-[#FF6B6B]">Blocked</span>
                        ) : (
                          <span className="text-emerald-300">Allowed</span>
                        )}
                      </td>
                      <td className="py-2 pr-3 text-white/80">
                        {r.error ? r.error.slice(0, 80) : r.categories.join(", ") || "—"}
                      </td>
                      <td className="py-2 pr-3 font-mono text-xs text-white/70">
                        {top.map(([k, v]) => (
                          <div key={k}>
                            {k} {v.toFixed(3)}
                          </div>
                        ))}
                      </td>
                      <td className="py-2 font-mono text-xs text-white/50" title={r.sha256}>
                        {r.sha256.slice(0, 12)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!rows.length && <p className="py-4 text-sm text-white/55">No entries.</p>}
          </div>
        </section>
      </div>
    </main>
  );
}
