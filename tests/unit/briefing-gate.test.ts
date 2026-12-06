import { describe, it, expect } from "vitest";
import {
  BRIEFING_END_TOLERANCE_SEC,
  BRIEFING_MAX_PLAYBACK_RATE,
  BRIEFING_SEEK_TOLERANCE_SEC,
  BRIEFING_STORAGE_KEY,
  BRIEFING_VIDEO_ID,
  BRIEFING_VIDEO_URL,
  computeBriefingProgressPercent,
  evaluateSeekGuard,
  formatVideoClock,
  isBriefingFinished,
  isPlaybackRateAllowed,
} from "@/lib/briefing";

describe("mandatory YouTube briefing gate helpers", () => {
  it("targets the configured YouTube briefing video and storage key", () => {
    expect(BRIEFING_VIDEO_ID).toBe("dggvq98zu7Y");
    expect(BRIEFING_VIDEO_URL).toBe("https://youtu.be/dggvq98zu7Y");
    expect(BRIEFING_STORAGE_KEY).toBe("thetrial_briefing_completed_dggvq98zu7Y");
    expect(BRIEFING_MAX_PLAYBACK_RATE).toBe(1.25);
    expect(BRIEFING_SEEK_TOLERANCE_SEC).toBe(2.5);
    expect(BRIEFING_END_TOLERANCE_SEC).toBe(3);
  });

  it("permits sequential playback and rewinding while clamping forward skips", () => {
    // Sequential forward playback advances maxWatchedSec
    expect(evaluateSeekGuard(10, 8)).toEqual({
      cheatedSeek: false,
      nextMaxWatchedSec: 10,
      clampToSec: 10,
    });

    // Rewinding backward is permitted without shrinking maxWatchedSec
    expect(evaluateSeekGuard(4, 30)).toEqual({
      cheatedSeek: false,
      nextMaxWatchedSec: 30,
      clampToSec: 4,
    });

    // Jumping past maxWatched + 2.5s triggers anti-skip clamp
    expect(evaluateSeekGuard(60, 20)).toEqual({
      cheatedSeek: true,
      nextMaxWatchedSec: 20,
      clampToSec: 20,
    });

    // Defensive handling for negative/NaN values
    expect(evaluateSeekGuard(Number.NaN, 15)).toEqual({
      cheatedSeek: false,
      nextMaxWatchedSec: 15,
      clampToSec: 15,
    });
  });

  it("caps playback rate above 1.25x", () => {
    expect(isPlaybackRateAllowed(1)).toBe(true);
    expect(isPlaybackRateAllowed(1.25)).toBe(true);
    expect(isPlaybackRateAllowed(1.5)).toBe(false);
    expect(isPlaybackRateAllowed(2)).toBe(false);
    expect(isPlaybackRateAllowed(0)).toBe(false);
    expect(isPlaybackRateAllowed(-1)).toBe(false);
  });

  it("requires ENDED (0) plus full sequential watch duration before unlocking token entry", () => {
    expect(isBriefingFinished(1, 180, 180)).toBe(false); // Still playing
    expect(isBriefingFinished(2, 180, 180)).toBe(false); // Paused
    expect(isBriefingFinished(0, 120, 180)).toBe(false); // Skipped middle / premature ENDED
    expect(isBriefingFinished(0, 177, 180)).toBe(true); // Genuine completion within 3s tail tolerance
    expect(isBriefingFinished(0, 180, 180)).toBe(true);
    expect(isBriefingFinished(0, 10, 0)).toBe(false);
  });

  it("formats clock and bounds watch progress between 0 and 100", () => {
    expect(computeBriefingProgressPercent(0, 180)).toBe(0);
    expect(computeBriefingProgressPercent(90, 180)).toBe(50);
    expect(computeBriefingProgressPercent(220, 180)).toBe(100);
    expect(computeBriefingProgressPercent(50, 0)).toBe(0);
    expect(formatVideoClock(0)).toBe("00:00");
    expect(formatVideoClock(125)).toBe("02:05");
  });
});
