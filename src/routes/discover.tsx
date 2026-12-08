import { imageSrc, isImagePath } from "@/lib/image-src";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";

import { LightScreen, TabBar } from "@/components/discover/TabBar";
import { APP_NAME, character } from "@/lib/character";
import { base64ToBlob } from "@/lib/media";
import {
  DEAL_MORE_AT,
  FILTER_KEYS,
  PROFILE_PHOTOS,
  PROFILE_PHOTO_LABELS,
  cardTags,
  type DeckFilters,
  type ProfilePhotoKind,
} from "@/lib/discover";
import { fetchCard, fetchHello, fetchProfilePhoto, matchOpener } from "@/lib/discover-client";
import {
  type Card,
  MAIN_CARD,
  getCard,
  dealMore,
  loadDeck,
  newDeck,
  prunePassed,
  saveCard,
  setMainStatus,
} from "@/lib/discover-store";
import {
  MAIN_CHAT,
  ageConfirmed,
  ensureOpener,
  peekChat,
  requestPersistence,
  saveCustomization,
  switchChat,
} from "@/lib/device";
import {
  DEFAULT_PERSONA,
  PERSONA_LABELS,
  PERSONA_OPTIONS,
  personaAge,
  type Persona,
} from "@/lib/persona";
import { refreshWallet } from "@/lib/wallet-client";

export const Route = createFileRoute("/discover")({
  head: () => ({
    meta: [{ title: `Discover · ${APP_NAME}` }, { name: "robots", content: "noindex" }],
  }),
  component: DiscoverPage,
});

/** Portraits made ahead of the card on top, so the next face is ready when you swipe. */
const PREFETCH = 2;
const SWIPE_AT = 110;

const imgSrc = imageSrc;

