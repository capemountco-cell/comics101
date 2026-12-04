import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ContactPhotoSheet } from "@/components/ContactPhotoSheet";
import { PhotoViewer } from "@/components/PhotoViewer";

const photos = [
  { id: "a", url: "blob:a" },
  { id: "b", url: "blob:b" },
  { id: "c", url: "blob:c" },
];

describe("ContactPhotoSheet", () => {
  it("saves the photo you pick", () => {
    const onSave = vi.fn();
    render(
      <ContactPhotoSheet
        open
        onClose={() => {}}
        name="Elena"
        photos={photos}
        current={null}
        onSave={onSave}
      />,
    );
    const save = screen.getByRole("button", { name: "Set as contact photo" });
    expect(save).toBeDisabled();
    // Newest first.
    const radios = screen.getAllByRole("radio");
    expect(radios).toHaveLength(3);
    fireEvent.click(radios[0]!);
    expect(radios[0]).toHaveAttribute("aria-checked", "true");
    fireEvent.click(save);
    expect(onSave).toHaveBeenCalledWith("c");
  });

  it("can go back to her default picture", () => {
    const onSave = vi.fn();
    render(
      <ContactPhotoSheet
        open
        onClose={() => {}}
        name="Elena"
        photos={photos}
        current="b"
        onSave={onSave}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Use her default picture" }));
    expect(onSave).toHaveBeenCalledWith(null);
  });
});

describe("PhotoViewer contact photo", () => {
  it("sets the photo on screen as her contact photo", () => {
    const onSetContact = vi.fn();
    render(
      <PhotoViewer
        src="blob:b"
        photos={photos.map((p) => p.url)}
        alt="Photo"
        fileName="x.jpg"
        onClose={() => {}}
        onSetContact={onSetContact}
      />,
    );
    const btn = screen.getByRole("button", { name: "Contact photo" });
    expect(btn).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(btn);
    expect(onSetContact).toHaveBeenCalledWith("blob:b");
  });
});
