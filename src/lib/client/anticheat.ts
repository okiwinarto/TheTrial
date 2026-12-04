"use client";

import {
  DEFAULT_LOCALE,
  getAntiCheatNoticeMessage,
  type Locale,
} from "@/lib/i18n";
import {
  calculateIntegrityDeduction,
  detectBurstTyping,
  type IntegrityEventType,
  type IntegritySeverity,
} from "@/lib/trial/trust-score";

export interface QueuedIntegrityEvent {
  eventType: IntegrityEventType;
  durationMs: number;
  metadata?: Record<string, unknown> | null;
}

export interface AntiCheatBannerNotice {
  eventType: IntegrityEventType;
  severity: IntegritySeverity;
  message: string;
  atMs: number;
}

export interface AntiCheatMonitorOptions {
  enabled: boolean;
  onHighSeverityFlush: () => void;
  onNotice?: (notice: AntiCheatBannerNotice) => void;
  onFullscreenStateChange?: (isFullscreen: boolean) => void;
  getLocale?: () => Locale;
  highSeverityDebounceMs?: number;
}

const HIGH_URGENCY_EVENTS = new Set<IntegrityEventType>([
  "canary_triggered",
  "devtools_or_shortcut",
  "burst_typing_anomaly",
  "paste_attempt",
  "drop_attempt",
  "fullscreen_exit",
  "tab_switch",
  "window_blur",
]);

/**
 * Tracks rolling 2-second input bursts following >15s idle gaps to detect
 * rapid off-screen transcription without false-flagging normal coding speed.
 */
export class BurstTypingTracker {
  private lastActivityByQuestion = new Map<number, number>();
  private windowByQuestion = new Map<
    number,
    { startMs: number; charsAdded: number; idleBeforeMs: number }
  >();

  recordTextChange(
    questionId: number,
    prevText: string,
    nextText: string,
    nowMs = Date.now()
  ): { detected: boolean; charsAdded: number; idleBeforeMs: number } {
    const lastActivity = this.lastActivityByQuestion.get(questionId) ?? nowMs;
    const charsDelta = nextText.length - prevText.length;

    if (charsDelta <= 0) {
      this.lastActivityByQuestion.set(questionId, nowMs);
      return { detected: false, charsAdded: 0, idleBeforeMs: 0 };
    }

    let win = this.windowByQuestion.get(questionId);
    if (!win || nowMs - win.startMs >= 2000) {
      win = {
        startMs: nowMs,
        charsAdded: charsDelta,
        idleBeforeMs: Math.max(0, nowMs - lastActivity),
      };
      this.windowByQuestion.set(questionId, win);
    } else {
      win.charsAdded += charsDelta;
    }

    this.lastActivityByQuestion.set(questionId, nowMs);

    const elapsedMs = nowMs - win.startMs;
    if (detectBurstTyping(win.charsAdded, elapsedMs, win.idleBeforeMs)) {
      const result = {
        detected: true,
        charsAdded: win.charsAdded,
        idleBeforeMs: win.idleBeforeMs,
      };
      this.windowByQuestion.delete(questionId);
      return result;
    }

    return { detected: false, charsAdded: charsDelta, idleBeforeMs: win.idleBeforeMs };
  }

  /**
   * Clears any open burst window and resets the idle baseline for `questionId`
   * (used when resetting an editor to its starter template).
   */
  resetTracker(questionId: number, nowMs = Date.now()): void {
    this.windowByQuestion.delete(questionId);
    this.lastActivityByQuestion.set(questionId, nowMs);
  }
}

function isDevtoolsOrForbiddenShortcut(e: KeyboardEvent): boolean {
  const key = e.key.toUpperCase();
  if (e.key === "F12") return true;

  const hasModifier = e.ctrlKey || e.metaKey;
  if (hasModifier && e.shiftKey && (key === "I" || key === "J" || key === "C" || key === "K")) {
    return true;
  }
  if (e.metaKey && e.altKey && (key === "I" || key === "J" || key === "C")) {
    return true;
  }
  if (hasModifier && !e.shiftKey && !e.altKey && (key === "U" || key === "S" || key === "P")) {
    return true;
  }
  return false;
}

