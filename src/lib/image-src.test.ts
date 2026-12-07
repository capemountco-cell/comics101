import { describe, expect, it } from "vitest";
import { imageSrc, isImagePath } from "./image-src";

describe("imageSrc", () => {
  it("keeps bundled paths", () => {
    expect(isImagePath("/elena/ref/3.jpg")).toBe(true);
    expect(imageSrc("/elena/ref/3.jpg")).toBe("/elena/ref/3.jpg");
  });
  it("treats JPEG base64 (which starts with a slash) as data", () => {
    expect(isImagePath("/9j/4AAQSkZJRg")).toBe(false);
    expect(imageSrc("/9j/4AAQSkZJRg")).toBe("data:image/jpeg;base64,/9j/4AAQSkZJRg");
  });
  it("labels PNG data", () => {
    expect(imageSrc("iVBORw0KGgo")).toBe("data:image/png;base64,iVBORw0KGgo");
  });
});
