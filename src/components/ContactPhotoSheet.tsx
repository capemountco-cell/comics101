// Picks her contact photo: any one of the photos she has sent. The chosen photo stands for her
// on the call screen and in the chat header.
import { Check } from "lucide-react";
import { useEffect, useState } from "react";
import { GlassSheet } from "@/components/GlassSheet";

export type ContactPhotoOption = { id: string; url: string };

type Props = {
  open: boolean;
  onClose: () => void;
  name: string;
  /** Every photo she has sent, oldest first. */
  photos: ContactPhotoOption[];
  /** The current contact photo's id, if one is set. */
  current: string | null;
  /** Saves the choice; null goes back to the default picture. */
  onSave: (photoId: string | null) => void;
};

export function ContactPhotoSheet({ open, onClose, name, photos, current, onSave }: Props) {
  const [picked, setPicked] = useState<string | null>(current);
  useEffect(() => {
    if (open) setPicked(current);
  }, [open, current]);

  // Newest first: the photo you're thinking of is usually a recent one.
  const list = [...photos].reverse();

  return (
    <GlassSheet open={open} onClose={onClose} labelledBy="contact-photo-title">
      <div className="flex flex-col gap-0.5 pr-12">
        <h2 id="contact-photo-title" className="text-xl font-semibold tracking-tight">
          Her contact photo
        </h2>
        <p className="text-sm text-[#5B5670]">Pick any photo {name} has sent you</p>
      </div>

      {list.length === 0 ? (
        <p className="py-10 text-center text-sm text-[#5B5670]">
          No photos yet. Ask her for one, then come back here.
        </p>
      ) : (
        <div
          role="radiogroup"
          aria-label="Her photos"
          className="-mx-1 grid min-h-0 grid-cols-3 gap-2 overflow-y-auto px-1 py-1"
        >
          {list.map((p, i) => {
            const selected = picked === p.id;
            return (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={selected}
                aria-label={`Photo ${list.length - i}`}
                onClick={() => setPicked(p.id)}
                className={`relative aspect-[3/4] overflow-hidden rounded-2xl border-[3px] transition ${
                  selected ? "border-white" : "border-transparent"
                }`}
              >
                <img
                  src={p.url}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="size-full object-cover"
                />
                {selected && (
                  <span className="absolute right-1.5 top-1.5 grid size-6 place-items-center rounded-full bg-[#7B2FF2] text-white">
                    <Check className="size-3.5" strokeWidth={3} />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      <div className="flex flex-col gap-1.5">
        <button
          type="button"
          disabled={!picked || picked === current}
          onClick={() => onSave(picked)}
          className="h-[54px] rounded-full bg-[#7B2FF2] text-base font-semibold text-white transition active:scale-[0.98] disabled:bg-[#E4E1F0] disabled:text-[#8A86A0]"
        >
          Set as contact photo
        </button>
        {current && (
          <button
            type="button"
            onClick={() => onSave(null)}
            className="h-12 rounded-xl text-[15px] font-semibold text-[#5B5670]"
          >
            Use her default picture
          </button>
        )}
      </div>
    </GlassSheet>
  );
}
