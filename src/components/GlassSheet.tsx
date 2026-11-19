// Bottom sheet in the Omega style: dark glass, grab handle, slides up on phones,
// centered dialog on larger screens. Closes on backdrop tap or Escape.
import { X } from "lucide-react";
import { useEffect, type ReactNode } from "react";

type Props = {
  open: boolean;
  onClose: () => void;
  labelledBy: string;
  children: ReactNode;
};

export function GlassSheet({ open, onClose, labelledBy, children }: Props) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelledBy}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-md animate-in fade-in sm:items-center"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative flex max-h-[88dvh] w-full max-w-md flex-col gap-4 rounded-t-[28px] border border-white/[0.08] bg-neutral-950/95 px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_-20px_60px_-20px_rgba(0,0,0,0.6)] backdrop-blur-2xl animate-in slide-in-from-bottom-4 sm:rounded-3xl sm:pt-6"
      >
        <div aria-hidden className="mx-auto h-1 w-10 rounded-full bg-white/15 sm:hidden" />
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute right-4 top-4 flex size-11 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-white/70 transition-colors hover:bg-white/[0.08] hover:text-white"
        >
          <X className="size-4" strokeWidth={2} />
        </button>
        {children}
      </div>
    </div>
  );
}
