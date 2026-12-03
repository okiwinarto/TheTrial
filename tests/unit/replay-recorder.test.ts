import { describe, it, expect } from "vitest";
import {
  ReplayRecorder,
  buildSafeSyncBatches,
  reconstructReplayTimeline,
  splitReplayEventsIntoSafeChunks,
} from "@/lib/client/replay-recorder";

describe("Code Replay delta recorder", () => {
  it("records compact edit events and reconstructs exact code at any timestamp", () => {
    const rec = new ReplayRecorder(1000, "function f() {}");
    rec.recordChange("function f(a) {}", 1500);
    rec.recordChange("function f(a) { return a; }", 2200);
    const events = rec.flushEvents();
    expect(events).toHaveLength(2);
    expect(reconstructReplayTimeline("function f() {}", events, 600)).toBe(
      "function f(a) {}"
    );
    expect(reconstructReplayTimeline("function f() {}", events, 2000)).toBe(
      "function f(a) { return a; }"
    );
  });

  it("ignores identical text edits and clears buffer on flushEvents", () => {
    const rec = new ReplayRecorder(5000, "SELECT 1;");
    rec.recordChange("SELECT 1;", 5200);
    expect(rec.flushEvents()).toEqual([]);

    rec.recordChange("SELECT 1, 2;", 5600);
    const firstBatch = rec.flushEvents();
    expect(firstBatch).toHaveLength(1);
    expect(rec.flushEvents()).toEqual([]);

    rec.recordChange("SELECT 1, 2 FROM patients;", 6400);
    const secondBatch = rec.flushEvents();
    expect(secondBatch).toHaveLength(1);

    const combined = [...firstBatch, ...secondBatch];
    expect(reconstructReplayTimeline("SELECT 1;", combined, 0)).toBe(
      "SELECT 1;"
    );
    expect(reconstructReplayTimeline("SELECT 1;", combined, 700)).toBe(
      "SELECT 1, 2;"
    );
    expect(reconstructReplayTimeline("SELECT 1;", combined, 1500)).toBe(
      "SELECT 1, 2 FROM patients;"
    );
  });

  it("handles deletions, middle replacements, and empty string transitions", () => {
    const initial = "const total = a + b + c;";
    const rec = new ReplayRecorder(100, initial);
    rec.recordChange("const total = a + c;", 300);
    rec.recordChange("const sum = a + c;", 600);
    rec.recordChange("", 900);
    rec.recordChange("return 0;", 1200);

    const events = rec.flushEvents();
    expect(events).toHaveLength(4);
    expect(reconstructReplayTimeline(initial, events, 200)).toBe(
      "const total = a + c;"
    );
    expect(reconstructReplayTimeline(initial, events, 500)).toBe(
      "const sum = a + c;"
    );
    expect(reconstructReplayTimeline(initial, events, 800)).toBe("");
    expect(reconstructReplayTimeline(initial, events, 1100)).toBe(
      "return 0;"
    );
  });

  it("splits oversized event arrays into chunks respecting event count and byte limits", () => {
    const events = Array.from({ length: 12 }, (_, idx) => ({
      t: idx * 100,
      pos: 0,
      del: 0,
      ins: "x".repeat(400),
    }));

    const chunks = splitReplayEventsIntoSafeChunks(events, {
      maxEventsPerChunk: 5,
      maxChunkBytes: 1500,
    });

    expect(chunks.length).toBeGreaterThan(2);
    expect(chunks.flat()).toEqual(events);
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(5);
      expect(new TextEncoder().encode(JSON.stringify(chunk)).length).toBeLessThanOrEqual(
        1500
      );
    }
  });

  it("supports non-destructive peekEvents and acknowledgeEvents across failed and concurrent syncs", () => {
    const rec = new ReplayRecorder(1000, "SELECT 1");
    rec.recordChange("SELECT 1,", 1100);
    rec.recordChange("SELECT 1, 2", 1200);

    // Peek does not drop events if sync fails
    const firstPeek = rec.peekEvents();
    expect(firstPeek).toHaveLength(2);
    expect(rec.getPendingCount()).toBe(2);

    // Simulate candidate typing while a sync is in flight
    rec.recordChange("SELECT 1, 2 FROM visits", 1400);
    expect(rec.getPendingCount()).toBe(3);

    // Only the 2 events confirmed by the server are acknowledged
    rec.acknowledgeEvents(firstPeek.length);
    expect(rec.getPendingCount()).toBe(1);

    const remaining = rec.peekEvents();
    expect(remaining).toHaveLength(1);
    expect(
      reconstructReplayTimeline("SELECT 1", [...firstPeek, ...remaining], 1000)
    ).toBe("SELECT 1, 2 FROM visits");
  });

  it("batches oversized replay chunks and integrity events under 64KB and schema caps", () => {
    const bigEvents = Array.from({ length: 620 }, (_, idx) => ({
      t: idx * 20,
      pos: 0,
      del: 0,
      ins: "a".repeat(90),
    }));
    const manyIntegrity = Array.from({ length: 115 }, (_, idx) => ({
      eventType: "copy_attempt" as const,
      durationMs: 0,
      metadata: { idx },
    }));

    const batches = buildSafeSyncBatches({
      drafts: [{ questionId: 10, answerPayload: { sql: "SELECT * FROM visits;" } }],
      integrityEvents: manyIntegrity,
      replayStreams: [{ questionId: 10, startSeqIndex: 4, events: bigEvents }],
    });

    expect(batches.length).toBeGreaterThan(2);

    const encoder = new TextEncoder();
    const collectedReplayEvents: unknown[] = [];
    const seenSeqs: number[] = [];
    let collectedIntegrityCount = 0;

    for (const batch of batches) {
      expect(batch.drafts.length).toBeLessThanOrEqual(50);
      expect(batch.integrityEvents.length).toBeLessThanOrEqual(50);
      expect(batch.replayChunks.length).toBeLessThanOrEqual(20);
      expect(encoder.encode(JSON.stringify(batch)).length).toBeLessThanOrEqual(
        65_536
      );

      for (const chunk of batch.replayChunks) {
        expect(chunk.events.length).toBeLessThanOrEqual(500);
        seenSeqs.push(chunk.seqIndex);
        collectedReplayEvents.push(...chunk.events);
      }
      collectedIntegrityCount += batch.integrityEvents.length;
    }

    expect(collectedIntegrityCount).toBe(115);
    expect(collectedReplayEvents).toEqual(bigEvents);
    expect(seenSeqs).toEqual(seenSeqs.map((_, i) => 4 + i));
  });
});