/**
 * Browser-side proctoring telemetry monitor. Never requests camera or microphone access.
 * Tracks focus/tab/fullscreen durations, blocks clipboard/context-menu/DevTools shortcuts,
 * and schedules a 2s debounced flush on high-severity events.
 */
export class AntiCheatMonitor {
  private readonly options: AntiCheatMonitorOptions;
  private readonly burstTracker = new BurstTypingTracker();
  private queue: QueuedIntegrityEvent[] = [];
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private hiddenSinceMs: number | null = null;
  private blurredSinceMs: number | null = null;
  private fullscreenExitedSinceMs: number | null = null;
  private wasFullscreen = false;
  private attached = false;

  constructor(options: AntiCheatMonitorOptions) {
    this.options = options;
  }

  attach(): void {
    if (this.attached || typeof document === "undefined" || !this.options.enabled) {
      return;
    }
    this.attached = true;
    this.wasFullscreen = Boolean(document.fullscreenElement);

    document.addEventListener("visibilitychange", this.handleVisibilityChange);
    window.addEventListener("blur", this.handleWindowBlur);
    window.addEventListener("focus", this.handleWindowFocus);
    document.addEventListener("fullscreenchange", this.handleFullscreenChange);
    document.addEventListener("paste", this.handlePaste, true);
    document.addEventListener("drop", this.handleDrop, true);
    document.addEventListener("dragover", this.handleDragOver, true);
    document.addEventListener("copy", this.handleCopy, true);
    document.addEventListener("cut", this.handleCopy, true);
    document.addEventListener("contextmenu", this.handleContextMenu, true);
    window.addEventListener("keydown", this.handleKeyDown, true);
  }

  detach(): void {
    if (!this.attached || typeof document === "undefined") {
      return;
    }
    this.attached = false;

    if (this.flushTimer !== null) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }

