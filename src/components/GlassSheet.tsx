// Bottom sheet in the site's light style: white card, grab handle, slides up on phones,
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
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#1B1530]/35 backdrop-blur-sm animate-in fade-in sm:items-center"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative flex max-h-[88dvh] w-full max-w-md flex-col gap-4 rounded-t-3xl border border-[#E4E1F0] bg-white px-6 text-[#111] pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_-20px_60px_-20px_rgba(40,20,90,0.25)] backdrop-blur-2xl animate-in slide-in-from-bottom-4 sm:rounded-3xl sm:pt-6"
      >
        <div aria-hidden className="mx-auto h-1 w-10 rounded-full bg-[#D9D5E8] sm:hidden" />
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute right-4 top-4 flex size-11 items-center justify-center rounded-xl border border-[#E4E1F0] bg-[#F4F3FA] text-[#5B5670] transition-colors hover:text-[#111]"
        >
          <X className="size-4" strokeWidth={2} />
        </button>
        {children}
      </div>
    </div>
  );
}