function DiscoverPage() {
  const navigate = useNavigate();
  const [cards, setCards] = useState<Card[]>([]);
  const [filters, setFilters] = useState<DeckFilters>({});
  const [history, setHistory] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [profile, setProfile] = useState<Card | null>(null);
  const [match, setMatch] = useState<Card | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [drag, setDrag] = useState(0);
  const [playing, setPlaying] = useState<string | null>(null);
  /** How far her voice note has played (0-1), for the ring around the center button. */
  const [progress, setProgress] = useState(0);
  const [helloLoading, setHelloLoading] = useState<string | null>(null);
  const [failed, setFailed] = useState<Set<string>>(new Set());
  const cardsRef = useRef<Card[]>([]);
  const inFlight = useRef(new Set<string>());
  const dealing = useRef(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const dragStart = useRef<number | null>(null);

  // A message shows for 2 seconds, then goes.
  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => setError(null), 2000);
    return () => clearTimeout(t);
  }, [error]);

  // Back from the lock screen or another app: photos that dropped meanwhile try again.
  useEffect(() => {
    const onShow = () => {
      if (document.visibilityState === "visible") setFailed(new Set());
    };
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, []);

  // "Who you see in Discover" (in the Customize tab) opens the filters here.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("filters") === "1") {
      setFiltersOpen(true);
      url.searchParams.delete("filters");
      window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    }
  }, []);

  const update = useCallback((c: Card) => {
    cardsRef.current = cardsRef.current.map((x) => (x.id === c.id ? c : x));
    setCards(cardsRef.current);
    void saveCard(c);
  }, []);

  /** Card 1: the woman of the main chat, as you've customized her. */
  async function mainCard(status: Card["status"]): Promise<Card> {
    const { custom } = await peekChat(MAIN_CHAT).catch(() => ({ custom: null }));
    const persona: Persona = custom?.persona ?? DEFAULT_PERSONA;
    const saved = await getCard(MAIN_CARD).catch(() => undefined);
    const same = saved && JSON.stringify(saved.persona) === JSON.stringify(persona);
    return {
      id: MAIN_CARD,
      order: 1,
      persona,
      voice: custom?.voice ?? "",
      portrait: custom?.portraits[0] ?? character.referencePhotos[0]!,
      blurb: character.tagline,
      photos: (same && saved.photos) || {},
      ...(same && saved.hello ? { hello: saved.hello } : {}),
      status,
    };
  }

  const load = useCallback(async (deck: Awaited<ReturnType<typeof loadDeck>>) => {
    const main = await mainCard(deck.meta.main ?? "new");
    cardsRef.current = [main, ...deck.cards];
    setCards(cardsRef.current);
    setFilters(deck.meta.filters);
    setHistory([]);
  }, []);

  useEffect(() => {
    if (!ageConfirmed()) {
      navigate({ to: "/welcome" });
      return;
    }
    try {
      sessionStorage.setItem("elena.discoverShown", "1");
    } catch {
      // ignore
    }
    void requestPersistence();
    void refreshWallet();
    loadDeck()
      .then(load)
      .catch(() => setError("This browser blocked on-device storage, so Discover can't run."));
  }, [navigate, load]);

  const top = cards.find((c) => c.status === "new") ?? null;
  const topIndex = top ? cards.indexOf(top) : cards.length;

  // Discover never runs out: deal the next faces before the last ones are reached.
  const unseen = cards.filter((c) => c.status === "new").length;
  useEffect(() => {
    if (!cards.length || unseen >= DEAL_MORE_AT || dealing.current) return;
    dealing.current = true;
    void (async () => {
      try {
        const gone = new Set(await prunePassed(cardsRef.current));
        const fresh = await dealMore(cardsRef.current);
        cardsRef.current = [...cardsRef.current.filter((c) => !gone.has(c.id)), ...fresh];
        setCards(cardsRef.current);
        setHistory((h) => h.filter((id) => !gone.has(id)));
      } catch {
        setError("Couldn't deal new faces. Try again.");
      } finally {
        dealing.current = false;
      }
    })();
  }, [cards.length, unseen]);

  // Make the portraits of the card on top and the next few.
  useEffect(() => {
    const due = cards
      .filter((c) => c.status === "new" && !c.portrait)
      .slice(0, PREFETCH + 1)
      .filter((c) => !inFlight.current.has(c.id) && !failed.has(c.id));
    for (const c of due) {
      inFlight.current.add(c.id);
      // One quiet retry before showing "Try her photo again" (a photo now and then gets refused).
      fetchCard(c.persona)
        .catch(() => new Promise((r) => setTimeout(r, 2500)).then(() => fetchCard(c.persona)))
        .then((r) => {
          const now = cardsRef.current.find((x) => x.id === c.id);
          if (now) update({ ...now, portrait: r.portrait, sig: r.sig, blurb: r.blurb });
        })
        .catch((err: Error) => {
          setError(err.message);
          setFailed((f) => new Set(f).add(c.id));
        })
        .finally(() => inFlight.current.delete(c.id));
    }
  }, [cards, update, failed]);

  function decide(c: Card, status: "liked" | "passed") {
    setDrag(0);
    // Her chat's photos are made from her portrait, so a like waits until she has one.
    if (status === "liked" && !c.portrait) {
      setError(`${c.persona.name}'s photo is still coming. Give it a moment.`);
      return;
    }
    stopAudio();
    const next = { ...c, status, decidedAt: Date.now() };
    update(next);
    if (c.id === MAIN_CARD) void setMainStatus(status);
    setHistory((h) => [...h, c.id]);
    setProfile(null);
    if (status === "liked") setMatch(next);
  }

  function undo() {
    const id = history[history.length - 1];
    if (!id) return;
    const c = cardsRef.current.find((x) => x.id === id);
    setHistory((h) => h.slice(0, -1));
    if (!c) return;
    update({ ...c, status: "new" });
    if (c.id === MAIN_CARD) void setMainStatus("new");
  }

  function stopAudio() {
    audioRef.current?.pause();
    audioRef.current = null;
    setPlaying(null);
    setProgress(0);
  }

  async function playHello(c: Card) {
    if (playing === c.id) return stopAudio();
    stopAudio();
    let hello = c.hello;
    if (!hello) {
      setHelloLoading(c.id);
      try {
        hello = await fetchHello(c.persona, c.voice || undefined);
        const now = cardsRef.current.find((x) => x.id === c.id) ?? c;
        update({ ...now, hello });
        if (profile?.id === c.id) setProfile({ ...now, hello });
      } catch (err) {
        setError((err as Error).message);
        return;
      } finally {
        setHelloLoading(null);
      }
    }
    const audio = new Audio(URL.createObjectURL(base64ToBlob(hello.base64, "audio/mpeg")));
    audioRef.current = audio;
    audio.onended = () => {
      setPlaying(null);
      setProgress(0);
    };
    audio.ontimeupdate = () => {
      if (audio.duration > 0) setProgress(audio.currentTime / audio.duration);
    };
    setPlaying(c.id);
    void audio.play().catch(() => setPlaying(null));
  }

  /** Starts (or reopens) her chat and goes to it. */
  async function chatWith(c: Card) {
    stopAudio();
    try {
      if (c.id === MAIN_CARD) {
        await switchChat(MAIN_CHAT);
      } else {
        await switchChat(c.id);
        await saveCustomization({
          persona: c.persona,
          portraits: c.portrait ? [c.portrait] : [],
          voice: c.voice,
        });
        await ensureOpener(matchOpener(c.persona));
      }
      navigate({ to: "/" });
    } catch {
      setError("Her chat couldn't open on this device.");
    }
  }

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    if ((e.target as HTMLElement).closest("button")) return;
    dragStart.current = e.clientX;
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    if (dragStart.current !== null) setDrag(e.clientX - dragStart.current);
  }
  function onPointerUp() {
    if (dragStart.current === null) return;
    dragStart.current = null;
    if (top && drag > SWIPE_AT) decide(top, "liked");
    else if (top && drag < -SWIPE_AT) decide(top, "passed");
    else if (top && Math.abs(drag) < 6) setProfile(top);
    else setDrag(0);
  }

  async function deal(f: DeckFilters) {
    setFiltersOpen(false);
    stopAudio();
    try {
      await load(await newDeck(f));
    } catch {
      setError("Couldn't deal new faces. Try again.");
    }
  }

  const behind = top ? cards.slice(topIndex + 1).find((c) => c.status === "new") : null;

  return (
    <LightScreen>
      <header
        className="flex items-center gap-3 px-4 pb-4"
        // Snug under the status bar, with room above the card.
        style={{ paddingTop: "max(10px, calc(env(safe-area-inset-top) - 14px))" }}
      >
        <button
          onClick={undo}
          disabled={!history.length}
          aria-label="Undo last swipe"
          className="grid h-12 w-12 place-items-center rounded-full border-0 bg-white shadow-[0_2px_8px_rgba(40,20,90,.08)] disabled:opacity-40"
        >
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="#F2A93B"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M9 14 4 9l5-5" />
            <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
          </svg>
        </button>
        <div className="flex-1 text-center text-[13px] font-bold text-[#5B5670]">
          {top ? "Discover" : "Dealing new faces…"}
        </div>
        <ProfileButton />
      </header>

      {error && (
        <button
          onClick={() => setError(null)}
          className="mx-3 mb-2 rounded-2xl border-0 bg-white px-4 py-2.5 text-left text-[13px] font-semibold text-[#B4236F] shadow-[0_2px_8px_rgba(40,20,90,.08)]"
        >
          {error} <span className="text-[#8A86A0]">· dismiss</span>
        </button>
      )}

      <div className="relative mx-3 flex-1">
        {behind && (
          <div className="absolute inset-0 scale-[.96] overflow-hidden rounded-[16px] bg-[#C9C4DE]">
            {behind.portrait && (
              <img
                src={imgSrc(behind.portrait)}
                alt=""
                className="h-full w-full object-cover opacity-70"
              />
            )}
          </div>
        )}
        {top ? (
          <div
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={() => {
              dragStart.current = null;
              setDrag(0);
            }}
            className="absolute inset-0 touch-none overflow-hidden rounded-[16px] bg-[#8E86B5] shadow-[0_10px_30px_rgba(40,20,90,.18)] select-none"
            style={{
              transform: `translateX(${drag}px) rotate(${drag / 18}deg)`,
              transition: dragStart.current === null ? "transform .25s" : "none",
            }}
          >
            <CardFace
              card={top}
              drag={drag}
              playing={playing === top.id}
              progress={playing === top.id ? progress : 0}
              helloLoading={helloLoading === top.id}
              failed={failed.has(top.id)}
              onRetry={() =>
                setFailed((f) => {
                  const n = new Set(f);
                  n.delete(top.id);
                  return n;
                })
              }
              onPlay={() => void playHello(top)}
              onNope={() => decide(top, "passed")}
              onLike={() => decide(top, "liked")}
              onProfile={() => setProfile(top)}
            />
          </div>
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 rounded-[16px] bg-white p-8 text-center shadow-[0_10px_30px_rgba(40,20,90,.12)]">
            <div className="text-5xl">💜</div>
            <div className="text-2xl font-extrabold">That's everyone</div>
            <p className="m-0 text-sm text-[#5B5670]">
              Chat with your matches, or deal 11 new faces.
            </p>
            <button
              onClick={() => void deal(filters)}
              className="h-12 rounded-full border-0 bg-[#7B2FF2] px-6 text-[15px] font-extrabold text-white"
            >
              Deal new faces
            </button>
            <button
              onClick={() => navigate({ to: "/chats" })}
              className="h-12 rounded-full border-0 bg-[#EEEDF6] px-6 text-[15px] font-extrabold text-[#111]"
            >
              Go to chats
            </button>
          </div>
        )}
      </div>

      <TabBar active="discover" />

      {profile && (
        <ProfileSheet
          card={cardsRef.current.find((c) => c.id === profile.id) ?? profile}
          playing={playing === profile.id}
          progress={playing === profile.id ? progress : 0}
          helloLoading={helloLoading === profile.id}
          onPlay={() => void playHello(profile)}
          onClose={() => setProfile(null)}
          onDecide={(s) => {
            const c = cardsRef.current.find((x) => x.id === profile.id) ?? profile;
            if (c.status === "new") decide(c, s);
            else if (s === "liked") void chatWith(c);
            else setProfile(null);
          }}
          onPhoto={(kind, image) => {
            const c = cardsRef.current.find((x) => x.id === profile.id) ?? profile;
            update({ ...c, photos: { ...c.photos, [kind]: image } });
          }}
          onError={setError}
        />
      )}

      {match && (
        <MatchScreen
          card={match}
          onChat={() => {
            const c = match;
            setMatch(null);
            void chatWith(c);
          }}
          onKeepSwiping={() => setMatch(null)}
        />
      )}

      {filtersOpen && (
        <FiltersSheet
          initial={filters}
          onClose={() => setFiltersOpen(false)}
          onDeal={(f) => void deal(f)}
        />
      )}
    </LightScreen>
  );
}