    document.removeEventListener("visibilitychange", this.handleVisibilityChange);
    window.removeEventListener("blur", this.handleWindowBlur);
    window.removeEventListener("focus", this.handleWindowFocus);
    document.removeEventListener("fullscreenchange", this.handleFullscreenChange);
    document.removeEventListener("paste", this.handlePaste, true);
    document.removeEventListener("drop", this.handleDrop, true);
    document.removeEventListener("dragover", this.handleDragOver, true);
    document.removeEventListener("copy", this.handleCopy, true);
    document.removeEventListener("cut", this.handleCopy, true);
    document.removeEventListener("contextmenu", this.handleContextMenu, true);
    window.removeEventListener("keydown", this.handleKeyDown, true);
  }

  /**
   * Returns a non-destructive snapshot of queued completed events without
   * cutting off ongoing away-durations or triggering flush timers.
   */
  peekQueuedEvents(): QueuedIntegrityEvent[] {
    return this.queue.slice();
  }

  /**
   * Removes `count` confirmed events from the front of the queue after a successful sync.
   */
  acknowledgeQueuedEvents(count: number): void {
    const safeCount = Math.max(0, Math.min(this.queue.length, Math.floor(count)));
    if (safeCount > 0) {
      this.queue.splice(0, safeCount);
    }
  }

  /**
   * Finalizes any open away-durations directly into the queue (for final submission)
   * without scheduling a redundant high-severity flush timer.
   */
  finalizeOngoingDurations(nowMs = Date.now()): void {
    if (this.hiddenSinceMs !== null) {
      const durationMs = Math.max(0, Math.round(nowMs - this.hiddenSinceMs));
      this.hiddenSinceMs = null;
      this.queue.push({
        eventType: "tab_switch",
        durationMs,
        metadata: { finalizedOnFlush: true },
      });
    }
    if (this.blurredSinceMs !== null) {
      const durationMs = Math.max(0, Math.round(nowMs - this.blurredSinceMs));
      this.blurredSinceMs = null;
      this.queue.push({
        eventType: "window_blur",
        durationMs,
        metadata: { finalizedOnFlush: true },
      });
    }
    if (this.fullscreenExitedSinceMs !== null) {
      const durationMs = Math.max(0, Math.round(nowMs - this.fullscreenExitedSinceMs));
      this.fullscreenExitedSinceMs = null;
      this.queue.push({
        eventType: "fullscreen_exit",
        durationMs,
        metadata: { finalizedOnFlush: true },
      });
    }
  }

  /**
   * Drains queued events. Leaves ongoing away-durations intact unless `finalizeOngoing` is true.
   */
  flushQueuedEvents(nowMs = Date.now(), finalizeOngoing = false): QueuedIntegrityEvent[] {
    if (finalizeOngoing) {
      this.finalizeOngoingDurations(nowMs);
    }

    if (this.queue.length === 0) return [];
    const drained = this.queue;
    this.queue = [];
    return drained;
  }

  private activeLocale(): Locale {
    return this.options.getLocale?.() ?? DEFAULT_LOCALE;
  }

  reportCanaryTriggered(metadata?: Record<string, unknown>): void {
    this.enqueue(
      "canary_triggered",
      0,
      metadata ?? { source: "dom_canary" },
      getAntiCheatNoticeMessage("canary_triggered", this.activeLocale())
    );
  }

  recordEditorInput(
    questionId: number,
    prevText: string,
    nextText: string,
    nowMs = Date.now()
  ): void {
    const check = this.burstTracker.recordTextChange(
      questionId,
      prevText,
      nextText,
      nowMs
    );
    if (check.detected) {
      this.enqueue(
        "burst_typing_anomaly",
        0,
        {
          questionId,
          charsAdded: check.charsAdded,
          idleBeforeMs: check.idleBeforeMs,
        },
        getAntiCheatNoticeMessage("burst_typing_anomaly", this.activeLocale())
      );
    }
  }

  /**
   * Resets burst-typing tracking for `questionId` without enqueuing an anomaly
   * when resetting an editor back to its template.
   */
  resetTracker(questionId: number, nowMs = Date.now()): void {
    this.burstTracker.resetTracker(questionId, nowMs);
  }

  private enqueue(
    eventType: IntegrityEventType,
    durationMs: number,
    metadata?: Record<string, unknown> | null,
    noticeMessage?: string
  ): void {
    const safeDuration = Math.max(0, Math.round(durationMs));
    this.queue.push({
      eventType,
      durationMs: safeDuration,
      metadata: metadata ?? null,
    });

    const { severity } = calculateIntegrityDeduction(eventType, safeDuration);
    if (noticeMessage && this.options.onNotice) {
      this.options.onNotice({
        eventType,
        severity,
        message: noticeMessage,
        atMs: Date.now(),
      });
    }

    if (
      severity === "high" ||
      severity === "critical" ||
      HIGH_URGENCY_EVENTS.has(eventType)
    ) {
      this.scheduleHighSeverityFlush();
    }
  }

  private scheduleHighSeverityFlush(): void {
    if (this.flushTimer !== null) {
      clearTimeout(this.flushTimer);
    }
    const delayMs = this.options.highSeverityDebounceMs ?? 2000;
    this.flushTimer = setTimeout(() => {
      this.flushTimer = null;
      this.options.onHighSeverityFlush();
    }, delayMs);
  }

  private handleVisibilityChange = (): void => {
    const now = Date.now();
    if (document.visibilityState === "hidden") {
      if (this.hiddenSinceMs === null) {
        this.hiddenSinceMs = now;
      }
    } else if (this.hiddenSinceMs !== null) {
      const durationMs = Math.max(0, now - this.hiddenSinceMs);
      this.hiddenSinceMs = null;
      const notice = getAntiCheatNoticeMessage(
        "tab_switch",
        this.activeLocale(),
        durationMs / 1000
      );
      this.enqueue("tab_switch", durationMs, { visibility: "returned" }, notice);
    }
  };

  private handleWindowBlur = (): void => {
    // Avoid double-recording if document already became hidden in the same instant
    if (document.visibilityState === "hidden") return;
    if (this.blurredSinceMs === null) {
      this.blurredSinceMs = Date.now();
    }
  };

  private handleWindowFocus = (): void => {
    if (this.blurredSinceMs === null) return;
    const durationMs = Math.max(0, Date.now() - this.blurredSinceMs);
    this.blurredSinceMs = null;
    if (durationMs < 250) return;

    const notice = getAntiCheatNoticeMessage(
      "window_blur",
      this.activeLocale(),
      durationMs / 1000
    );
    this.enqueue("window_blur", durationMs, { source: "window_focus" }, notice);
  };

  private handleFullscreenChange = (): void => {
    const isFs = Boolean(document.fullscreenElement);
    this.options.onFullscreenStateChange?.(isFs);

    const now = Date.now();
    if (!isFs && this.wasFullscreen) {
      this.fullscreenExitedSinceMs = now;
      this.options.onNotice?.({
        eventType: "fullscreen_exit",
        severity: "low",
        message: getAntiCheatNoticeMessage("fullscreen_exit", this.activeLocale()),
        atMs: now,
      });
    } else if (isFs && this.fullscreenExitedSinceMs !== null) {
      const durationMs = Math.max(0, now - this.fullscreenExitedSinceMs);
      this.fullscreenExitedSinceMs = null;
      this.enqueue("fullscreen_exit", durationMs, { recovered: true });
    }
    this.wasFullscreen = isFs;
  };

  private handlePaste = (e: ClipboardEvent): void => {
    e.preventDefault();
    this.enqueue(
      "paste_attempt",
      0,
      { targetTag: (e.target as HTMLElement | null)?.tagName ?? "UNKNOWN" },
      getAntiCheatNoticeMessage("paste_attempt", this.activeLocale())
    );
  };

  private handleDragOver = (e: DragEvent): void => {
    e.preventDefault();
  };

  private handleDrop = (e: DragEvent): void => {
    e.preventDefault();
    this.enqueue(
      "drop_attempt",
      0,
      { targetTag: (e.target as HTMLElement | null)?.tagName ?? "UNKNOWN" },
      getAntiCheatNoticeMessage("drop_attempt", this.activeLocale())
    );
  };

  private handleCopy = (e: ClipboardEvent): void => {
    const selectionText = window.getSelection()?.toString() ?? "";
    const rawTarget = e.target as Node | null;
    const targetEl =
      rawTarget && "closest" in rawTarget
        ? (rawTarget as Element)
        : rawTarget?.parentElement ?? null;
    const isCanaryTarget =
      Boolean(targetEl?.closest?.('[data-canary-trap="true"]')) ||
      selectionText.includes("CANARY_TOKEN_TRAP_");

    if (isCanaryTarget) {
      e.preventDefault();
      e.stopPropagation();
      this.reportCanaryTriggered({ via: "copy_event", length: selectionText.length });
      return;
    }

    e.preventDefault();
    this.enqueue(
      "copy_attempt",
      0,
      { length: selectionText.length },
      getAntiCheatNoticeMessage("copy_attempt", this.activeLocale())
    );
  };

  private handleContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
    this.enqueue("context_menu", 0, {
      targetTag: (e.target as HTMLElement | null)?.tagName ?? "UNKNOWN",
    });
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (isDevtoolsOrForbiddenShortcut(e)) {
      e.preventDefault();
      e.stopPropagation();
      this.enqueue(
        "devtools_or_shortcut",
        0,
        { key: e.key, ctrl: e.ctrlKey, shift: e.shiftKey, meta: e.metaKey },
        getAntiCheatNoticeMessage("devtools_or_shortcut", this.activeLocale())
      );
    }
  };
}
