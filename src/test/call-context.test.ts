import { afterEach, describe, expect, it, vi } from "vitest";

import { callGreeting, parseContext } from "@/server/call-endpoint";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("call context", () => {
  it("trims and caps what the browser sends", () => {
    const c = parseContext({
      herName: "  Elena ",
      userName: "Mike\n",
      memories: ["a".repeat(500), "", 7, "likes pasta"],
      recent: Array.from({ length: 30 }, (_, i) => `Him: ${i}`),
    });
    expect(c.herName).toBe("Elena");
    expect(c.userName).toBe("Mike");
    expect(c.memories).toHaveLength(2);
    expect(c.memories[0]).toHaveLength(300);
    expect(c.recent).toHaveLength(12);
    expect(parseContext(null)).toMatchObject({ herName: "Elena", userName: "", memories: [] });
  });

  it("falls back to a greeting with his name when the writer fails", async () => {
    vi.stubEnv("OPENAI_API_KEY", "test");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("down", { status: 500 })),
    );
    vi.spyOn(console, "error").mockImplementation(() => {});
    const hello = await callGreeting(parseContext({ userName: "Mike" }));
    expect(hello.name).toBe("Mike");
    expect(hello.greeting).toMatch(/^Hey Mike,/);
    const anon = await callGreeting(parseContext({}));
    expect(anon.greeting).toMatch(/^Hey you,/);
  });
});
