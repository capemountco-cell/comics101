// Full-screen photo viewer. Swipe down, tap the backdrop, tap ✕ / Close or press Escape to close.
// Previous / next: swipe left or right (the photos follow your finger and glide into place),
// the arrow buttons, or the arrow keys. Neighbouring photos sit beside the current one, so a
// swipe shows the next photo coming in rather than swapping it at the end.
// "Save" uses the share sheet where available (iPhone: "Save Image" puts it in the camera
// roll), and falls back to a normal download.
import { Check, ChevronLeft, ChevronRight, Download, UserRound, X } from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
} from "react";

type Props = {
  src: string | null;
  alt: string;
  fileName: string;
  onClose: () => void;
  /** Every photo she has sent, oldest first, for previous / next. */
  photos?: string[];
  /** Shows another photo from `photos`. */
  onNavigate?: (src: string) => void;
  /** Saves the photo on screen as her contact photo. */
  onSetContact?: (src: string) => void;
  /** The current contact photo, to mark it as already set. */
  contactSrc?: string | null | undefined;
};

const DISMISS_DISTANCE = 120;
const GAP = 16; // px between photos on the strip
const SLIDE_MS = 320;
const EASE = "cubic-bezier(0.22, 0.61, 0.36, 1)";

type Drag = {
  id: number;
  x: number;
  y: number;
  axis: "x" | "y" | null;
  lastX: number;
  lastT: number;
  v: number; // px per ms, sideways
};

