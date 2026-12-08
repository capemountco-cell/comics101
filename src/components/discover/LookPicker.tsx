// Full-screen "Shuffle her look" picker for Discover: a live figure on top that changes with each
// pick (hair colour, body shape, age, personality), and big tappable tiles instead of plain chips.
import { useEffect, useRef, useState, type PointerEvent } from "react";
import type { DeckFilters } from "@/lib/discover";
import { PERSONA_LABELS, PERSONA_OPTIONS } from "@/lib/persona";

type StickerKey = "hairColor" | "ethnicity" | "body" | "personality";

/** Illustrated sticker for an option (public/look/<key>-<id>.webp); "" is Any. */
const stickerSrc = (key: StickerKey, id: string) => `/look/${key}-${id || "any"}.webp`;

function Sticker({
  k,
  id,
  size,
  className = "",
}: {
  k: StickerKey;
  id: string;
  size: number;
  className?: string;
}) {
  return (
    <img
      src={stickerSrc(k, id)}
      alt=""
      aria-hidden="true"
      width={size}
      height={size}
      draggable={false}
      className={`pointer-events-none object-contain drop-shadow-[0_4px_6px_rgba(40,20,90,.18)] select-none ${className}`}
      style={{ width: size, height: size }}
    />
  );
}

const Check = () => (
  <span className="absolute top-1.5 right-1.5 grid h-5 w-5 place-items-center rounded-full bg-[#7B2FF2] text-white shadow">
    <svg
      width="11"
      height="11"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M5 12l5 5L20 7" />
    </svg>
  </span>
);

function Tile({
  on,
  onClick,
  label,
  children,
  className = "",
}: {
  on: boolean;
  onClick: () => void;
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <button
      onClick={onClick}
      aria-pressed={on}
      aria-label={label}
      className={`relative flex shrink-0 flex-col items-center justify-center gap-1.5 rounded-2xl border-0 bg-white text-[12.5px] font-bold text-[#111] transition-transform duration-150 active:scale-95 ${
        on
          ? "shadow-[0_0_0_2.5px_#7B2FF2,0_6px_16px_rgba(123,47,242,.22)]"
          : "shadow-[0_2px_8px_rgba(40,20,90,.06)]"
      } ${className}`}
    >
      {children}
      {on && <Check />}
    </button>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-5">
      <div className="mb-2 px-4 text-xs font-extrabold tracking-[.06em] text-[#5B5670] uppercase">
        {title}
      </div>
      {children}
    </section>
  );
}

/** A row that scrolls sideways, so every option stays one tap away without a wall of chips. */
const Row = ({ children }: { children: React.ReactNode }) => (
  <div className="flex gap-2.5 overflow-x-auto px-4 pt-1 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
    {children}
  </div>
);

const ANY = { id: "", label: "Any" };

