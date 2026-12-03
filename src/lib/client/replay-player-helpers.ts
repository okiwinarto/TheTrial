import {
  reconstructReplayTimeline,
  type ReplayDeltaEvent,
} from "@/lib/client/replay-recorder";

export interface ReplayChunkInput {
  seqIndex: number;
  eventsJson: readonly unknown[];
}

export interface ReplayStateSnapshot {
  code: string;
  appliedEventCount: number;
  totalEvents: number;
  durationMs: number;
}

function isReplayDeltaEvent(value: unknown): value is ReplayDeltaEvent {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.t === "number" &&
    Number.isFinite(candidate.t) &&
    typeof candidate.pos === "number" &&
    Number.isFinite(candidate.pos) &&
    typeof candidate.del === "number" &&
    Number.isFinite(candidate.del) &&
    typeof candidate.ins === "string"
  );
}

/**
 * Orders persisted replay chunks by `seqIndex` and extracts validated delta events.
 */
export function flattenReplayChunks(
  chunks: readonly ReplayChunkInput[]
): ReplayDeltaEvent[] {
  const orderedChunks = [...chunks].sort((a, b) => a.seqIndex - b.seqIndex);
  const events: ReplayDeltaEvent[] = [];

  for (const chunk of orderedChunks) {
    if (!Array.isArray(chunk.eventsJson)) continue;
    for (const item of chunk.eventsJson) {
      if (isReplayDeltaEvent(item)) {
        events.push(item);
      }
    }
  }

  return events.sort((a, b) => a.t - b.t);
}

/**
 * Returns total replay duration in milliseconds from an ordered event stream.
 */
export function getReplayDurationMs(events: readonly ReplayDeltaEvent[]): number {
  if (events.length === 0) return 0;
  let maxT = 0;
  for (const ev of events) {
    if (ev.t > maxT) maxT = ev.t;
  }
  return Math.max(0, maxT);
}

/**
 * Formats a millisecond offset into `MM:SS.d` for the Code Replay scrubber.
 */
export function formatReplayTimestamp(ms: number): string {
  const safeMs = Number.isFinite(ms) && ms > 0 ? ms : 0;
  const totalTenths = Math.round(safeMs / 100);
  const tenths = totalTenths % 10;
  const totalSeconds = Math.floor(totalTenths / 10);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}.${tenths}`;
}

/**
 * Reconstructs code text and event progress at `offsetMs` for Code Replay playback.
 */
export function computeReplayState(
  initialText: string,
  events: readonly ReplayDeltaEvent[],
  offsetMs: number
): ReplayStateSnapshot {
  const durationMs = getReplayDurationMs(events);
  const clampedOffset = Math.max(0, offsetMs);
  let appliedEventCount = 0;
  for (const ev of events) {
    if (ev.t <= clampedOffset) {
      appliedEventCount += 1;
    } else {
      break;
    }
  }

  return {
    code: reconstructReplayTimeline(initialText, events, clampedOffset),
    appliedEventCount,
    totalEvents: events.length,
    durationMs,
  };
}

/**
 * Precomputes validated replay event counts keyed by `questionId` so tab badges
 * do not re-flatten and re-sort chunks on every playback frame.
 */
export function buildReplayEventCountMap(
  replays: ReadonlyArray<{
    questionId: number;
    chunks: readonly ReplayChunkInput[];
  }>
): Record<number, number> {
  const counts: Record<number, number> = {};
  for (const stream of replays) {
    counts[stream.questionId] = flattenReplayChunks(stream.chunks).length;
  }
  return counts;
}