export function PhotoViewer({
  src,
  alt,
  fileName,
  onClose,
  photos = [],
  onNavigate,
  onSetContact,
  contactSrc,
}: Props) {
  const [dragY, setDragY] = useState(0);
  const [offset, setOffset] = useState(0); // sideways position of the strip, px
  const [animate, setAnimate] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [saving, setSaving] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const busy = useRef(false); // a slide is in flight
  const pending = useRef<string | null>(null);
  // A drag must never count as a tap on the backdrop.
  const dragged = useRef(false);

  const index = src ? photos.indexOf(src) : -1;
  const prev = index > 0 ? photos[index - 1] : undefined;
  const next = index >= 0 && index < photos.length - 1 ? photos[index + 1] : undefined;

  const width = () => (stage.current?.clientWidth ?? window.innerWidth) + GAP;

  // After the parent swaps `src`, the new photo is already where the old neighbour was:
  // snap the strip back to centre in the same frame, without animating.
  useLayoutEffect(() => {
    if (pending.current && pending.current === src) {
      pending.current = null;
      setAnimate(false);
      setOffset(0);
      busy.current = false;
    }
  }, [src]);

  const go = useCallback(
    (dir: -1 | 1) => {
      const target = dir === 1 ? next : prev;
      if (!target || busy.current) return;
      busy.current = true;
      setAnimate(true);
      setOffset(-dir * width());
      window.setTimeout(() => {
        pending.current = target;
        onNavigate?.(target);
        // If the photo didn't change after all, don't leave the strip stuck to one side.
        window.setTimeout(() => {
          if (pending.current !== target) return;
          pending.current = null;
          busy.current = false;
          setAnimate(false);
          setOffset(0);
        }, 400);
      }, SLIDE_MS);
    },
    [next, prev, onNavigate],
  );

  useEffect(() => {
    if (!src) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowLeft") go(-1);
      else if (e.key === "ArrowRight") go(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [src, onClose, go]);

  useEffect(() => {
    if (!src) return;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = overflow;
    };
  }, [src]);

  if (!src) return null;

  function onDown(e: PointerEvent<HTMLDivElement>) {
    if (busy.current) return;
    const now = performance.now();
    drag.current = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      axis: null,
      lastX: e.clientX,
      lastT: now,
      v: 0,
    };
    dragged.current = false;
    setDragging(true);
    setAnimate(false);
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function onMove(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.axis && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) {
      d.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
      dragged.current = true;
    }
    if (d.axis === "x") {
      const now = performance.now();
      const dt = now - d.lastT;
      if (dt > 0) d.v = 0.8 * ((e.clientX - d.lastX) / dt) + 0.2 * d.v;
      d.lastX = e.clientX;
      d.lastT = now;
      // Past the first or last photo the strip resists, like a rubber band.
      const edge = (dx > 0 && !prev) || (dx < 0 && !next);
      setOffset(edge ? dx * 0.3 : dx);
    } else if (d.axis === "y") {
      setDragY(Math.max(0, dy));
    }
  }

  function onUp() {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    setDragging(false);
    if (d.axis === "y") {
      if (dragY > DISMISS_DISTANCE) onClose();
      else {
        setAnimate(true);
        setDragY(0);
      }
      return;
    }
    if (d.axis !== "x") return;
    const w = width();
    const flick = Math.abs(d.v) > 0.45;
    if ((offset < -w * 0.22 || (flick && d.v < 0)) && next) go(1);
    else if ((offset > w * 0.22 || (flick && d.v > 0)) && prev) go(-1);
    else {
      setAnimate(true);
      setOffset(0);
    }
  }

  async function save() {
    if (!src) return;
    setSaving(true);
    try {
      const blob = await (await fetch(src)).blob();
      const file = new File([blob], fileName, { type: blob.type || "image/jpeg" });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file] });
      } else {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(file);
        a.download = fileName;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      }
    } catch {
      // Share sheet dismissed: nothing to do.
    } finally {
      setSaving(false);
    }
  }

  const fade = Math.max(0, 1 - dragY / 400);
  const slides: { key: string; src: string; at: -1 | 0 | 1 }[] = [];
  if (prev) slides.push({ key: prev, src: prev, at: -1 });
  slides.push({ key: src, src, at: 0 });
  if (next) slides.push({ key: next, src: next, at: 1 });

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Photo"
      className="fixed inset-0 z-[60] flex flex-col"
      style={{
        backgroundColor: `rgba(238,237,246,${fade})`,
        transition: dragging ? "none" : `background-color ${SLIDE_MS}ms ${EASE}`,
      }}
      onClick={() => {
        if (dragged.current) {
          dragged.current = false;
          return;
        }
        onClose();
      }}
    >
      <div
        className="flex items-center justify-between px-3 pt-[max(0.75rem,env(safe-area-inset-top))]"
        style={{ opacity: fade }}
      >
        <button
          type="button"
          aria-label="Close photo"
          onClick={onClose}
          className="grid size-12 place-items-center rounded-xl border border-[#E4E1F0] bg-white text-[#111] shadow-[0_2px_8px_rgba(40,20,90,.08)]"
        >
          <X className="size-5" />
        </button>
        <div className="flex items-center gap-2">
          {onSetContact && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (src !== contactSrc) onSetContact(src);
              }}
              aria-pressed={src === contactSrc}
              className="flex h-12 items-center gap-2 rounded-xl border border-[#E4E1F0] bg-white px-4 text-[15px] font-semibold text-[#111] shadow-[0_2px_8px_rgba(40,20,90,.08)]"
            >
              {src === contactSrc ? (
                <Check className="size-4" strokeWidth={2.5} />
              ) : (
                <UserRound className="size-4" strokeWidth={2.25} />
              )}
              Contact photo
            </button>
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              void save();
            }}
            disabled={saving}
            className="flex h-12 items-center gap-2 rounded-xl bg-[#7B2FF2] px-5 text-[15px] font-semibold text-white disabled:opacity-60"
          >
            <Download className="size-4" strokeWidth={2.25} />
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      </div>

      <div
        ref={stage}
        className="relative min-h-0 flex-1 touch-none overflow-hidden"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      >
        <div
          className="absolute inset-0 will-change-transform"
          style={{
            transform: `translate3d(${offset}px, ${dragY}px, 0) scale(${1 - Math.min(dragY, 300) / 1500})`,
            transition: animate ? `transform ${SLIDE_MS}ms ${EASE}` : "none",
          }}
        >
          {slides.map((s) => (
            <div
              key={s.key}
              className="absolute inset-0 flex items-center justify-center p-3"
              style={{ transform: `translate3d(calc(${s.at * 100}% + ${s.at * GAP}px), 0, 0)` }}
              aria-hidden={s.at !== 0}
            >
              <img
                src={s.src}
                alt={s.at === 0 ? alt : ""}
                onClick={(e) => e.stopPropagation()}
                draggable={false}
                decoding="async"
                className="max-h-full max-w-full select-none rounded-2xl object-contain"
              />
            </div>
          ))}
        </div>
      </div>

      <div
        className="flex items-center justify-between gap-3 px-3 pb-[max(1rem,env(safe-area-inset-bottom))]"
        style={{ opacity: fade }}
      >
        <button
          type="button"
          aria-label="Previous photo"
          disabled={!prev}
          onClick={(e) => {
            e.stopPropagation();
            go(-1);
          }}
          className="grid size-12 place-items-center rounded-xl border border-[#E4E1F0] bg-white text-[#111] shadow-[0_2px_8px_rgba(40,20,90,.08)] transition active:scale-[0.94] disabled:opacity-30"
        >
          <ChevronLeft className="size-5" />
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onClose();
          }}
          className="flex h-12 items-center rounded-xl px-5 text-[15px] font-semibold text-[#5B5670]"
        >
          Close
          {photos.length > 1 && index >= 0 && (
            <span className="ml-2 text-xs font-normal text-[#8A86A0] tabular-nums">
              {index + 1}/{photos.length}
            </span>
          )}
        </button>
        <button
          type="button"
          aria-label="Next photo"
          disabled={!next}
          onClick={(e) => {
            e.stopPropagation();
            go(1);
          }}
          className="grid size-12 place-items-center rounded-xl border border-[#E4E1F0] bg-white text-[#111] shadow-[0_2px_8px_rgba(40,20,90,.08)] transition active:scale-[0.94] disabled:opacity-30"
        >
          <ChevronRight className="size-5" />
        </button>
      </div>
    </div>
  );
}