export function LookPicker({
  initial,
  onClose,
  onDeal,
}: {
  initial: DeckFilters;
  onClose: () => void;
  onDeal: (f: DeckFilters) => void;
}) {
  const [f, setF] = useState<DeckFilters>(initial);
  const [spin, setSpin] = useState(0);
  // The preview's head shows the face option tapped last (hair, ethnicity or personality).
  const [lastFace, setLastFace] = useState<StickerKey | null>(null);
  const pick = (k: keyof DeckFilters, id: string) => {
    if (k === "hairColor" || k === "ethnicity" || k === "personality") setLastFace(id ? k : null);
    const next = { ...f };
    if (id) next[k] = id;
    else delete next[k];
    setF(next);
  };
  const is = (k: keyof DeckFilters, id: string) => (f[k] ?? "") === id;

  // Full screen: the status bar and page behind match this screen while it is open.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  // Swipe down from the header to close, as well as the back button.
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
    if (dragY > 110) onClose();
    else setDragY(0);
  };

  const label = (k: keyof DeckFilters) => PERSONA_OPTIONS[k].find((o) => o.id === f[k])?.label;
  const summary = (["age", "hairColor", "body", "personality", "ethnicity"] as const)
    .map(label)
    .filter(Boolean)
    .join(" · ");
  // Otherwise: her hair if picked, else her personality, else her ethnicity.
  const fallback: StickerKey = f.hairColor
    ? "hairColor"
    : f.personality
      ? "personality"
      : "ethnicity";
  const faceKey = lastFace && f[lastFace] ? lastFace : fallback;
  const face: { k: StickerKey; id: string } = { k: faceKey, id: f[faceKey] ?? "" };

  return (
    <div
      className="fixed inset-0 z-40 mx-auto flex max-w-[480px] flex-col bg-[#EEEDF6] text-[#111]"
      role="dialog"
      aria-label="Shuffle her look"
      style={{
        fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif",
        transform: `translateY(${dragY}px)`,
        transition: dragFrom.current === null ? "transform .2s ease-out" : "none",
      }}
    >
      <div
        className="flex touch-none items-center gap-3 px-4 pb-2 select-none"
        style={{ paddingTop: "max(12px, env(safe-area-inset-top))" }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      >
        <button
          onClick={onClose}
          onPointerDown={(e) => e.stopPropagation()}
          aria-label="Back"
          className="grid h-11 w-11 place-items-center rounded-full border-0 bg-white text-[#111] shadow-[0_2px_8px_rgba(40,20,90,.08)]"
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </button>
        <h2 className="m-0 flex-1 text-center text-[17px] font-extrabold">Shuffle her look</h2>
        <button
          onClick={() => {
            setF({});
            setLastFace(null);
            setSpin((n) => n + 1);
          }}
          onPointerDown={(e) => e.stopPropagation()}
          aria-label="All random"
          className="grid h-11 w-11 place-items-center rounded-full border-0 bg-white text-[#7B2FF2] shadow-[0_2px_8px_rgba(40,20,90,.08)]"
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
            style={{ transform: `rotate(${spin * 360}deg)`, transition: "transform .5s ease" }}
          >
            <path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5" />
          </svg>
        </button>
      </div>

      {/* Live preview: changes as you pick. */}
      <div className="mx-4 mb-3 flex items-center gap-3 rounded-3xl bg-gradient-to-br from-[#7B2FF2] to-[#E556B4] px-4 py-3 text-white shadow-[0_10px_28px_rgba(123,47,242,.28)]">
        <div className="relative h-[156px] w-[112px] shrink-0 overflow-hidden rounded-2xl bg-white/15">
          {/* Her body, with the picked face on top as her head. */}
          <Sticker
            key={`b${f.body ?? ""}`}
            k="body"
            id={f.body ?? ""}
            size={104}
            className="look-pop absolute top-[50px] left-1"
          />
          <Sticker
            key={`f${face.k}${face.id}`}
            k={face.k}
            id={face.id}
            size={64}
            className="look-pop absolute top-1.5 left-6"
          />
        </div>
        <div className="min-w-0">
          <div className="text-[20px] leading-tight font-extrabold">
            {summary ? "Your type" : "Total surprise"}
          </div>
          <div className="mt-1 text-[13px] leading-snug text-white/85">
            {summary || "Tap below to pick, or leave it all on Any."}
          </div>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto pt-2">
        <Section title={PERSONA_LABELS.age}>
          <Row>
            {[ANY, ...PERSONA_OPTIONS.age].map((o) => (
              <Tile
                key={o.id || "any"}
                on={is("age", o.id)}
                onClick={() => pick("age", o.id)}
                label={o.label}
                className="h-[68px] w-[76px]"
              >
                <span className="text-[19px] font-extrabold tracking-tight">
                  {o.id ? o.label : "🎲"}
                </span>
                <span className="text-[11px] font-semibold text-[#5B5670]">
                  {o.id ? "years" : "Any"}
                </span>
              </Tile>
            ))}
          </Row>
        </Section>

        <Section title={PERSONA_LABELS.hairColor}>
          <Row>
            {[ANY, ...PERSONA_OPTIONS.hairColor].map((o) => (
              <Tile
                key={o.id || "any"}
                on={is("hairColor", o.id)}
                onClick={() => pick("hairColor", o.id)}
                label={o.label}
                className="h-[118px] w-[88px] px-1"
              >
                <Sticker k="hairColor" id={o.id} size={72} />
                <span className="text-center leading-tight">{o.label}</span>
              </Tile>
            ))}
          </Row>
        </Section>

        <Section title={PERSONA_LABELS.ethnicity}>
          <Row>
            {[ANY, ...PERSONA_OPTIONS.ethnicity].map((o) => (
              <Tile
                key={o.id || "any"}
                on={is("ethnicity", o.id)}
                onClick={() => pick("ethnicity", o.id)}
                label={o.label}
                className="h-[118px] w-[88px] px-1"
              >
                <Sticker k="ethnicity" id={o.id} size={72} />
                <span className="text-center leading-tight">{o.label}</span>
              </Tile>
            ))}
          </Row>
        </Section>

        <Section title={PERSONA_LABELS.body}>
          <Row>
            {[ANY, ...PERSONA_OPTIONS.body].map((o) => (
              <Tile
                key={o.id || "any"}
                on={is("body", o.id)}
                onClick={() => pick("body", o.id)}
                label={o.label}
                className="h-[136px] w-[92px] px-1"
              >
                <Sticker k="body" id={o.id} size={92} />
                <span className="text-center leading-tight">{o.label}</span>
              </Tile>
            ))}
          </Row>
        </Section>

        <Section title={PERSONA_LABELS.personality}>
          <div className="grid grid-cols-3 gap-2.5 px-4 pb-2">
            {[ANY, ...PERSONA_OPTIONS.personality].map((o) => (
              <Tile
                key={o.id || "any"}
                on={is("personality", o.id)}
                onClick={() => pick("personality", o.id)}
                label={o.label}
                className="h-[118px] px-1.5"
              >
                <Sticker k="personality" id={o.id} size={68} />
                <span className="text-center leading-tight">{o.label}</span>
              </Tile>
            ))}
          </div>
        </Section>
      </div>

      {/* Always on screen, under the scrolling options. */}
      <div
        className="px-4 pt-3"
        style={{ paddingBottom: "max(16px, env(safe-area-inset-bottom))" }}
      >
        <button
          onClick={() => onDeal(f)}
          className="h-14 w-full rounded-full border-0 bg-[#7B2FF2] text-base font-extrabold text-white shadow-[0_6px_18px_rgba(123,47,242,.35)] transition-transform active:scale-[.98]"
        >
          See 12 new matches
        </button>
      </div>
    </div>
  );
}
