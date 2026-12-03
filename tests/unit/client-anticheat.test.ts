import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { AntiCheatMonitor, BurstTypingTracker } from "@/lib/client/anticheat";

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

  it("resets question window and idle baseline cleanly on template/code reset", () => {
    const tracker = new BurstTypingTracker();
    expect(tracker.recordTextChange(3, "", "SELECT 1", 1000).detected).toBe(false);

    // 20s idle gap -> resetTracker clears idle baseline without triggering burst
    tracker.resetTracker(3, 21_000);
    const afterReset = tracker.recordTextChange(
      3,
      "-- template\n".repeat(6),
      "-- template\n".repeat(6) + "SELECT * FROM visits",
      21_400
    );
    expect(afterReset.detected).toBe(false);
    expect(afterReset.idleBeforeMs).toBeLessThanOrEqual(400);
  });
});

describe("AntiCheatMonitor telemetry & canary handling", () => {
  let docListeners: Record<string, Array<(e: unknown) => void>>;
  let winListeners: Record<string, Array<(e: unknown) => void>>;
  let visibilityState: string;
  let fullscreenElement: unknown;
  let selectionText: string;

  beforeEach(() => {
    vi.useFakeTimers();
    docListeners = {};
    winListeners = {};
    visibilityState = "visible";
    fullscreenElement = {};
    selectionText = "";

    vi.stubGlobal("document", {
      get visibilityState() {
        return visibilityState;
      },
      get fullscreenElement() {
        return fullscreenElement;
      },
      addEventListener: (type: string, fn: (e: unknown) => void) => {
        (docListeners[type] ??= []).push(fn);
      },
      removeEventListener: (type: string, fn: (e: unknown) => void) => {
        docListeners[type] = (docListeners[type] ?? []).filter((f) => f !== fn);
      },
    });

    vi.stubGlobal("window", {
      getSelection: () => ({ toString: () => selectionText }),
      addEventListener: (type: string, fn: (e: unknown) => void) => {
        (winListeners[type] ??= []).push(fn);
      },
      removeEventListener: (type: string, fn: (e: unknown) => void) => {
        winListeners[type] = (winListeners[type] ?? []).filter((f) => f !== fn);
      },
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("preserves ongoing away-durations across periodic flushes and does not re-trigger flush timer", () => {
    const onHighSeverityFlush = vi.fn();
    const notices: string[] = [];
    const monitor = new AntiCheatMonitor({
      enabled: true,
      highSeverityDebounceMs: 2000,
      onHighSeverityFlush,
      onNotice: (n) => notices.push(n.message),
    });
    monitor.attach();

    // Candidate leaves tab & exits fullscreen at t=1000
    vi.setSystemTime(1000);
    visibilityState = "hidden";
    docListeners["visibilitychange"]?.forEach((fn) => fn({}));
    fullscreenElement = null;
    docListeners["fullscreenchange"]?.forEach((fn) => fn({}));

    // Periodic sync runs at t=15000 while candidate is STILL away
    vi.setSystemTime(15_000);
    const periodicBatch = monitor.flushQueuedEvents(15_000);
    expect(periodicBatch).toEqual([]);

    // Must not schedule a redundant 2s high-severity flush
    vi.advanceTimersByTime(3000);
    expect(onHighSeverityFlush).not.toHaveBeenCalled();

    // Candidate returns at t=21000 (after 20s away) -> full duration recorded with notice
    vi.setSystemTime(21_000);
    visibilityState = "visible";
    docListeners["visibilitychange"]?.forEach((fn) => fn({}));
    fullscreenElement = {};
    docListeners["fullscreenchange"]?.forEach((fn) => fn({}));

    const finalEvents = monitor.peekQueuedEvents();
    expect(finalEvents).toHaveLength(2);
    expect(finalEvents[0]).toMatchObject({ eventType: "tab_switch", durationMs: 20_000 });
    expect(finalEvents[1]).toMatchObject({ eventType: "fullscreen_exit", durationMs: 20_000 });
    expect(notices.some((m) => m.includes("20.0s"))).toBe(true);

    // Acknowledge removes only confirmed count
    monitor.acknowledgeQueuedEvents(1);
    expect(monitor.peekQueuedEvents()).toHaveLength(1);
    expect(monitor.peekQueuedEvents()[0]?.eventType).toBe("fullscreen_exit");

    monitor.detach();
  });

  it("stops propagation on direct canary copy and detects Ctrl+A selection containing CANARY_TOKEN_TRAP_", () => {
    const monitor = new AntiCheatMonitor({
      enabled: true,
      onHighSeverityFlush: vi.fn(),
    });
    monitor.attach();

    // 1. Direct copy on canary span stops propagation so React onCopy won't double-fire
    const stopPropagation = vi.fn();
    const preventDefault = vi.fn();
    const canaryTarget = {
      closest: (selector: string) =>
        selector === '[data-canary-trap="true"]' ? canaryTarget : null,
    };
    docListeners["copy"]?.forEach((fn) =>
      fn({
        target: canaryTarget,
        preventDefault,
        stopPropagation,
      })
    );
    expect(preventDefault).toHaveBeenCalledTimes(1);
    expect(stopPropagation).toHaveBeenCalledTimes(1);

    // 2. Ctrl+A + Ctrl+C where target is outer container outside [data-canary-trap="true"]
    selectionText = "Header text\n// CANARY_TOKEN_TRAP_JAVASCRIPT: DO_NOT_COPY_SNIPPET";
    const outerTarget = { closest: () => null };
    const preventDefault2 = vi.fn();
    const stopPropagation2 = vi.fn();
    docListeners["copy"]?.forEach((fn) =>
      fn({
        target: outerTarget,
        preventDefault: preventDefault2,
        stopPropagation: stopPropagation2,
      })
    );

    const events = monitor.peekQueuedEvents();
    expect(events).toHaveLength(2);
    expect(events.every((e) => e.eventType === "canary_triggered")).toBe(true);

    monitor.detach();
  });

  it("does not enqueue burst_typing_anomaly when resetTracker is used after >15s idle", () => {
    const onHighSeverityFlush = vi.fn();
    const monitor = new AntiCheatMonitor({
      enabled: true,
      onHighSeverityFlush,
    });
    monitor.attach();

    monitor.recordEditorInput(7, "", "a", 1000);
    // 20s later, user clicks Reset Template / Reset Buggy Code (restores >60 chars)
    monitor.resetTracker(7, 21_000);
    // Followed immediately by normal short edits
    monitor.recordEditorInput(7, "x".repeat(80), "x".repeat(90), 21_300);

    expect(monitor.peekQueuedEvents()).toHaveLength(0);
    expect(onHighSeverityFlush).not.toHaveBeenCalled();

    monitor.detach();
  });
});
