import { describe, expect, it } from "vitest";

import { isUnread } from "./chat-list";

const msg = (role: "assistant" | "user", createdAt: number) => ({
  id: "m",
  role,
  content: "hi",
  createdAt,
});

describe("isUnread", () => {
  it("marks her message sent after you last looked", () => {
    expect(isUnread({ id: "a", last: msg("assistant", 200) }, { a: 100 })).toBe(true);
  });
  it("is read once you've looked since", () => {
    expect(isUnread({ id: "a", last: msg("assistant", 100) }, { a: 200 })).toBe(false);
  });
  it("never marks your own message", () => {
    expect(isUnread({ id: "a", last: msg("user", 200) }, { a: 100 })).toBe(false);
  });
  it("doesn't light up chats from before tracking began", () => {
    expect(isUnread({ id: "a", last: msg("assistant", 200) }, {})).toBe(false);
  });
});
