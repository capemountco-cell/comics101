// Full-screen photo viewer. Swipe down, tap the backdrop, tap ✕ or press Escape to close.
// "Save" uses the share sheet where available (iPhone: "Save Image" puts it in the camera
// roll), and falls back to a normal download.
import { Download, X } from "lucide-react";
import { useEffect, useRef, useState, type PointerEvent } from "react";

type Props = {
  src: string | null;
  alt: string;
  fileName: string;
  onClose: () => void;
};

const DISMISS_DISTANCE = 120;

export function PhotoViewer({ src, alt, fileName, onClose }: Props) {
  const [dragY, setDragY] = useState(0);
  const [saving, setSaving] = useState(false);
  const start = useRef<{ y: number; id: number } | null>(null);
  // A drag must never count as a tap on the backdrop.
  const dragged = useRef(false);

  useEffect(() => {
    if (!src) return;
    setDragY(0);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [src, onClose]);

  if (!src) return null;

  function onDown(e: PointerEvent<HTMLDivElement>) {
    start.current = { y: e.clientY, id: e.pointerId };
    dragged.current = false;
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function onMove(e: PointerEvent<HTMLDivElement>) {
    if (!start.current || start.current.id !== e.pointerId) return;
    const dy = e.clientY - start.current.y;
    if (Math.abs(dy) > 6) dragged.current = true;
    setDragY(Math.max(0, dy));
  }
  function onUp() {
    if (!start.current) return;
    start.current = null;
    if (dragY > DISMISS_DISTANCE) onClose();
    else setDragY(0);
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

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Photo"
      className="fixed inset-0 z-[60] flex flex-col"
      style={{ backgroundColor: `rgba(0,0,0,${fade})` }}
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
          className="grid size-12 place-items-center rounded-full border border-white/10 bg-white/10 text-white backdrop-blur-2xl"
        >
          <X className="size-5" />
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            void save();
          }}
          disabled={saving}
          className="flex h-12 items-center gap-2 rounded-full bg-white px-5 text-[15px] font-semibold text-black disabled:opacity-60"
        >
          <Download className="size-4" strokeWidth={2.25} />
          {saving ? "Saving…" : "Save"}
        </button>
      </div>

      <div
        className="flex min-h-0 flex-1 touch-none items-center justify-center p-3"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      >
        <img
          src={src}
          alt={alt}
          onClick={(e) => e.stopPropagation()}
          draggable={false}
          className="max-h-full max-w-full select-none rounded-2xl object-contain"
          style={{
            transform: `translateY(${dragY}px) scale(${1 - Math.min(dragY, 300) / 1500})`,
            transition: start.current ? "none" : "transform 200ms ease",
          }}
        />
      </div>
      <p
        className="pb-[max(1rem,env(safe-area-inset-bottom))] text-center text-xs text-white/50"
        style={{ opacity: fade }}
      >
        Swipe down to close
      </p>
    </div>
  );
}
