import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  computeReplayState,
  flattenReplayChunks,
  formatReplayTimestamp,
  getReplayDurationMs,
} from "@/lib/client/replay-player-helpers";
import { ReplayRecorder } from "@/lib/client/replay-recorder";

describe("Admin UI routes and replay player", () => {
  it("exposes all 6 required Proctor/Admin routes and shared admin components", () => {
    const requiredFiles = [
      "src/components/admin/AdminNav.tsx",
      "src/components/admin/CodeReplayPlayer.tsx",
      "src/app/admin/login/page.tsx",
      "src/app/admin/page.tsx",
      "src/app/admin/batches/[id]/participants/page.tsx",
      "src/app/admin/batches/[id]/questions/page.tsx",
      "src/app/admin/batches/[id]/live/page.tsx",
      "src/app/admin/batches/[id]/results/page.tsx",
    ];

    for (const relPath of requiredFiles) {
      expect(fs.existsSync(path.resolve(process.cwd(), relPath))).toBe(true);
    }
  });

  it("flattens replay chunks in seqIndex order and reconstructs code at any scrubbed offset", () => {
    const initial = "SELECT * FROM visits;";
    const recorder = new ReplayRecorder(1000, initial);
    recorder.recordChange("SELECT id, mrn FROM visits;", 1900);
    const chunk0Events = recorder.flushEvents();
    recorder.recordChange("SELECT id, mrn FROM patients;", 3400);
    recorder.recordChange(
      "SELECT id, mrn FROM patients WHERE city = 'Bandung';",
      5100
    );
    const chunk1Events = recorder.flushEvents();

    const chunks = [
      { seqIndex: 1, eventsJson: chunk1Events },
      { seqIndex: 0, eventsJson: chunk0Events },
    ];

    const events = flattenReplayChunks(chunks);
    expect(events).toHaveLength(3);
    expect(getReplayDurationMs(events)).toBe(4100);

    expect(computeReplayState(initial, events, 0)).toEqual({
      code: "SELECT * FROM visits;",
      appliedEventCount: 0,
      totalEvents: 3,
      durationMs: 4100,
    });

    expect(computeReplayState(initial, events, 1000).code).toBe(
      "SELECT id, mrn FROM visits;"
    );
    expect(computeReplayState(initial, events, 2500).code).toBe(
      "SELECT id, mrn FROM patients;"
    );
    expect(computeReplayState(initial, events, 4100)).toEqual({
      code: "SELECT id, mrn FROM patients WHERE city = 'Bandung';",
      appliedEventCount: 3,
      totalEvents: 3,
      durationMs: 4100,
    });
  });

  it("handles empty chunks and formats replay timestamps cleanly", () => {
    const events = flattenReplayChunks([]);
    expect(events).toEqual([]);
    expect(getReplayDurationMs(events)).toBe(0);
    expect(computeReplayState("function fix() {}", events, 500)).toEqual({
      code: "function fix() {}",
      appliedEventCount: 0,
      totalEvents: 0,
      durationMs: 0,
    });

    expect(formatReplayTimestamp(0)).toBe("00:00.0");
    expect(formatReplayTimestamp(4150)).toBe("00:04.2");
    expect(formatReplayTimestamp(75_300)).toBe("01:15.3");
  });
});
