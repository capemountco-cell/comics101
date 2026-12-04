import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { VoicemailList } from "@/components/VoicemailList";
import {
  EMPTY_VOICEMAILS,
  FIRST_VOICEMAIL_MS,
  MAX_CATCH_UP,
  MAX_GAP_MS,
  MIN_GAP_MS,
  afterCall,
  deliverDue,
} from "@/lib/voicemail";

const H = 60 * 60 * 1000;
let n = 0;
const id = () => `vm${++n}`;

describe("voicemail schedule", () => {
  it("leaves nothing before the first call", () => {
    expect(deliverDue(EMPTY_VOICEMAILS, Date.now()).added).toBe(0);
  });

  it("leaves the first one 12 hours after the first call, then at random gaps", () => {
    const t0 = 1_000_000_000_000;
    let s = afterCall(EMPTY_VOICEMAILS, t0);
    expect(s.nextAt).toBe(t0 + FIRST_VOICEMAIL_MS);
    // A later call doesn't move the clock.
    expect(afterCall(s, t0 + H)).toBe(s);

    expect(deliverDue(s, t0 + 11 * H, () => 0.5, id).added).toBe(0);
    const r = deliverDue(s, t0 + 12 * H, () => 0.5, id);
    expect(r.added).toBe(1);
    expect(r.state.items[0]!.at).toBe(t0 + 12 * H);
    s = r.state;
    const gap = s.nextAt! - (t0 + 12 * H);
    expect(gap).toBeGreaterThanOrEqual(MIN_GAP_MS);
    expect(gap).toBeLessThanOrEqual(MAX_GAP_MS);
  });

  it("doesn't flood the list after a long time away", () => {
    const t0 = 1_000_000_000_000;
    const s = afterCall(EMPTY_VOICEMAILS, t0);
    const now = t0 + 30 * 24 * H;
    const r = deliverDue(s, now, () => 0, id);
    expect(r.added).toBe(MAX_CATCH_UP);
    expect(r.state.nextAt!).toBeGreaterThan(now);
  });
});

describe("VoicemailList", () => {
  it("charges to unlock a voicemail, then plays it", async () => {
    const play = vi.fn(() => Promise.resolve());
    vi.stubGlobal(
      "Audio",
      class {
        play = play;
        pause = vi.fn();
      },
    );
    const onUnlock = vi.fn(async () => "blob:vm");
    const onHeard = vi.fn();
    render(
      <VoicemailList
        name="Elena"
        items={[{ id: "a", at: Date.now(), seconds: 20 }]}
        price={5}
        onUnlock={onUnlock}
        onHeard={onHeard}
        onBack={() => {}}
      />,
    );
    expect(screen.getByText("5 coins")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /for 5 coins/ }));
    await waitFor(() => expect(play).toHaveBeenCalled());
    expect(onUnlock).toHaveBeenCalledWith("a");
    expect(onHeard).toHaveBeenCalledWith("a");
    vi.unstubAllGlobals();
  });

  it("replays an unlocked voicemail without charging", () => {
    const play = vi.fn(() => Promise.resolve());
    vi.stubGlobal(
      "Audio",
      class {
        play = play;
        pause = vi.fn();
      },
    );
    const onUnlock = vi.fn(async () => null);
    render(
      <VoicemailList
        name="Elena"
        items={[{ id: "a", at: Date.now(), seconds: 20, url: "blob:a", transcript: "Hey you" }]}
        price={5}
        onUnlock={onUnlock}
        onHeard={() => {}}
        onBack={() => {}}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Play/ }));
    expect(play).toHaveBeenCalled();
    expect(onUnlock).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
