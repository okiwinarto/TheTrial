export const BRIEFING_VIDEO_ID = "dggvq98zu7Y";
export const BRIEFING_VIDEO_URL = `https://youtu.be/${BRIEFING_VIDEO_ID}`;
export const BRIEFING_EMBED_URL = `https://www.youtube.com/embed/${BRIEFING_VIDEO_ID}?rel=0`;
export const BRIEFING_STORAGE_KEY = `thetrial_briefing_completed_${BRIEFING_VIDEO_ID}`;

export const BRIEFING_MAX_PLAYBACK_RATE = 1.25;
export const BRIEFING_SEEK_TOLERANCE_SEC = 2.5;
export const BRIEFING_END_TOLERANCE_SEC = 3;

export interface SeekGuardResult {
  cheatedSeek: boolean;
  nextMaxWatchedSec: number;
  clampToSec: number;
}

/**
 * Evaluates playback position against the candidate's furthest genuinely watched timestamp.
 * Rewinding backward is always allowed; jumping ahead beyond `toleranceSec` clamps back.
 */
export function evaluateSeekGuard(
  currentTimeSec: number,
  maxWatchedSec: number,
  toleranceSec: number = BRIEFING_SEEK_TOLERANCE_SEC
): SeekGuardResult {
  const safeMax = Number.isFinite(maxWatchedSec) && maxWatchedSec >= 0 ? maxWatchedSec : 0;
  if (!Number.isFinite(currentTimeSec) || currentTimeSec < 0) {
    return {
      cheatedSeek: false,
      nextMaxWatchedSec: safeMax,
      clampToSec: safeMax,
    };
  }

  if (currentTimeSec > safeMax + toleranceSec) {
    return {
      cheatedSeek: true,
      nextMaxWatchedSec: safeMax,
      clampToSec: safeMax,
    };
  }

  return {
    cheatedSeek: false,
    nextMaxWatchedSec: Math.max(safeMax, currentTimeSec),
    clampToSec: currentTimeSec,
  };
}

/**
 * Permits normal 1x playback (plus mild <= 1.25x speed) while blocking fast-forward skips.
 */
export function isPlaybackRateAllowed(rate: number): boolean {
  return (
    Number.isFinite(rate) &&
    rate > 0 &&
    rate <= BRIEFING_MAX_PLAYBACK_RATE
  );
}

/**
 * Verifies that YouTube reported ENDED (`0`) AND the candidate genuinely reached
 * the end of the briefing video without bypassing the middle.
 */
export function isBriefingFinished(
  playerState: number,
  maxWatchedSec: number,
  durationSec: number
): boolean {
  if (playerState !== 0) return false;
  if (!Number.isFinite(durationSec) || durationSec <= 0) return false;
  if (!Number.isFinite(maxWatchedSec) || maxWatchedSec < 0) return false;
  return maxWatchedSec >= Math.max(0, durationSec - BRIEFING_END_TOLERANCE_SEC);
}

/**
 * Computes bounded `0..100` integer progress percentage for the briefing progress bar.
 */
export function computeBriefingProgressPercent(
  maxWatchedSec: number,
  durationSec: number
): number {
  if (!Number.isFinite(durationSec) || durationSec <= 0) return 0;
  if (!Number.isFinite(maxWatchedSec) || maxWatchedSec <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((maxWatchedSec / durationSec) * 100)));
}

export function formatVideoClock(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) {
    return "00:00";
  }
  const rounded = Math.floor(totalSeconds);
  const mins = Math.floor(rounded / 60);
  const secs = rounded % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function readBriefingCompleted(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(BRIEFING_STORAGE_KEY) === "completed";
  } catch {
    return false;
  }
}

export function markBriefingCompleted(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(BRIEFING_STORAGE_KEY, "completed");
  } catch {
    // Ignore storage quota or private browsing restrictions
  }
}
