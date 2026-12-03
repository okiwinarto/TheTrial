import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  buildReplayEventCountMap,
  computeReplayState,
  flattenReplayChunks,
  formatReplayTimestamp,
  getReplayDurationMs,
} from "@/lib/client/replay-player-helpers";
import {
  parseVariantParamDrafts,
  toVariantParamDrafts,
} from "@/components/admin/admin-utils";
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

  it("precomputes replay stream event counts keyed by questionId", () => {
    const counts = buildReplayEventCountMap([
      {
        questionId: 101,
        chunks: [
          {
            seqIndex: 0,
            eventsJson: [
              { t: 100, pos: 0, del: 0, ins: "a" },
              { invalid: true },
              { t: 200, pos: 1, del: 0, ins: "b" },
            ],
          },
        ],
      },
      {
        questionId: 102,
        chunks: [],
      },
    ]);

    expect(counts).toEqual({
      101: 2,
      102: 0,
    });
  });

  it("keeps variantParam drafts as strings during edits and validates numbers on save", () => {
    const originalPool = [
      { params: { threshold: 10, clinic: "Bandung" } },
      { params: { threshold: 25, clinic: "Jakarta" } },
    ];

    const drafts = toVariantParamDrafts(originalPool);
    expect(drafts).toEqual([
      { threshold: "10", clinic: "Bandung" },
      { threshold: "25", clinic: "Jakarta" },
    ]);

    // Clearing numeric field keeps "" in draft instead of snapping to 0
    drafts[0].threshold = "";
    expect(parseVariantParamDrafts(drafts, originalPool)).toEqual({
      ok: false,
      error: 'Variant V1 parameter "threshold" cannot be empty.',
    });

    drafts[0].threshold = "abc";
    expect(parseVariantParamDrafts(drafts, originalPool)).toEqual({
      ok: false,
      error: 'Variant V1 parameter "threshold" must be a valid finite number.',
    });

    drafts[0].threshold = " 42 ";
    drafts[1].threshold = "0";
    drafts[1].clinic = "   ";
    expect(parseVariantParamDrafts(drafts, originalPool)).toEqual({
      ok: false,
      error: 'Variant V2 parameter "clinic" cannot be empty.',
    });

    drafts[1].clinic = "Surabaya";
    expect(parseVariantParamDrafts(drafts, originalPool)).toEqual({
      ok: true,
      paramsList: [
        { threshold: 42, clinic: "Bandung" },
        { threshold: 0, clinic: "Surabaya" },
      ],
    });
  });
});