function CardFace({
  card,
  drag,
  playing,
  progress,
  helloLoading,
  failed,
  onRetry,
  onPlay,
  onNope,
  onLike,
  onProfile,
}: {
  card: Card;
  drag: number;
  playing: boolean;
  progress: number;
  helloLoading: boolean;
  failed: boolean;
  onRetry: () => void;
  onPlay: () => void;
  onNope: () => void;
  onLike: () => void;
  onProfile: () => void;
}) {
  const [tag, place] = cardTags(card.persona);
  return (
    <>
      {card.portrait ? (
        <img
          src={imgSrc(card.portrait)}
          alt={`${card.persona.name}'s portrait`}
          draggable={false}
          className="absolute inset-0 h-full w-full object-cover"
        />
      ) : (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 text-white/90">
          <div className="text-[120px] leading-none font-extrabold opacity-35">
            {card.persona.name.slice(0, 1)}
          </div>
          {failed ? (
            <button
              onClick={onRetry}
              className="h-11 rounded-full border-0 bg-white px-5 text-sm font-extrabold text-[#7B2FF2]"
            >
              Try her photo again
            </button>
          ) : (
            <div className="animate-pulse text-xs font-bold tracking-[.08em] uppercase">
              She's getting ready…
            </div>
          )}
        </div>
      )}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[190px] bg-gradient-to-b from-black/45 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[230px] bg-gradient-to-t from-black/55 to-transparent" />

      {drag > 30 && (
        <div
          className="absolute top-24 left-6 -rotate-12 rounded-xl border-4 border-[#3DDC84] px-3 py-1 text-3xl font-extrabold text-[#3DDC84]"
          style={{ opacity: Math.min(1, drag / SWIPE_AT) }}
        >
          LIKE
        </div>
      )}
      {drag < -30 && (
        <div
          className="absolute top-24 right-6 rotate-12 rounded-xl border-4 border-[#FF4D6D] px-3 py-1 text-3xl font-extrabold text-[#FF4D6D]"
          style={{ opacity: Math.min(1, -drag / SWIPE_AT) }}
        >
          NOPE
        </div>
      )}

      <div className="absolute top-3.5 right-[18px] left-[18px] grid grid-cols-4 gap-1.5">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className={`h-1 rounded-sm ${i === 0 ? "bg-white" : "bg-white/45"}`} />
        ))}
      </div>

      <button
        onClick={onProfile}
        className="absolute top-[28px] right-[18px] left-[18px] border-0 bg-transparent p-0 text-left text-white"
      >
        {/* Small and soft: the photo comes first. */}
        <div className="text-[24px] leading-tight font-bold tracking-tight text-white/85">
          {card.persona.name}, {personaAge(card.persona)}
        </div>
        <Tags tag={tag} place={place} className="mt-1" />
      </button>

      <div className="absolute inset-x-0 bottom-[34px] flex items-center justify-center gap-5">
        <button
          onClick={onNope}
          aria-label="Not her look"
          className="grid h-12 w-12 place-items-center rounded-full border-0 bg-white shadow-[0_4px_12px_rgba(0,0,0,.16)]"
        >
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="#FF4D6D"
            strokeWidth="3.2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
        <VoiceButton
          playing={playing}
          progress={progress}
          loading={helloLoading}
          unheard={!card.hello}
          onClick={onPlay}
        />
        <button
          onClick={onLike}
          aria-label="Like her"
          className="grid h-12 w-12 place-items-center rounded-full border-0 bg-white shadow-[0_4px_12px_rgba(0,0,0,.16)]"
        >
          <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
            <path
              d="M12 21C5 16.2 2 12.8 2 8.6 2 5.5 4.4 3 7.4 3c1.9 0 3.5 1 4.6 2.6C13.1 4 14.7 3 16.6 3 19.6 3 22 5.5 22 8.6c0 4.2-3 7.6-10 12.4z"
              fill="#3DDC84"
            />
          </svg>
        </button>
      </div>
    </>
  );
}

