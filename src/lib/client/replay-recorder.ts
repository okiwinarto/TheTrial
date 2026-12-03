export interface ReplayDeltaEvent {
  t: number;
  pos: number;
  del: number;
  ins: string;
}

const DEFAULT_MAX_EVENTS_PER_CHUNK = 250;
const DEFAULT_MAX_CHUNK_BYTES = 24_000;

function computeTextDelta(
  prev: string,
  next: string
): { pos: number; del: number; ins: string } | null {
  if (prev === next) return null;

  let prefix = 0;
  const maxPrefix = Math.min(prev.length, next.length);
  while (prefix < maxPrefix && prev.charCodeAt(prefix) === next.charCodeAt(prefix)) {
    prefix++;
  }

  let suffix = 0;
  const maxSuffix = Math.min(prev.length - prefix, next.length - prefix);
  while (
    suffix < maxSuffix &&
    prev.charCodeAt(prev.length - 1 - suffix) ===
      next.charCodeAt(next.length - 1 - suffix)
  ) {
    suffix++;
  }

  return {
    pos: prefix,
    del: prev.length - prefix - suffix,
    ins: next.slice(prefix, next.length - suffix),
  };
}

/**
 * Records minimal positional text deltas relative to `startTimeMs` for compact
 * chunked synchronization during Stage 2 (SQL) and Stage 3 (JS Debugging).
 */
export class ReplayRecorder {
  private readonly startTimeMs: number;
  private currentText: string;
  private buffer: ReplayDeltaEvent[] = [];
  private lastOffsetMs = 0;

  constructor(startTimeMs = Date.now(), initialText = "") {
    this.startTimeMs = startTimeMs;
    this.currentText = initialText;
  }

  recordChange(nextText: string, nowMs = Date.now()): void {
    const delta = computeTextDelta(this.currentText, nextText);
    if (!delta) return;

    const rawOffset = Math.max(0, Math.round(nowMs - this.startTimeMs));
    const t = Math.max(this.lastOffsetMs, rawOffset);
    this.lastOffsetMs = t;
    this.currentText = nextText;
    this.buffer.push({
      t,
      pos: delta.pos,
      del: delta.del,
      ins: delta.ins,
    });
  }

  peekEvents(limit?: number): ReplayDeltaEvent[] {
    if (this.buffer.length === 0) return [];
    if (limit === undefined) {
      return this.buffer.slice();
    }
    const safeLimit = Math.max(0, Math.floor(limit));
    return this.buffer.slice(0, safeLimit);
  }

  acknowledgeEvents(count: number): void {
    const safeCount = Math.max(0, Math.min(this.buffer.length, Math.floor(count)));
    if (safeCount > 0) {
      this.buffer.splice(0, safeCount);
    }
  }

  flushEvents(): ReplayDeltaEvent[] {
    if (this.buffer.length === 0) return [];
    const flushed = this.buffer;
    this.buffer = [];
    return flushed;
  }

  getPendingCount(): number {
    return this.buffer.length;
  }

  getCurrentText(): string {
    return this.currentText;
  }

  getStartTimeMs(): number {
    return this.startTimeMs;
  }
}

/**
 * Reconstructs the exact code text at `targetOffsetMs` by applying all sequential
 * delta events whose `t <= targetOffsetMs`.
 */
export function reconstructReplayTimeline(
  initialText: string,
  events: readonly ReplayDeltaEvent[],
  targetOffsetMs: number
): string {
  let text = initialText;
  for (const ev of events) {
    if (ev.t > targetOffsetMs) {
      break;
    }
    const pos = Math.max(0, Math.min(text.length, ev.pos));
    const del = Math.max(0, Math.min(text.length - pos, ev.del));
    text = text.slice(0, pos) + ev.ins + text.slice(pos + del);
  }
  return text;
}

/**
 * Splits a list of delta events into size-bounded batches so every `/api/arena/sync`
 * request remains comfortably under the 64KB hard payload cap.
 */
export function splitReplayEventsIntoSafeChunks(
  events: readonly ReplayDeltaEvent[],
  options?: { maxEventsPerChunk?: number; maxChunkBytes?: number }
): ReplayDeltaEvent[][] {
  if (events.length === 0) return [];
  const maxEvents = Math.max(1, options?.maxEventsPerChunk ?? DEFAULT_MAX_EVENTS_PER_CHUNK);
  const maxBytes = Math.max(256, options?.maxChunkBytes ?? DEFAULT_MAX_CHUNK_BYTES);
  const encoder = new TextEncoder();

  const chunks: ReplayDeltaEvent[][] = [];
  let currentChunk: ReplayDeltaEvent[] = [];
  let currentBytes = 2; // "[]"

  for (const ev of events) {
    const evBytes = encoder.encode(JSON.stringify(ev)).length + 1;
    const exceedsCount = currentChunk.length >= maxEvents;
    const exceedsBytes = currentChunk.length > 0 && currentBytes + evBytes > maxBytes;

    if (exceedsCount || exceedsBytes) {
      chunks.push(currentChunk);
      currentChunk = [];
      currentBytes = 2;
    }

    currentChunk.push(ev);
    currentBytes += evBytes;
  }

  if (currentChunk.length > 0) {
    chunks.push(currentChunk);
  }

  return chunks;
}

