// Full-screen "Shuffle her look" picker for Discover: a live figure on top that changes with each
// pick (hair colour, body shape, age, personality), and big tappable tiles instead of plain chips.
import { useEffect, useRef, useState, type PointerEvent } from "react";
import type { DeckFilters } from "@/lib/discover";
import { PERSONA_LABELS, PERSONA_OPTIONS } from "@/lib/persona";

type Shape = { s: number; b: number; w: number; h: number };

/** Half-widths (shoulder, bust, waist, hip) of the figure for each body type. */
const BODY_SHAPES: Record<string, Shape> = {
  any: { s: 28, b: 28, w: 21, h: 30 },
  hourglass: { s: 29, b: 33, w: 17, h: 36 },
  voluptuous: { s: 32, b: 37, w: 27, h: 39 },
  athletic: { s: 32, b: 28, w: 23, h: 27 },
  slim: { s: 24, b: 22, w: 16, h: 23 },
  thick: { s: 29, b: 30, w: 25, h: 42 },
};

/** Hair swatch colours (top, bottom of the gradient). */
const HAIR_COLORS: Record<string, [string, string]> = {
  "honey-blonde": ["#E9C27A", "#B98A3E"],
  platinum: ["#F4EEDC", "#CFC6AE"],
  brunette: ["#7A4B2A", "#4A2B17"],
  black: ["#2A2430", "#0E0B12"],
  auburn: ["#A2402A", "#6B2416"],
  copper: ["#E07A3A", "#A9481C"],
  balayage: ["#D8A863", "#5A3420"],
};

const PERSONALITY_EMOJI: Record<string, string> = {
  flirty: "😏",
  sweet: "🥰",
  bold: "😎",
  shy: "🙈",
  witty: "😜",
};

/** The figure's outline (viewBox 0 0 120 260, centred on x=60). */
function bodyPath({ s, b, w, h }: Shape): string {
  const L = (d: number) => (60 - d).toFixed(1);
  const R = (d: number) => (60 + d).toFixed(1);
  return [
    `M ${L(5)} 52 L ${L(5)} 60`,
    `C ${L(13)} 62 ${L(s)} 62 ${L(s)} 74`,
    `C ${L(s)} 84 ${L(b)} 86 ${L(b)} 96`,
    `C ${L(b)} 108 ${L(w)} 112 ${L(w)} 124`,
    `C ${L(w)} 136 ${L(h)} 140 ${L(h)} 154`,
    `C ${L(h)} 182 ${L(h * 0.55)} 212 ${L(h * 0.42)} 250`,
    `L ${L(4)} 250 L ${L(2.5)} 174 L ${R(2.5)} 174 L ${R(4)} 250 L ${R(h * 0.42)} 250`,
    `C ${R(h * 0.55)} 212 ${R(h)} 182 ${R(h)} 154`,
    `C ${R(h)} 140 ${R(w)} 136 ${R(w)} 124`,
    `C ${R(w)} 112 ${R(b)} 108 ${R(b)} 96`,
    `C ${R(b)} 86 ${R(s)} 84 ${R(s)} 74`,
    `C ${R(s)} 62 ${R(13)} 62 ${R(5)} 60 L ${R(5)} 52 Z`,
  ].join(" ");
}

/** Eases the figure from one shape to the next instead of jumping. */
function useTween(target: Shape): Shape {
  const [cur, setCur] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    const start = performance.now();
    const a = { ...from.current };
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - start) / 320);
      const e = 1 - Math.pow(1 - k, 3);
      const next = {
        s: a.s + (target.s - a.s) * e,
        b: a.b + (target.b - a.b) * e,
        w: a.w + (target.w - a.w) * e,
        h: a.h + (target.h - a.h) * e,
      };
      from.current = next;
      setCur(next);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target.s, target.b, target.w, target.h]);
  return cur;
}