/** Her look and personality under her name: one quiet line of small capitals. */
/** Her location under her name. Ethnicity stays a filter only and is never shown. */
function Tags({ place, className = "" }: { tag?: string; place: string; className?: string }) {
  return (
    <div className={`text-[10.5px] font-bold tracking-[.1em] text-white/80 uppercase ${className}`}>
      {place}
    </div>
  );
}

/** Your profile and coins (Me), top right of Discover. */
function ProfileButton() {
  return (
    <Link
      to="/settings"
      aria-label="Your profile and coins"
      className="grid h-12 w-12 place-items-center rounded-full bg-white shadow-[0_2px_8px_rgba(40,20,90,.08)]"
    >
      <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="7.5" r="4.5" fill="#111" />
        <path d="M3.5 21c.6-4.6 4-7.5 8.5-7.5s7.9 2.9 8.5 7.5z" fill="#111" />
      </svg>
    </Link>
  );
}

const RING = 2 * Math.PI * 41;

/**
 * Her 10-second voice note as one round play button: a soft pulse until you've heard it, a
 * spinner while it loads, then pause with a ring that fills as it plays.
 */
function VoiceButton({
  playing,
  progress,
  loading,
  unheard,
  onClick,
  size = "large",
}: {
  playing: boolean;
  progress: number;
  loading: boolean;
  unheard: boolean;
  onClick: () => void;
  size?: "large" | "small";
}) {
  const outer = size === "large" ? 68 : 60;
  const inner = size === "large" ? 58 : 50;
  const icon = size === "large" ? 24 : 22;
  // On her photo the ring is white; on the light profile page, purple.
  const ring = size === "large" ? "#fff" : "#7B2FF2";
  const track = size === "large" ? "rgba(255,255,255,.35)" : "rgba(123,47,242,.25)";
  return (
    <div
      className="relative grid shrink-0 place-items-center"
      style={{ width: outer, height: outer }}
    >
      {unheard && !playing && !loading && (
        <span
          aria-hidden="true"
          className="absolute inset-0 animate-ping rounded-full bg-[#7B2FF2] opacity-40 [animation-duration:1.8s]"
        />
      )}
      <svg
        width={outer}
        height={outer}
        viewBox="0 0 88 88"
        aria-hidden="true"
        className="absolute inset-0 -rotate-90"
      >
        {(playing || loading) && (
          <circle cx="44" cy="44" r="41" fill="none" stroke={track} strokeWidth="4" />
        )}
        {playing && (
          <circle
            cx="44"
            cy="44"
            r="41"
            fill="none"
            stroke={ring}
            strokeWidth="4"
            strokeLinecap="round"
            strokeDasharray={RING}
            strokeDashoffset={RING * (1 - progress)}
            style={{ transition: "stroke-dashoffset .25s linear" }}
          />
        )}
      </svg>
      <button
        onClick={onClick}
        aria-label={playing ? "Pause her voice note" : "Play her voice note"}
        className="relative grid place-items-center rounded-full border-0 bg-[#7B2FF2] shadow-[0_8px_22px_rgba(123,47,242,.45)]"
        style={{ width: inner, height: inner }}
      >
        {loading ? (
          <span className="h-6 w-6 animate-spin rounded-full border-[3px] border-white/35 border-t-white" />
        ) : playing ? (
          <svg width={icon} height={icon} viewBox="0 0 24 24" aria-hidden="true">
            <rect x="6" y="4.5" width="4" height="15" rx="1.4" fill="#fff" />
            <rect x="14" y="4.5" width="4" height="15" rx="1.4" fill="#fff" />
          </svg>
        ) : (
          <svg
            width={icon}
            height={icon}
            viewBox="0 0 24 24"
            aria-hidden="true"
            style={{ marginLeft: icon / 8 }}
          >
            <path d="M7 4.5v15l12.5-7.5z" fill="#fff" />
          </svg>
        )}
      </button>
    </div>
  );
}

