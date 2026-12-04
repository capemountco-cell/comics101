import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { CallScreen } from "@/components/CallScreen";

function show() {
  render(
    <CallScreen
      open
      onClose={() => {}}
      name="Elena"
      walletId="11111111-1111-1111-1111-111111111111"
      context={async () => ({
        context: { herName: "Elena", userName: "", memories: [], summary: "", recent: [] },
        variables: {},
      })}
    />,
  );
}

afterEach(() => vi.unstubAllGlobals());

describe("CallScreen", () => {
  it("offers three voices and remembers the pick", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 503 })),
    );
    show();
    const radios = screen.getAllByRole("radio");
    expect(radios).toHaveLength(3);
    fireEvent.click(screen.getByRole("radio", { name: /Honey/ }));
    expect(screen.getByRole("radio", { name: /Honey/ })).toHaveAttribute("aria-checked", "true");
    expect(localStorage.getItem("elena.callVoice")).toBe("honey");
    expect(screen.getByRole("button", { name: "Call Elena" })).toBeInTheDocument();
    expect(screen.getByText(/10 coins a minute/)).toBeInTheDocument();
  });

  it("asks for the microphone when it's blocked", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 503 })),
    );
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia: vi.fn(async () => Promise.reject(new Error("denied"))) },
    });
    show();
    fireEvent.click(screen.getByRole("button", { name: "Call Elena" }));
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("Allow the microphone to talk to Elena."),
    );
  });

  it("shows the server's reason when a call can't start", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) =>
        String(init?.body).includes("session")
          ? new Response(JSON.stringify({ error: "Voice calls aren't set up yet." }), {
              status: 503,
            })
          : new Response("{}", { status: 503 }),
      ),
    );
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia: vi.fn(async () => ({ getTracks: () => [] })) },
    });
    show();
    fireEvent.click(screen.getByRole("button", { name: "Call Elena" }));
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("Voice calls aren't set up yet."),
    );
  });
});
