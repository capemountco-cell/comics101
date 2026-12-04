import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { PhotoViewer } from "@/components/PhotoViewer";

const photos = ["blob:a", "blob:b", "blob:c"];

function open(src: string) {
  const onNavigate = vi.fn();
  const onClose = vi.fn();
  render(
    <PhotoViewer
      src={src}
      photos={photos}
      onNavigate={onNavigate}
      onClose={onClose}
      alt="photo"
      fileName="p.jpg"
    />,
  );
  return { onNavigate, onClose };
}

describe("photo viewer", () => {
  it("steps to the previous and next photo", () => {
    // The strip slides first, then asks for the new photo.
    vi.useFakeTimers();
    try {
      const { onNavigate } = open("blob:b");
      fireEvent.click(screen.getByRole("button", { name: "Previous photo" }));
      act(() => vi.advanceTimersByTime(1000));
      expect(onNavigate).toHaveBeenLastCalledWith("blob:a");
      fireEvent.click(screen.getByRole("button", { name: "Next photo" }));
      act(() => vi.advanceTimersByTime(1000));
      expect(onNavigate).toHaveBeenLastCalledWith("blob:c");
    } finally {
      vi.useRealTimers();
    }
  });
  it("disables previous on the first photo and next on the last", () => {
    open("blob:a");
    expect(screen.getByRole("button", { name: "Previous photo" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Next photo" })).toBeEnabled();
  });
  it("closes from the Close button and shows the position", () => {
    const { onClose } = open("blob:c");
    expect(screen.getByRole("button", { name: "Next photo" })).toBeDisabled();
    fireEvent.click(screen.getByText("Close"));
    expect(onClose).toHaveBeenCalled();
    expect(screen.getByText("3/3")).toBeInTheDocument();
  });
});