const WAVE = [
  6, 10, 15, 9, 18, 13, 20, 11, 7, 14, 19, 10, 16, 8, 12, 18, 9, 15, 20, 12, 7, 13, 17, 10, 6, 11,
];

/**
 * Her 10-second voice note on her profile, like a voice message: play button, a waveform that
 * fills as it plays, the time left, and a "New" tag until you've heard it.
 */
function VoiceCard({
  playing,
  progress,
  loading,
  unheard,
  onClick,
}: {
  playing: boolean;
  progress: number;
  loading: boolean;
  unheard: boolean;
  onClick: () => void;
}) {
  const left = playing ? Math.max(0, Math.ceil(10 * (1 - progress))) : 10;
  return (
    <div className="flex items-center gap-3 rounded-[22px] bg-white py-3 pr-4 pl-3 shadow-[0_2px_8px_rgba(40,20,90,.08)]">
      <button
        onClick={onClick}
        aria-label={playing ? "Pause her voice note" : "Play her voice note"}
        className="grid h-[52px] w-[52px] shrink-0 place-items-center rounded-full border-0 bg-[#7B2FF2] shadow-[0_4px_12px_rgba(123,47,242,.35)]"
      >
        {loading ? (
          <span className="h-6 w-6 animate-spin rounded-full border-[3px] border-white/35 border-t-white" />
        ) : playing ? (
          <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
            <rect x="6" y="4.5" width="4" height="15" rx="1.4" fill="#fff" />
            <rect x="14" y="4.5" width="4" height="15" rx="1.4" fill="#fff" />
          </svg>
        ) : (
          <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" className="ml-[3px]">
            <path d="M7 4.5v15l12.5-7.5z" fill="#fff" />
          </svg>
        )}
      </button>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex items-center gap-2">
          <span className="text-[15px] font-extrabold">Hear her say hi</span>
          {unheard && !playing && (
            <span className="rounded-full bg-[#F3EEFF] px-2 py-0.5 text-[11px] font-extrabold text-[#7B2FF2]">
              New
            </span>
          )}
        </div>
        <div className="flex h-[22px] items-center gap-[3px]" aria-hidden="true">
          {WAVE.map((h, i) => (
            <span
              key={i}
              className="block w-[3px] rounded-[2px] transition-colors"
              style={{
                height: h,
                background: playing && i / WAVE.length < progress ? "#7B2FF2" : "#D9D4EA",
              }}
            />
          ))}
        </div>
      </div>
      <span className="text-[13px] font-bold text-[#5B5670] tabular-nums">
        0:{String(left).padStart(2, "0")}
      </span>
    </div>
  );
}