export interface ReplayStreamInput {
  questionId: number;
  startSeqIndex: number;
  events: readonly ReplayDeltaEvent[];
}

export interface SafeReplayChunkPayload {
  questionId: number;
  seqIndex: number;
  events: ReplayDeltaEvent[];
}

export interface SafeSyncBatch<TDraft = unknown, TIntegrity = unknown> {
  drafts: TDraft[];
  replayChunks: SafeReplayChunkPayload[];
  integrityEvents: TIntegrity[];
}

const DEFAULT_MAX_SYNC_PAYLOAD_BYTES = 48_000;
const DEFAULT_MAX_DRAFTS_PER_REQUEST = 50;
const DEFAULT_MAX_REPLAY_CHUNKS_PER_REQUEST = 20;
const DEFAULT_MAX_INTEGRITY_PER_REQUEST = 50;

/**
 * Packs drafts, integrity events, and replay event streams into sequential
 * `/api/arena/sync` payloads that each respect schema caps and the 64KB byte ceiling.
 */
export function buildSafeSyncBatches<TDraft = unknown, TIntegrity = unknown>(params: {
  drafts: readonly TDraft[];
  integrityEvents: readonly TIntegrity[];
  replayStreams: readonly ReplayStreamInput[];
  maxPayloadBytes?: number;
  maxDraftsPerRequest?: number;
  maxReplayChunksPerRequest?: number;
  maxIntegrityPerRequest?: number;
  maxEventsPerChunk?: number;
  maxChunkBytes?: number;
}): SafeSyncBatch<TDraft, TIntegrity>[] {
  const maxBytes = Math.max(1024, params.maxPayloadBytes ?? DEFAULT_MAX_SYNC_PAYLOAD_BYTES);
  const maxDrafts = Math.max(1, params.maxDraftsPerRequest ?? DEFAULT_MAX_DRAFTS_PER_REQUEST);
  const maxChunks = Math.max(
    1,
    params.maxReplayChunksPerRequest ?? DEFAULT_MAX_REPLAY_CHUNKS_PER_REQUEST
  );
  const maxIntegrity = Math.max(
    1,
    params.maxIntegrityPerRequest ?? DEFAULT_MAX_INTEGRITY_PER_REQUEST
  );

  const allReplayChunks: SafeReplayChunkPayload[] = [];
  for (const stream of params.replayStreams) {
    if (stream.events.length === 0) continue;
    const safeChunks = splitReplayEventsIntoSafeChunks(stream.events, {
      maxEventsPerChunk: params.maxEventsPerChunk ?? DEFAULT_MAX_EVENTS_PER_CHUNK,
      maxChunkBytes: params.maxChunkBytes ?? DEFAULT_MAX_CHUNK_BYTES,
    });
    for (let i = 0; i < safeChunks.length; i++) {
      allReplayChunks.push({
        questionId: stream.questionId,
        seqIndex: stream.startSeqIndex + i,
        events: safeChunks[i]!,
      });
    }
  }

  const encoder = new TextEncoder();
  const batches: SafeSyncBatch<TDraft, TIntegrity>[] = [];
  let current: SafeSyncBatch<TDraft, TIntegrity> = {
    drafts: [],
    replayChunks: [],
    integrityEvents: [],
  };

  const hasItems = (b: SafeSyncBatch<TDraft, TIntegrity>) =>
    b.drafts.length > 0 || b.replayChunks.length > 0 || b.integrityEvents.length > 0;

  const fits = (b: SafeSyncBatch<TDraft, TIntegrity>) =>
    encoder.encode(JSON.stringify(b)).length <= maxBytes;

  const pushBatch = () => {
    if (hasItems(current)) {
      batches.push(current);
      current = { drafts: [], replayChunks: [], integrityEvents: [] };
    }
  };

  for (const draft of params.drafts) {
    const candidate: SafeSyncBatch<TDraft, TIntegrity> = {
      drafts: [...current.drafts, draft],
      replayChunks: current.replayChunks,
      integrityEvents: current.integrityEvents,
    };
    if (
      hasItems(current) &&
      (candidate.drafts.length > maxDrafts || !fits(candidate))
    ) {
      pushBatch();
    }
    current.drafts.push(draft);
  }

  for (const ev of params.integrityEvents) {
    const candidate: SafeSyncBatch<TDraft, TIntegrity> = {
      drafts: current.drafts,
      replayChunks: current.replayChunks,
      integrityEvents: [...current.integrityEvents, ev],
    };
    if (
      hasItems(current) &&
      (candidate.integrityEvents.length > maxIntegrity || !fits(candidate))
    ) {
      pushBatch();
    }
    current.integrityEvents.push(ev);
  }

  for (const chunk of allReplayChunks) {
    const candidate: SafeSyncBatch<TDraft, TIntegrity> = {
      drafts: current.drafts,
      replayChunks: [...current.replayChunks, chunk],
      integrityEvents: current.integrityEvents,
    };
    if (
      hasItems(current) &&
      (candidate.replayChunks.length > maxChunks || !fits(candidate))
    ) {
      pushBatch();
    }
    current.replayChunks.push(chunk);
  }

  pushBatch();
  return batches;
}
