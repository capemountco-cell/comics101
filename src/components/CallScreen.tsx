// Live voice call with her (ElevenLabs Agents): pick one of three voices, call, talk.
// Paid in coins per started minute (free while in preview: the meter shows what it would cost).
import { voiceName } from "@/lib/voices";
import {
  Camera,
  Captions,
  Coins,
  Mic,
  MicOff,
  Pause,
  Phone,
  PhoneOff,
  Play,
  ChevronRight,
  Voicemail as VoicemailIcon,
  X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { CALLS_FREE, COIN_PRICES, callCost } from "@/lib/coins";
import { VoicemailList, type VoicemailView } from "@/components/VoicemailList";

export type CallContextInput = {
  herName: string;
  userName: string;
  memories: string[];
  summary: string;
  recent: string[];
};

export type CallVoice = { id: string; name: string; desc: string; preview: string | null };

export const CALL_VOICES: CallVoice[] = [
  { id: "velvet", name: "Velvet", desc: "Soft, warm and velvety", preview: null },
  { id: "honey", name: "Honey", desc: "Bright, playful, always teasing", preview: null },
  { id: "midnight", name: "Midnight", desc: "Low, confident and sultry", preview: null },
];

const VOICE_KEY = "elena.callVoice";
/** Off for now: every call uses her default voice (set in the voice function), no picker. */
const VOICE_PICKER = false;

type Stage = "pick" | "connecting" | "live";

type Props = {
  open: boolean;
  onClose: () => void;
  /** Her name and avatar (she may be customized). */
  name: string;
  avatarUrl?: string | null | undefined;
  walletId: string | null;
  /**
   * What she knows from the texts: `context` goes to the server (her greeting is written from it),
   * `variables` (her look and personality) go straight to the call.
   */
  context: () => Promise<{ context: CallContextInput; variables: Record<string, string> }>;
  /** Her own ElevenLabs voice (a Discover match's); her default voice when unset. */
  herVoice?: string | undefined;
  /** Her look and personality, so the call agent plays the right woman. */
  persona?: unknown;
  /** Called once a call ends, with its length in seconds. */
  onEnded?: (seconds: number, voice: CallVoice) => void;
  /** Coins a minute, and the wallet balance for the meter. */
  perMinute?: number | undefined;
  balance?: number | null | undefined;
  /** Opens the picker for her contact photo (one of the photos she has sent). */
  onChangePhoto?: (() => void) | undefined;
  /** Her voicemails (she only leaves them after your first call). */
  voicemails?: VoicemailView[] | undefined;
  voicemailPrice?: number | undefined;
  onUnlockVoicemail?: ((id: string) => Promise<string | null>) | undefined;
  onHeardVoicemail?: ((id: string) => void) | undefined;
  /** Shown once she's left all her free voicemails: buying coins gets 2 more. */
  onMoreVoicemails?: (() => void) | undefined;
  /** Open on her voicemails (tapped a call in the chat). */
  startOnVoicemails?: boolean | undefined;
  /** You've called her, so voicemails can come: show the Voicemails row even while it's empty. */
  voicemailsStarted?: boolean | undefined;
};

export function CallScreen({
  open,
  onClose,
  name,
  avatarUrl,
  walletId,
  context,
  onEnded,
  perMinute: perMinuteProp,
  balance: balanceProp,
  onChangePhoto,
  voicemails = [],
  voicemailPrice = COIN_PRICES.voicemail,
  onUnlockVoicemail,
  onHeardVoicemail,
  onMoreVoicemails,
  startOnVoicemails = false,
  voicemailsStarted = false,
  herVoice,
  persona,
}: Props) {
  const [showVoicemails, setShowVoicemails] = useState(false);
  useEffect(() => {
    setShowVoicemails(open && startOnVoicemails);
  }, [open, startOnVoicemails]);
  const perMinute = perMinuteProp ?? COIN_PRICES.callPerMinute;
  const balance = balanceProp ?? null;
  const [voices, setVoices] = useState<CallVoice[]>(CALL_VOICES);
  const [voice, setVoice] = useState<string>(() => {
    try {
      // With no picker, "" lets the voice function use her default voice.
      return VOICE_PICKER ? (localStorage.getItem(VOICE_KEY) ?? "velvet") : "";
    } catch {
      return "velvet";
    }
  });
  const [stage, setStage] = useState<Stage>("pick");
  const [error, setError] = useState<string | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [captions, setCaptions] = useState(true);
  const [speaking, setSpeaking] = useState(false);
  const [caption, setCaption] = useState("");
  const captionBox = useRef<HTMLDivElement | null>(null);
  // Keep her latest words in view as they come in.
  useEffect(() => {
    const box = captionBox.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, [caption]);
  const [secs, setSecs] = useState(0);

  const previewRef = useRef<HTMLAudioElement | null>(null);
  const convRef = useRef<{
    endSession: () => Promise<void>;
    setMicMuted: (m: boolean) => void;
  } | null>(null);
  const startedAt = useRef<number | null>(null);
  const ending = useRef(false);

  // Voice previews (ElevenLabs sample clips), once per open.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void fetch("/api/call", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "voices" }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((b: { voices?: CallVoice[]; defaultId?: string | null } | null) => {
        if (cancelled || !b?.voices?.length) return;
        const list = b.voices;
        setVoices(list);
        // A voice picked before that's gone (or none picked): start on the default one.
        setVoice((cur) => {
          const fallback =
            b.defaultId && list.some((v) => v.id === b.defaultId) ? b.defaultId : list[0]!.id;
          if (!VOICE_PICKER) return fallback;
          let saved: string | null = null;
          try {
            saved = localStorage.getItem(VOICE_KEY);
          } catch {
            // ignore
          }
          if (saved && list.some((v) => v.id === saved)) return saved;
          if (list.some((v) => v.id === cur) && saved) return cur;
          return fallback;
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [open]);

  // Call timer.
  useEffect(() => {
    if (stage !== "live") return;
    const t = setInterval(() => {
      if (startedAt.current) setSecs(Math.floor((Date.now() - startedAt.current) / 1000));
    }, 500);
    return () => clearInterval(t);
  }, [stage]);

  const stopPreview = () => {
    previewRef.current?.pause();
    previewRef.current = null;
    setPlaying(null);
  };

  const finish = useCallback(
    (reason?: string) => {
      if (ending.current) return;
      ending.current = true;
      const conv = convRef.current;
      convRef.current = null;
      void conv?.endSession().catch(() => {});
      const length = startedAt.current ? Math.round((Date.now() - startedAt.current) / 1000) : 0;
      startedAt.current = null;
      const picked = voices.find((x) => x.id === voice) ?? voices[0]!;
      const v = herVoice ? { ...picked, id: herVoice, name: voiceName(herVoice) } : picked;
      if (length > 0) onEnded?.(length, v);
      setStage("pick");
      setSecs(0);
      setSpeaking(false);
      setCaption("");
      setMuted(false);
      if (reason) setError(reason);
    },
    [onEnded, voice, voices, herVoice],
  );

  // Closing the screen hangs up.
  useEffect(() => {
    if (!open) {
      stopPreview();
      if (convRef.current) finish();
    }
  }, [open, finish]);

  useEffect(() => () => void convRef.current?.endSession().catch(() => {}), []);

  function pickVoice(id: string) {
    setVoice(id);
    try {
      localStorage.setItem(VOICE_KEY, id);
    } catch {
      // ignore
    }
  }

  function togglePreview(v: CallVoice) {
    pickVoice(v.id);
    if (playing === v.id) return stopPreview();
    stopPreview();
    if (!v.preview) return;
    const a = new Audio(v.preview);
    previewRef.current = a;
    a.onended = () => setPlaying(null);
    void a.play().then(
      () => setPlaying(v.id),
      () => setPlaying(null),
    );
  }

  async function startCall() {
    setError(null);
    stopPreview();
    setStage("connecting");
    ending.current = false;
    try {
      // Ask for the microphone first, so the browser's prompt shows before anything else.
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((t) => t.stop());
    } catch {
      setStage("pick");
      setError(`Allow the microphone to talk to ${name}.`);
      return;
    }
    try {
      const known = await context();
      const res = await fetch("/api/call", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "session",
          walletId,
          voice: herVoice ?? voice,
          persona,
          context: known.context,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        signedUrl?: string;
        voiceId?: string;
        firstMessage?: string;
        variables?: Record<string, string>;
        error?: string;
      };
      if (!res.ok || !body.signedUrl) throw new Error(body.error ?? "She can't pick up right now.");
      const vars = { ...known.variables, ...body.variables };
      const { Conversation } = await import("@elevenlabs/client");
      const conv = await Conversation.startSession({
        signedUrl: body.signedUrl,
        connectionType: "websocket",
        // Her opening line (written for him) arrives as the first_message variable, and each voice
        // has its own agent, so the call needs no overrides (ElevenLabs refuses those).
        dynamicVariables: {
          ...vars,
          ...(body.firstMessage && !vars["first_message"]
            ? { first_message: body.firstMessage }
            : {}),
        },
        onConnect: () => {
          if (ending.current) return;
          startedAt.current = Date.now();
          setStage("live");
        },
        onDisconnect: (d: { reason: string; message?: string; closeReason?: string }) => {
          // Hung up normally, or she ended it after talking: nothing to explain.
          if (d.reason === "user" || (d.reason === "agent" && startedAt.current)) return finish();
          // Dropped (often before it even connected): say why, so it can be fixed.
          const why = (d.closeReason || d.message || "").trim().slice(0, 140);
          console.warn("Call ended:", d);
          finish(why ? `The call dropped: ${why}` : "The call dropped. Try calling again.");
        },
        onError: (message: string) => {
          console.warn("Call error:", message);
          const why = String(message ?? "")
            .trim()
            .slice(0, 140);
          finish(why ? `The call dropped: ${why}` : "The call dropped. Try calling again.");
        },
        onModeChange: ({ mode }: { mode: string }) => setSpeaking(mode === "speaking"),
        onMessage: (m: { message: string; source: "user" | "ai" }) => {
          if (m.source === "ai") setCaption(m.message);
        },
      });
      convRef.current = conv;
      if (ending.current) void conv.endSession();
    } catch (err) {
      setStage("pick");
      setError(err instanceof Error ? err.message : "She can't pick up right now.");
    }
  }

  function toggleMute() {
    const next = !muted;
    setMuted(next);
    convRef.current?.setMicMuted(next);
  }

  if (!open) return null;
  const unheard = voicemails.filter((v) => !v.heard).length;
  const chosen = voices.find((v) => v.id === voice) ?? voices[0]!;
  const showCaption = stage === "live" && captions && !!caption;
  const used = stage === "live" ? callCost(Math.max(secs, 1), perMinute) : 0;
  const time = `${String(Math.floor(secs / 60)).padStart(2, "0")}:${String(secs % 60).padStart(2, "0")}`;

  const face = (size: string, text: string) =>
    avatarUrl ? (
      <img src={avatarUrl} alt="" className={`${size} block rounded-full object-cover`} />
    ) : (
      <span
        className={`${size} grid place-items-center rounded-full bg-gradient-to-br from-[#c98b6b] to-[#5a4034] font-semibold ${text}`}
      >
        {name[0]}
      </span>
    );
  // With a picker, tapping her photo (or its camera badge) changes her contact photo.
  const avatar = (size: string, text: string, badge = "size-7") =>
    onChangePhoto ? (
      <button
        type="button"
        onClick={onChangePhoto}
        aria-label={`Change ${name}'s contact photo`}
        className={`relative block shrink-0 rounded-full ${size}`}
      >
        {face(size, text)}
        <span
          className={`absolute bottom-[4%] right-[4%] grid place-items-center rounded-full bg-white text-black shadow-[0_4px_14px_rgba(0,0,0,0.5)] ${badge}`}
        >
          <Camera className="size-[55%]" strokeWidth={2.25} />
        </span>
      </button>
    ) : (
      face(size, text)
    );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Call ${name}`}
      className="fixed inset-0 z-50 flex flex-col bg-[#EEEDF6] text-[#111]"
      style={{ fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif" }}
    >
      {stage === "pick" && showVoicemails ? (
        <VoicemailList
          name={name}
          items={voicemails}
          price={voicemailPrice}
          onUnlock={(id) => onUnlockVoicemail?.(id) ?? Promise.resolve(null)}
          onHeard={(id) => onHeardVoicemail?.(id)}
          onBack={() => setShowVoicemails(false)}
          onMore={onMoreVoicemails}
        />
      ) : stage === "pick" ? (
        <div className="mx-auto flex h-full w-full max-w-md flex-col gap-5 overflow-y-auto px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1.25rem,env(safe-area-inset-top))]">
          <div className="flex justify-end">
            <button
              type="button"
              aria-label="Close"
              onClick={onClose}
              className="grid size-11 place-items-center rounded-full bg-white shadow-[0_2px_8px_rgba(40,20,90,.08)]"
            >
              <X className="size-5" strokeWidth={2.6} />
            </button>
          </div>
          <div className="mt-2 flex flex-col items-center gap-1 text-center">
            <span className="grid place-items-center rounded-full border-4 border-white bg-white shadow-[0_10px_30px_rgba(40,20,90,.15)]">
              {avatar("size-[124px]", "text-5xl", "size-8")}
            </span>
            <h2 className="mt-3 text-[30px] font-extrabold tracking-tight">Call {name}</h2>
            <p className="text-[15px] font-semibold text-[#5B5670]">Live, just the two of you</p>
          </div>

          {(voicemails.length > 0 || voicemailsStarted) && (
            <button
              type="button"
              onClick={() => setShowVoicemails(true)}
              className="flex h-[60px] items-center gap-3 rounded-[20px] bg-white px-4 text-left shadow-[0_2px_8px_rgba(40,20,90,.08)] transition active:scale-[0.99]"
            >
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[#F3EEFF] text-[#7B2FF2]">
                <VoicemailIcon className="size-5" strokeWidth={2.2} />
              </span>
              <span className="flex-1 text-[15px] font-extrabold">
                Voicemails ({voicemails.length})
              </span>
              {unheard > 0 && (
                <span className="grid h-6 min-w-6 place-items-center rounded-full bg-[#7B2FF2] px-1.5 text-xs font-extrabold text-white">
                  {unheard}
                </span>
              )}
              <ChevronRight className="size-5 text-[#B9B6C6]" />
            </button>
          )}

          {VOICE_PICKER ? (
            <>
              <p className="-mb-2 mt-1 text-xs font-semibold tracking-[0.2em] text-[#5B5670]">
                PICK HER VOICE
              </p>
              <div
                role="radiogroup"
                aria-label="Her voice"
                className="-mx-1 -my-1 flex min-h-[132px] flex-1 flex-col gap-2.5 overflow-y-auto px-1 py-1"
              >
                {voices.map((v) => {
                  const selected = v.id === voice;
                  return (
                    <div
                      key={v.id}
                      className={`flex shrink-0 items-center gap-3 rounded-2xl border py-3 pl-[18px] pr-3.5 ${
                        selected ? "border-[#7B2FF2] bg-[#F1E9FE]" : "border-[#E4E1F0] bg-[#F4F3FA]"
                      }`}
                    >
                      <button
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => pickVoice(v.id)}
                        className="flex min-h-11 min-w-0 flex-1 flex-col justify-center gap-0.5 text-left"
                      >
                        <span className="text-[17px] font-semibold">{v.name}</span>
                        <span className="text-[13px] text-[#5B5670]">{v.desc}</span>
                      </button>
                      {v.preview && (
                        <button
                          type="button"
                          aria-label={playing === v.id ? `Stop ${v.name}` : `Hear ${v.name}`}
                          onClick={() => togglePreview(v)}
                          className="grid size-11 shrink-0 place-items-center rounded-xl border border-[#E4E1F0] bg-[#F4F3FA]"
                        >
                          {playing === v.id ? (
                            <Pause className="size-4" fill="currentColor" />
                          ) : (
                            <Play className="size-4 translate-x-px" fill="currentColor" />
                          )}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="flex-1" />
          )}

          {error && (
            <p role="alert" className="text-center text-sm font-semibold text-[#C0262D]">
              {error}
            </p>
          )}
          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={() => void startCall()}
              className="flex h-[58px] items-center justify-center gap-2.5 rounded-full bg-[#2F8CF0] text-[17px] font-extrabold text-white shadow-[0_8px_20px_rgba(47,140,240,.35)] transition active:scale-[0.98]"
            >
              <Phone className="size-5" fill="currentColor" strokeWidth={0} />
              Call {name}
            </button>
            <p className="text-center text-[12.5px] font-semibold text-[#5B5670]">
              {perMinute} coins a minute
              {CALLS_FREE ? " · free while in preview" : ""} · 18+
            </p>
          </div>
        </div>
      ) : (
        <div className="mx-auto flex h-full w-full max-w-md flex-col items-center px-6 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-[max(2.5rem,calc(env(safe-area-inset-top)+1.5rem))]">
          {stage === "connecting" ? (
            <p className="text-[16px] font-bold text-[#5B5670]">Calling…</p>
          ) : (
            <div className="flex items-center gap-2.5" aria-live="off">
              <span className="text-[15px] font-bold tabular-nums text-[#5B5670]">{time}</span>
              <span
                className="flex h-[26px] items-center gap-1.5 rounded-full bg-white px-2.5 text-xs font-extrabold tabular-nums text-[#4F7A0B] shadow-[0_2px_8px_rgba(40,20,90,.08)]"
                aria-label={`${used} coins${CALLS_FREE ? ", free during preview" : ""}`}
              >
                <Coins className="size-3.5" strokeWidth={2.25} />
                {used} coins
              </span>
            </div>
          )}
          <h2 className="mt-1.5 text-[40px] font-extrabold leading-tight tracking-[-0.03em]">
            {name}
          </h2>

          {/* With captions showing, her photo shrinks so her words get room of their own. */}
          {!showCaption && <div className="min-h-4 flex-1" />}
          <div
            className={`relative grid shrink-0 place-items-center transition-all duration-300 ${
              showCaption ? "mt-5 size-[148px]" : "size-[208px]"
            }`}
          >
            {(stage === "connecting" || speaking) && (
              <>
                <span className="absolute inset-0 animate-ping rounded-full border-2 border-[#7B2FF2]/30 [animation-duration:1.8s]" />
                <span className="absolute -inset-3.5 rounded-full border-2 border-[#7B2FF2]/15" />
              </>
            )}
            <span className="grid size-full place-items-center overflow-hidden rounded-full border-[5px] border-white bg-white shadow-[0_14px_40px_rgba(40,20,90,.18)]">
              {face("size-full", showCaption ? "text-[56px]" : "text-[80px]")}
            </span>
          </div>

          {stage === "live" && <VoiceCurves speaking={speaking} />}

          {showCaption ? (
            <div
              ref={captionBox}
              className="mt-4 flex min-h-[72px] w-full flex-1 flex-col overflow-y-auto rounded-[20px] bg-white px-4 py-3.5 shadow-[0_2px_8px_rgba(40,20,90,.08)]"
            >
              <p className="mt-auto text-[15px] leading-[1.45] text-[#111]">{caption}</p>
            </div>
          ) : (
            <div className="min-h-4 flex-1" />
          )}

          <div className="mt-5 grid w-full max-w-[340px] shrink-0 grid-cols-3 justify-items-center">
            <button
              type="button"
              aria-pressed={captions}
              onClick={() => setCaptions((c) => !c)}
              className="flex flex-col items-center gap-2"
            >
              <span
                className={`grid size-16 place-items-center rounded-full transition ${captions ? "bg-[#7B2FF2] text-white" : "bg-white shadow-[0_2px_8px_rgba(40,20,90,.08)]"}`}
              >
                <Captions className="size-6" />
              </span>
              <span className="text-[13px]">Captions</span>
            </button>
            <button
              type="button"
              onClick={() => finish()}
              className="flex flex-col items-center gap-2"
            >
              <span className="grid h-16 w-[76px] place-items-center rounded-full bg-[#FF4D6D] text-white shadow-[0_8px_20px_rgba(255,77,109,.35)]">
                <PhoneOff className="size-[26px]" />
              </span>
              <span className="text-[13px]">End</span>
            </button>
            <button
              type="button"
              aria-pressed={muted}
              onClick={toggleMute}
              disabled={stage !== "live"}
              className="flex flex-col items-center gap-2 disabled:opacity-50"
            >
              <span
                className={`grid size-16 place-items-center rounded-full transition ${muted ? "bg-[#7B2FF2] text-white" : "bg-white shadow-[0_2px_8px_rgba(40,20,90,.08)]"}`}
              >
                {muted ? <MicOff className="size-6" /> : <Mic className="size-6" />}
              </span>
              <span className="text-[13px]">Mute</span>
            </button>
          </div>
          <p className="mt-4 shrink-0 text-center text-xs font-semibold text-[#5B5670]">
            {perMinute} coins a minute
            {CALLS_FREE
              ? " · free during preview"
              : balance !== null
                ? ` · ${Math.max(0, balance - used)} left`
                : ""}
          </p>
        </div>
      )}
    </div>
  );
}

const CURVES = ["#C9B4FA", "#A57BF6", "#7B2FF2", "#A57BF6", "#2F8CF0"];

/** Her voice while live: five glowing curves that swell while she talks. */
function VoiceCurves({ speaking }: { speaking: boolean }) {
  return (
    <svg aria-hidden viewBox="0 0 320 64" className="mt-4 h-14 w-full max-w-[320px] shrink-0">
      <defs>
        <filter id="voice-glow" x="-10%" y="-60%" width="120%" height="220%">
          <feGaussianBlur stdDeviation="2.5" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      <g fill="none" strokeWidth="2" strokeLinecap="round" filter="url(#voice-glow)">
        {CURVES.map((c, i) => {
          const peak = 6 + i * 10;
          return (
            <path
              key={c}
              d={`M0 60 C 70 60, 100 ${peak}, 160 ${peak} S 250 60, 320 60`}
              stroke={c}
              className={speaking ? "animate-pulse" : ""}
              style={{
                transformOrigin: "160px 60px",
                transform: `scaleY(${speaking ? 1 : 0.08})`,
                transition: "transform 300ms ease",
                animationDelay: `${i * 120}ms`,
              }}
            />
          );
        })}
      </g>
    </svg>
  );
}