function ProfileSheet({
  card,
  playing,
  progress,
  helloLoading,
  onPlay,
  onClose,
  onDecide,
  onPhoto,
  onError,
}: {
  card: Card;
  playing: boolean;
  progress: number;
  helloLoading: boolean;
  onPlay: () => void;
  onClose: () => void;
  onDecide: (s: "liked" | "passed") => void;
  onPhoto: (kind: ProfilePhotoKind, image: string) => void;
  onError: (message: string) => void;
}) {
  const [loading, setLoading] = useState<Set<ProfilePhotoKind>>(new Set());
  const started = useRef(new Set<string>());

  // Her three profile photos are made the first time you open her profile (free).
  useEffect(() => {
    for (const kind of PROFILE_PHOTOS) {
      if (card.photos?.[kind] || started.current.has(kind)) continue;
      if (card.id !== MAIN_CARD && (!card.portrait || !card.sig)) continue;
      started.current.add(kind);
      setLoading((s) => new Set(s).add(kind));
      const from =
        card.id === MAIN_CARD
          ? { references: card.portrait && isImagePath(card.portrait) ? [] : [card.portrait ?? ""] }
          : { portrait: card.portrait!, sig: card.sig! };
      fetchProfilePhoto(card.persona, kind, from)
        .then((r) => onPhoto(kind, r.image))
        .catch((err: Error) => {
          started.current.delete(kind);
          onError(err.message);
        })
        .finally(() =>
          setLoading((s) => {
            const n = new Set(s);
            n.delete(kind);
            return n;
          }),
        );
    }
  }, [card, onPhoto, onError]);

  const [tag, place] = cardTags(card.persona);
  const decided = card.status !== "new";
  return (
    <div
      className="fixed inset-0 z-40 mx-auto flex max-w-[480px] flex-col overflow-y-auto bg-[#EEEDF6]"
      style={{ fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif" }}
      role="dialog"
      aria-label={`${card.persona.name}'s profile`}
    >
      <div className="relative h-[52vh] min-h-[320px] shrink-0">
        {card.portrait && (
          <img
            src={imgSrc(card.portrait)}
            alt={`${card.persona.name}'s portrait`}
            className="h-full w-full object-cover"
          />
        )}
        <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-black/60 to-transparent" />
        <button
          onClick={onClose}
          aria-label="Close her profile"
          className="absolute right-4 grid h-11 w-11 place-items-center rounded-full border-0 bg-white/90"
          style={{ top: "max(16px, env(safe-area-inset-top))" }}
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="#111"
            strokeWidth="2.6"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M6 9l6 6 6-6" />
          </svg>
        </button>
        <div className="absolute right-5 bottom-4 left-5 text-white">
          <div className="text-[24px] leading-tight font-bold tracking-tight text-white/85">
            {card.persona.name}, {personaAge(card.persona)}
          </div>
          <Tags tag={tag} place={place} className="mt-1" />
        </div>
      </div>

      <div className="flex flex-col gap-4 px-4 pt-4 pb-36">
        <p className="m-0 rounded-[20px] bg-white p-4 text-[15px] leading-snug font-semibold shadow-[0_2px_8px_rgba(40,20,90,.06)]">
          {card.blurb ?? "…"}
        </p>
        <VoiceCard
          playing={playing}
          progress={progress}
          loading={helloLoading}
          unheard={!card.hello}
          onClick={onPlay}
        />
        <div className="mt-2 text-[17px] font-extrabold">Her photos</div>
        <div className="grid grid-cols-1 gap-3">
          {PROFILE_PHOTOS.map((kind) => (
            <figure
              key={kind}
              className="relative m-0 aspect-[4/5] overflow-hidden rounded-[16px] bg-[#D9D5EA]"
            >
              {card.photos?.[kind] ? (
                <img
                  src={imgSrc(card.photos[kind])}
                  alt={`${card.persona.name}: ${PROFILE_PHOTO_LABELS[kind]}`}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full flex-col items-center justify-center gap-2 text-[#5B5670]">
                  {loading.has(kind) && (
                    <span className="h-7 w-7 animate-spin rounded-full border-[3px] border-[#7B2FF2] border-t-transparent" />
                  )}
                  <span className="text-sm font-bold">
                    {loading.has(kind) ? "Taking her photo…" : "Photo coming up"}
                  </span>
                </div>
              )}
            </figure>
          ))}
        </div>
      </div>

      <div
        className="fixed inset-x-0 bottom-0 mx-auto flex max-w-[480px] justify-center gap-5 bg-gradient-to-t from-[#EEEDF6] via-[#EEEDF6] to-transparent pt-6"
        style={{ paddingBottom: "max(22px, env(safe-area-inset-bottom))" }}
      >
        {decided ? (
          <button
            onClick={() => onDecide("liked")}
            className="h-14 rounded-full border-0 bg-[#7B2FF2] px-8 text-base font-extrabold text-white shadow-[0_6px_18px_rgba(123,47,242,.45)]"
          >
            Message {card.persona.name}
          </button>
        ) : (
          <>
            <button
              onClick={() => onDecide("passed")}
              aria-label="Not her look"
              className="grid h-12 w-12 place-items-center rounded-full border-0 bg-white shadow-[0_4px_12px_rgba(0,0,0,.16)]"
            >
              <svg
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="#FF4D6D"
                strokeWidth="3.2"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
            <button
              onClick={() => onDecide("liked")}
              aria-label="Like her"
              className="grid h-12 w-12 place-items-center rounded-full border-0 bg-white shadow-[0_4px_12px_rgba(0,0,0,.16)]"
            >
              <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  d="M12 21C5 16.2 2 12.8 2 8.6 2 5.5 4.4 3 7.4 3c1.9 0 3.5 1 4.6 2.6C13.1 4 14.7 3 16.6 3 19.6 3 22 5.5 22 8.6c0 4.2-3 7.6-10 12.4z"
                  fill="#3DDC84"
                />
              </svg>
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function MatchScreen({
  card,
  onChat,
  onKeepSwiping,
}: {
  card: Card;
  onChat: () => void;
  onKeepSwiping: () => void;
}) {
  // Safari's bars take this screen's colours while it shows: purple at the top, pink at the
  // bottom, with light status-bar text. Restored on close.
  useEffect(() => {
    const html = document.documentElement;
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    const prev = meta?.content;
    meta?.setAttribute("content", "#7B2FF2");
    html.classList.add("page-match");
    return () => {
      html.classList.remove("page-match");
      if (meta && prev) meta.setAttribute("content", prev);
    };
  }, []);

  return (
    <div
      className="fixed inset-0 z-50 mx-auto flex max-w-[480px] flex-col items-center justify-center gap-6 bg-gradient-to-b from-[#7B2FF2] to-[#E556B4] px-8 text-center text-white"
      style={{ fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif" }}
      role="dialog"
      aria-label="It's a match"
    >
      <div className="text-[44px] leading-none font-extrabold tracking-tight">It's a match!</div>
      <p className="m-0 text-base font-semibold opacity-90">
        {card.persona.name} liked you back. Say hi, she's waiting.
      </p>
      {card.portrait && (
        <img
          src={imgSrc(card.portrait)}
          alt={card.persona.name}
          className="h-56 w-56 rounded-full border-[6px] border-white object-cover shadow-[0_10px_30px_rgba(0,0,0,.25)]"
        />
      )}
      <button
        onClick={onChat}
        className="h-14 w-full max-w-xs rounded-full border-0 bg-white text-base font-extrabold text-[#7B2FF2]"
      >
        Send a message
      </button>
      <button
        onClick={onKeepSwiping}
        className="h-12 w-full max-w-xs rounded-full border-2 border-white/80 bg-transparent text-base font-extrabold text-white"
      >
        Keep swiping
      </button>
    </div>
  );
}

function FiltersSheet({
  initial,
  onClose,
  onDeal,
}: {
  initial: DeckFilters;
  onClose: () => void;
  onDeal: (f: DeckFilters) => void;
}) {
  const [f, setF] = useState<DeckFilters>(initial);
  // Swipe the sheet down by its top (handle and title) to close it.
  const [dragY, setDragY] = useState(0);
  const dragFrom = useRef<number | null>(null);
  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    dragFrom.current = e.clientY;
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    if (dragFrom.current !== null) setDragY(Math.max(0, e.clientY - dragFrom.current));
  };
  const onUp = () => {
    if (dragFrom.current === null) return;
    dragFrom.current = null;
    if (dragY > 90) onClose();
    else setDragY(0);
  };
  return (
    <div
      className="fixed inset-0 z-40 mx-auto flex max-w-[480px] flex-col bg-[#1B1530]/35"
      role="dialog"
      aria-label="Shuffle her look"
      onClick={onClose}
    >
      <div
        className="mt-auto flex max-h-[88vh] flex-col rounded-t-[28px] bg-[#EEEDF6]"
        style={{
          fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif",
          transform: `translateY(${dragY}px)`,
          transition: dragFrom.current === null ? "transform .2s ease-out" : "none",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="touch-none px-4 pt-2.5 select-none"
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
        >
          <div aria-hidden className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-[#C9C4DE]" />
          <div className="flex items-center">
            <h2 className="m-0 flex-1 text-2xl font-extrabold">Shuffle her look</h2>
            <button
              onClick={() => setF({})}
              onPointerDown={(e) => e.stopPropagation()}
              aria-label="All random"
              className="grid h-10 w-10 place-items-center rounded-full border-0 bg-white text-[#7B2FF2] shadow-[0_2px_8px_rgba(40,20,90,.08)]"
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5" />
              </svg>
            </button>
          </div>
          <p className="mt-1 mb-3 text-[13px] text-[#5B5670]">
            Pick what you like. Anything left on Any is a surprise.
          </p>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4">
          {FILTER_KEYS.map((k) => (
            <div key={k} className="mb-3.5">
              <div className="mb-1.5 text-xs font-extrabold tracking-[.06em] text-[#5B5670] uppercase">
                {PERSONA_LABELS[k]}
              </div>
              <div className="flex flex-wrap gap-2">
                {[{ id: "", label: "Any" }, ...PERSONA_OPTIONS[k]].map((o) => {
                  const on = (f[k] ?? "") === o.id;
                  return (
                    <button
                      key={o.id || "any"}
                      onClick={() => {
                        const next = { ...f };
                        if (o.id) next[k] = o.id;
                        else delete next[k];
                        setF(next);
                      }}
                      aria-pressed={on}
                      className={`h-9 rounded-full border-0 px-3.5 text-[13px] font-bold ${on ? "bg-[#7B2FF2] text-white" : "bg-white text-[#111]"}`}
                    >
                      {o.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
        {/* Always on screen, under the scrolling options. */}
        <div
          className="px-4 pt-3"
          style={{ paddingBottom: "max(16px, env(safe-area-inset-bottom))" }}
        >
          <button
            onClick={() => onDeal(f)}
            className="h-14 w-full rounded-full border-0 bg-[#7B2FF2] text-base font-extrabold text-white shadow-[0_6px_18px_rgba(123,47,242,.35)]"
          >
            See 12 new matches
          </button>
        </div>
      </div>
    </div>
  );
}
