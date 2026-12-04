"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import { useLocale } from "@/components/i18n/LocaleProvider";
import {
  buildReplayEventCountMap,
  computeReplayState,
  flattenReplayChunks,
  formatReplayTimestamp,
  getReplayDurationMs,
} from "@/lib/client/replay-player-helpers";

export interface ReplayQuestionStream {
  questionId: number;
  stage: number;
  orderIndex: number;
  type: string;
  title: string;
  codeTemplate: string;
  chunks: Array<{
    seqIndex: number;
    eventsJson: unknown[];
    createdAt?: string;
  }>;
}

export interface CodeReplayPlayerProps {
  replays: ReplayQuestionStream[];
}

const PLAYBACK_SPEEDS = [1, 4, 8] as const;
type PlaybackSpeed = (typeof PLAYBACK_SPEEDS)[number];

/**
 * Interactive Code Replay timeline player reconstructing Stage 2 SQL & Stage 3 JS
 * keystroke deltas at `1x`, `4x`, or `8x` speed with a scrubbable time slider.
 */
export function CodeReplayPlayer({ replays }: CodeReplayPlayerProps) {
  const { t } = useLocale();
  const [selectedQuestionId, setSelectedQuestionId] = useState<number>(
    replays[0]?.questionId ?? 0
  );
  const [offsetMs, setOffsetMs] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState<PlaybackSpeed>(4);
  const lastTickRef = useRef<number | null>(null);
  const offsetRef = useRef(0);

  function commitOffset(next: number) {
    offsetRef.current = next;
    setOffsetMs(next);
  }

  const eventCountsByQuestionId = useMemo(
    () => buildReplayEventCountMap(replays),
    [replays]
  );

  const activeReplay = useMemo(
    () =>
      replays.find((r) => r.questionId === selectedQuestionId) ??
      replays[0] ??
      null,
    [replays, selectedQuestionId]
  );

  const events = useMemo(
    () => (activeReplay ? flattenReplayChunks(activeReplay.chunks) : []),
    [activeReplay]
  );

  const durationMs = useMemo(() => getReplayDurationMs(events), [events]);

  const snapshot = useMemo(() => {
    if (!activeReplay) {
      return {
        code: "",
        appliedEventCount: 0,
        totalEvents: 0,
        durationMs: 0,
      };
    }
    return computeReplayState(activeReplay.codeTemplate, events, offsetMs);
  }, [activeReplay, events, offsetMs]);

  useEffect(() => {
    if (!isPlaying || durationMs <= 0) {
      lastTickRef.current = null;
      return;
    }

    lastTickRef.current = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      const prev = lastTickRef.current ?? now;
      lastTickRef.current = now;
      const deltaMs = Math.max(0, now - prev) * speed;

      const next = Math.min(durationMs, offsetRef.current + deltaMs);
      offsetRef.current = next;
      setOffsetMs(next);
      if (next >= durationMs) {
        setIsPlaying(false);
      }
    }, 50);

    return () => {
      window.clearInterval(timer);
      lastTickRef.current = null;
    };
  }, [isPlaying, speed, durationMs]);

  if (!activeReplay) {
    return (
      <div className="rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 text-sm text-[var(--text-secondary)]">
        {t(
          "Tidak ada soal Tahap 2 atau Tahap 3 yang tersedia untuk replay pada batch ini.",
          "No Stage 2 or Stage 3 questions available for replay in this batch."
        )}
      </div>
    );
  }

  const lines = snapshot.code.split("\n");

  function handleSelectQuestion(questionId: number) {
    setIsPlaying(false);
    commitOffset(0);
    setSelectedQuestionId(questionId);
  }

  function handleTogglePlay() {
    if (durationMs <= 0) return;
    if (isPlaying) {
      setIsPlaying(false);
      return;
    }
    if (offsetMs >= durationMs) {
      commitOffset(0);
    }
    setIsPlaying(true);
  }

  function handleReset() {
    setIsPlaying(false);
    commitOffset(0);
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {replays.map((stream) => {
          const active = stream.questionId === activeReplay.questionId;
          const eventCount = eventCountsByQuestionId[stream.questionId] ?? 0;
          return (
            <button
              key={stream.questionId}
              type="button"
              onClick={() => handleSelectQuestion(stream.questionId)}
              className={`inline-flex items-center gap-2 rounded border px-3 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? "border-[var(--accent-focus)]/60 bg-[var(--accent-focus)]/10 text-[var(--accent-focus)]"
                  : "border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <span className="font-mono text-[10px] uppercase">
                S{stream.stage}·Q{stream.orderIndex}
              </span>
              <span className="max-w-[200px] truncate">{stream.title}</span>
              <span className="rounded bg-[var(--bg-canvas)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-muted)]">
                {eventCount}
              </span>
            </button>
          );
        })}
      </div>

      <div className="rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleTogglePlay}
              disabled={durationMs <= 0}
              className="inline-flex items-center gap-1.5 rounded bg-[var(--accent-focus)] px-3 py-1.5 text-xs font-semibold text-[#06131A] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {isPlaying ? (
                <>
                  <Pause className="h-3.5 w-3.5" />
                  {t("Jeda", "Pause")}
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5" />
                  {t("Putar", "Play")}
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleReset}
              disabled={offsetMs === 0 && !isPlaying}
              aria-label={t("Reset replay ke awal", "Reset replay to start")}
              className="inline-flex items-center gap-1 rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </button>

            <div className="ml-1 flex items-center rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-0.5">
              {PLAYBACK_SPEEDS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSpeed(s)}
                  className={`rounded px-2 py-1 font-mono text-[11px] font-medium transition-colors ${
                    speed === s
                      ? "bg-[var(--bg-elevated)] text-[var(--accent-focus)]"
                      : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {s}x
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-3 font-mono text-xs text-[var(--text-secondary)]">
            <span>
              {formatReplayTimestamp(offsetMs)} /{" "}
              {formatReplayTimestamp(durationMs)}
            </span>
            <span className="text-[var(--text-muted)]">·</span>
            <span>
              {t("Event", "Events")} {snapshot.appliedEventCount}/{snapshot.totalEvents}
            </span>
          </div>
        </div>

        <div className="mt-3">
          <input
            type="range"
            aria-label={t("Penggeser lini masa replay", "Replay timeline scrubber")}
            min={0}
            max={Math.max(1, durationMs)}
            value={Math.min(offsetMs, Math.max(1, durationMs))}
            disabled={durationMs <= 0}
            onChange={(e) => {
              setIsPlaying(false);
              commitOffset(Number(e.target.value));
            }}
            className="h-1.5 w-full cursor-pointer accent-[var(--accent-focus)] disabled:cursor-not-allowed disabled:opacity-40"
          />
        </div>
      </div>

      {events.length === 0 && (
        <div className="rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs text-[var(--text-secondary)]">
          {t(
            "Belum ada delta Code Replay untuk soal ini — menampilkan template kode awal.",
            "No keystroke replay deltas recorded for this question yet — showing starter code template."
          )}
        </div>
      )}

      <div className="max-h-[360px] overflow-auto rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] font-mono text-xs leading-6">
        <table className="w-full border-collapse">
          <tbody>
            {lines.map((line, idx) => (
              <tr key={idx} className="hover:bg-[var(--bg-surface)]/60">
                <td className="w-11 select-none border-r border-[var(--border-hairline)] px-3 py-0 text-right text-[11px] text-[var(--text-muted)]">
                  {idx + 1}
                </td>
                <td className="whitespace-pre px-4 py-0 text-[var(--text-primary)]">
                  {line.length > 0 ? line : " "}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
