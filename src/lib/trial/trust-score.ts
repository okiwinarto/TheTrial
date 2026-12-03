export type IntegrityEventType =
  | "window_blur"
  | "tab_switch"
  | "fullscreen_exit"
  | "paste_attempt"
  | "drop_attempt"
  | "copy_attempt"
  | "context_menu"
  | "devtools_or_shortcut"
  | "canary_triggered"
  | "burst_typing_anomaly";

export type IntegritySeverity = "low" | "medium" | "high" | "critical";
export type IntegrityTier = "Clean" | "Review" | "Flagged" | "Disqualified";

export interface IntegrityEventInput {
  eventType: IntegrityEventType;
  durationMs?: number;
}

/**
 * Calculates Zoom-safe integrity deduction and severity for a single proctoring event.
 * Brief focus losses (< 3s) receive minimal tolerance penalties for OS/Zoom notifications.
 */
export function calculateIntegrityDeduction(
  eventType: IntegrityEventType,
  durationMs = 0
): { deduction: number; severity: IntegritySeverity } {
  const safeDuration = Number.isFinite(durationMs) && durationMs > 0 ? durationMs : 0;

  switch (eventType) {
    case "window_blur":
    case "tab_switch":
      if (safeDuration < 3000) return { deduction: 2, severity: "low" };
      if (safeDuration <= 10000) return { deduction: 12, severity: "medium" };
      return { deduction: 25, severity: "high" };

    case "fullscreen_exit":
      if (safeDuration <= 5000) return { deduction: 5, severity: "low" };
      return { deduction: 15, severity: "medium" };

    case "paste_attempt":
    case "drop_attempt":
      return { deduction: 15, severity: "medium" };

    case "copy_attempt":
    case "context_menu":
      return { deduction: 5, severity: "low" };

    case "devtools_or_shortcut":
    case "burst_typing_anomaly":
      return { deduction: 20, severity: "high" };

    case "canary_triggered":
      return { deduction: 40, severity: "critical" };
  }
}

/**
 * Computes participant Integrity Trust Score (100 down to a floor of 0).
 */
export function computeTrustScore(events: readonly IntegrityEventInput[]): number {
  let score = 100;
  for (const event of events) {
    score -= calculateIntegrityDeduction(event.eventType, event.durationMs).deduction;
  }
  return Math.max(0, Math.min(100, score));
}

/**
 * Maps numeric Trust Score and manual freeze flag to the Proctor dashboard tier.
 */
export function getIntegrityTier(trustScore: number, isFrozen: boolean): IntegrityTier {
  if (isFrozen) return "Disqualified";
  if (trustScore >= 85) return "Clean";
  if (trustScore >= 60) return "Review";
  return "Flagged";
}

/**
 * Flags sudden large character insertions (> 60 chars in < 2s) immediately following > 15s idle,
 * indicative of off-screen transcription from another device.
 */
export function detectBurstTyping(
  charsAdded: number,
  elapsedMs: number,
  idleBeforeMs: number
): boolean {
  return (
    charsAdded > 60 &&
    elapsedMs >= 0 &&
    elapsedMs < 2000 &&
    idleBeforeMs > 15000
  );
}
