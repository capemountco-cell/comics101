// Photos are stored either as a path to a bundled file ("/elena/ref/3.jpg") or as base64 image
// bytes. JPEG base64 also starts with "/" ("/9j/…"), so a leading slash alone isn't a path.

/** True for a bundled file path, false for base64 image data. */
export const isImagePath = (s: string) => s.startsWith("/") && !s.startsWith("/9j/");

/** An <img> src for a stored photo: the path as-is, or a data URI of the right type. */
export function imageSrc(s: string): string {
  if (isImagePath(s)) return s;
  const mime = s.startsWith("iVBOR")
    ? "image/png"
    : s.startsWith("UklGR")
      ? "image/webp"
      : "image/jpeg";
  return `data:${mime};base64,${s}`;
}