export function Figure({
  body,
  hair,
  size = 220,
  animate = true,
}: {
  body?: string | undefined;
  hair?: string | undefined;
  size?: number;
  animate?: boolean;
}) {
  const target = BODY_SHAPES[body ?? "any"] ?? BODY_SHAPES["any"]!;
  const tweened = useTween(target);
  const shape = animate ? tweened : target;
  const [top, bottom] = hair
    ? (HAIR_COLORS[hair] ?? ["#C9C4DE", "#A79FC4"])
    : ["#CFC8E6", "#A99FCF"];
  const id = `g${body ?? "any"}${hair ?? "any"}${size}`;
  return (
    <svg width={(size * 120) / 260} height={size} viewBox="0 0 120 260" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}h`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={top} style={{ transition: "stop-color .3s" }} />
          <stop offset="1" stopColor={bottom} style={{ transition: "stop-color .3s" }} />
        </linearGradient>
        <linearGradient id={`${id}b`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset="1" stopColor="#DCD6EE" />
        </linearGradient>
      </defs>
      {/* Long hair behind the head and shoulders. */}
      <path d="M39 36 C37 8 83 8 81 36 L85 104 Q60 113 35 104 Z" fill={`url(#${id}h)`} />
      <path d={bodyPath(shape)} fill={`url(#${id}b)`} stroke="#CFC8E6" strokeWidth="1" />
      <circle cx="60" cy="34" r="15" fill={`url(#${id}b)`} stroke="#CFC8E6" strokeWidth="1" />
      {/* Fringe over the top of the head. */}
      <path d="M44 34 C43 14 77 14 76 34 C70 24 52 23 44 34 Z" fill={`url(#${id}h)`} />
    </svg>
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
  const pick = (k: keyof DeckFilters, id: string) => {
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
      <div className="mx-4 mb-3 flex items-center gap-4 rounded-3xl bg-gradient-to-br from-[#7B2FF2] to-[#E556B4] px-5 py-3 text-white shadow-[0_10px_28px_rgba(123,47,242,.28)]">
        <div className="grid h-[160px] w-[88px] shrink-0 place-items-center rounded-2xl bg-white/15">
          <Figure body={f.body} hair={f.hairColor} size={148} />
        </div>
        <div className="min-w-0">
          <div className="text-[38px] leading-none" aria-hidden="true">
            {f.personality ? PERSONALITY_EMOJI[f.personality] : "🎲"}
          </div>
          <div className="mt-2 text-[20px] leading-tight font-extrabold">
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
            {[ANY, ...PERSONA_OPTIONS.hairColor].map((o) => {
              const [a, b] = HAIR_COLORS[o.id] ?? ["#FFFFFF", "#FFFFFF"];
              return (
                <Tile
                  key={o.id || "any"}
                  on={is("hairColor", o.id)}
                  onClick={() => pick("hairColor", o.id)}
                  label={o.label}
                  className="h-[96px] w-[84px] px-1"
                >
                  <span
                    className="h-11 w-11 rounded-full shadow-inner"
                    style={{
                      background: o.id
                        ? `linear-gradient(160deg, ${a}, ${b})`
                        : "conic-gradient(#E9C27A, #A2402A, #2A2430, #F4EEDC, #E07A3A, #7A4B2A, #E9C27A)",
                    }}
                  />
                  <span className="text-center leading-tight">{o.label}</span>
                </Tile>
              );
            })}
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
                className="h-[128px] w-[86px] px-1"
              >
                <Figure body={o.id || undefined} hair={f.hairColor} size={84} animate={false} />
                <span className="text-center leading-tight">{o.label}</span>
              </Tile>
            ))}
          </Row>
        </Section>

        <Section title={PERSONA_LABELS.personality}>
          <div className="grid grid-cols-3 gap-2.5 px-4">
            {[ANY, ...PERSONA_OPTIONS.personality].map((o) => (
              <Tile
                key={o.id || "any"}
                on={is("personality", o.id)}
                onClick={() => pick("personality", o.id)}
                label={o.label}
                className="h-[92px] px-1.5"
              >
                <span className="text-[28px] leading-none" aria-hidden="true">
                  {o.id ? PERSONALITY_EMOJI[o.id] : "🎲"}
                </span>
                <span className="text-center leading-tight">{o.label}</span>
              </Tile>
            ))}
          </div>
        </Section>

        <Section title={PERSONA_LABELS.ethnicity}>
          <div className="flex flex-wrap gap-2 px-4 pb-2">
            {[ANY, ...PERSONA_OPTIONS.ethnicity].map((o) => {
              const on = is("ethnicity", o.id);
              return (
                <button
                  key={o.id || "any"}
                  onClick={() => pick("ethnicity", o.id)}
                  aria-pressed={on}
                  className={`h-10 rounded-full border-0 px-4 text-[13px] font-bold transition-transform active:scale-95 ${on ? "bg-[#7B2FF2] text-white" : "bg-white text-[#111]"}`}
                >
                  {o.label}
                </button>
              );
            })}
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
