import { describe, it, expect } from "vitest";
import { BurstTypingTracker } from "@/lib/client/anticheat";

describe("BurstTypingTracker", () => {
  it("flags >60 chars added in <2s following >15s idle", () => {
    const tracker = new BurstTypingTracker();
    // Initial edit at t=1000
    expect(tracker.recordTextChange(1, "", "SELECT ", 1000).detected).toBe(false);

    // 16s idle gap -> sudden 65-char insertion within 800ms
    const step1 = tracker.recordTextChange(
      1,
      "SELECT ",
      "SELECT " + "a".repeat(35),
      17_200
    );
    expect(step1.detected).toBe(false);

    const step2 = tracker.recordTextChange(
      1,
      "SELECT " + "a".repeat(35),
      "SELECT " + "a".repeat(65),
      17_900
    );
    expect(step2.detected).toBe(true);
    expect(step2.charsAdded).toBe(65);
    expect(step2.idleBeforeMs).toBeGreaterThan(15_000);
  });

  it("does not flag normal continuous typing without >15s idle", () => {
    const tracker = new BurstTypingTracker();
    let text = "";
    for (let i = 0; i < 10; i++) {
      const next = text + "1234567890";
      const res = tracker.recordTextChange(2, text, next, 1000 + i * 150);
      expect(res.detected).toBe(false);
      text = next;
    }
  });
});
