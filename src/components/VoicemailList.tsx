// Her voicemails, like a phone's voicemail list. Locked ones show their price; tapping one pays,
// records it and plays it. Unlocked ones play for free and show what she said.
import { ChevronLeft, Lock, Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { clock, listTime, type Voicemail } from "@/lib/voicemail";

export type VoicemailView = Voicemail & { url?: string | undefined };

type Props = {
  name: string;
  items: VoicemailView[];
  price: number;
  /** Pays for and fetches a locked voicemail; returns its audio URL, or null if it didn't happen. */
  onUnlock: (id: string) => Promise<string | null>;
  onHeard: (id: string) => void;
  onBack: () => void;
  /** She's left all her free voicemails: buying coins gets 2 more. */
  onMore?: (() => void) | undefined;
};

export function VoicemailList({ name, items, price, onUnlock, onHeard, onBack, onMore }: Props) {
  const [playing, setPlaying] = useState<string | null>(null);
  const [loading, setLoading] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const audio = useRef<HTMLAudioElement | null>(null);
  const newestFirst = [...items].sort((a, b) => b.at - a.at);

  useEffect(() => () => audio.current?.pause(), []);

  function play(id: string, url: string) {
    audio.current?.pause();
    const a = new Audio(url);
    audio.current = a;
    a.ontimeupdate = () => setProgress(a.duration ? a.currentTime / a.duration : 0);
    a.onended = () => {
      setPlaying(null);
      setProgress(0);
    };
    setProgress(0);
    setPlaying(id);
    void a.play().catch(() => setPlaying(null));
    onHeard(id);
  }

  async function tap(v: VoicemailView) {
    if (loading) return;
    if (playing === v.id) {
      audio.current?.pause();
      setPlaying(null);
      return;
    }
    if (v.url) return play(v.id, v.url);
    setLoading(v.id);
    try {
      const url = await onUnlock(v.id);
      if (url) play(v.id, url);
    } finally {
      setLoading(null);
    }
  }

  const now = Date.now();
  return (
    <div className="mx-auto flex h-full w-full max-w-md flex-col gap-4 overflow-y-auto px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1.25rem,env(safe-area-inset-top))]">
      <div className="flex items-center gap-2">
        <button
          type="button"
          aria-label="Back"
          onClick={onBack}
          className="grid size-11 place-items-center rounded-full bg-white shadow-[0_2px_8px_rgba(40,20,90,.08)]"
        >
          <ChevronLeft className="size-5" strokeWidth={2.6} />
        </button>
        <h2 className="text-[28px] font-extrabold tracking-tight">Voicemails</h2>
      </div>
      <p className="-mt-1 px-1 text-[13.5px] font-semibold leading-snug text-[#5B5670]">
        {name} leaves you these when you&apos;re not around. {price} coins to listen to each one the
        first time; replays are free.
      </p>
      {items.length === 0 && (
        <div className="flex flex-col items-center gap-1.5 px-6 py-12 text-center">
          <p className="text-[17px] font-extrabold">No voicemails yet</p>
          <p className="text-[14px] font-semibold text-[#5B5670]">
            {name} will leave you one when you&apos;re not around. You&apos;ll see it here.
          </p>
        </div>
      )}
      <ul className="flex flex-col gap-2">
        {newestFirst.map((v) => {
          const locked = !v.url;
          const isPlaying = playing === v.id;
          return (
            <li
              key={v.id}
              className="rounded-[20px] bg-white px-3 shadow-[0_2px_8px_rgba(40,20,90,.08)]"
            >
              <button
                type="button"
                onClick={() => void tap(v)}
                disabled={loading !== null && loading !== v.id}
                aria-label={
                  locked
                    ? `Listen to ${name}'s voicemail from ${listTime(v.at, now)} for ${price} coins`
                    : `${isPlaying ? "Pause" : "Play"} ${name}'s voicemail from ${listTime(v.at, now)}`
                }
                className="flex w-full items-center gap-3 py-3 text-left text-[#111] disabled:opacity-50"
              >
                <span
                  className={`relative grid size-11 shrink-0 place-items-center rounded-full ${locked || isPlaying ? "bg-[#7B2FF2] text-white" : "bg-[#F3EEFF] text-[#7B2FF2]"}`}
                >
                  {loading === v.id ? (
                    <span className="size-4 animate-spin rounded-full border-2 border-current/30 border-t-current" />
                  ) : isPlaying ? (
                    <Pause className="size-4" fill="currentColor" />
                  ) : locked ? (
                    <Lock className="size-4" strokeWidth={2.25} />
                  ) : (
                    <Play className="size-4 translate-x-px" fill="currentColor" />
                  )}
                  {!v.heard && (
                    <span className="absolute -left-0.5 top-0 size-3 rounded-full bg-[#2F8CF0] ring-2 ring-white" />
                  )}
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="text-[15px] font-extrabold">{name}</span>
                    <span className="shrink-0 text-xs font-semibold text-[#5B5670]">
                      {listTime(v.at, now)}
                    </span>
                  </span>
                  <span className="flex items-center justify-between gap-2 text-[13px] font-semibold text-[#5B5670]">
                    <span className="truncate">
                      {loading === v.id
                        ? "Getting her message…"
                        : locked
                          ? "Voicemail"
                          : (v.transcript ?? "Voicemail")}
                    </span>
                    {locked ? (
                      <span className="shrink-0 rounded-full bg-[#EEF6E3] px-2 py-0.5 text-xs font-extrabold text-[#4F7A0B]">
                        {price} coins
                      </span>
                    ) : (
                      <span className="shrink-0 tabular-nums">{clock(v.seconds)}</span>
                    )}
                  </span>
                  {isPlaying && (
                    <span className="mt-1.5 h-1 overflow-hidden rounded-full bg-[#E6E3EF]">
                      <span
                        className="block h-full rounded-full bg-[#7B2FF2] transition-[width] duration-200"
                        style={{ width: `${Math.round(progress * 100)}%` }}
                      />
                    </span>
                  )}
                </span>
              </button>
              {isPlaying && v.transcript && (
                <p className="-mt-1 pb-3.5 pl-14 text-[14px] leading-snug text-[#111]">
                  {v.transcript}
                </p>
              )}
            </li>
          );
        })}
      </ul>
      {onMore && (
        <button
          type="button"
          onClick={onMore}
          className="flex items-center gap-3 rounded-[20px] bg-white px-4 py-3.5 text-left text-[#111] shadow-[0_2px_8px_rgba(40,20,90,.08)]"
        >
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-[15px] font-extrabold">Want 2 more from {name}?</span>
            <span className="text-[13px] font-semibold text-[#5B5670]">
              Top up your coins and she&apos;ll leave you 2 more voicemails.
            </span>
          </span>
          <span className="shrink-0 rounded-full bg-[#7B2FF2] px-3.5 py-2 text-[13px] font-extrabold text-white">
            Top up
          </span>
        </button>
      )}
    </div>
  );
}
