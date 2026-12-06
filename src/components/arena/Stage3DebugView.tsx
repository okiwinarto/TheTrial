"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Lock,
  Play,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import { useLocale } from "@/components/i18n/LocaleProvider";
import type { ChoiceId } from "@/lib/seed/default-questions";
import type { ClientStage3QuestionPayload } from "@/lib/trial/variants";

const WORKER_TIMEOUT_MS = 1500;
const DEFENSE_DURATION_SEC = 45;

export interface SampleTestRunItem {
  label: string;
  passed: boolean;
  actual: unknown;
  expected: unknown;
  error?: string;
}

export interface SampleWorkerRunResult {
  timedOut: boolean;
  passedTests: number;
  totalTests: number;
  results: SampleTestRunItem[];
  error?: string;
}

export interface Stage3DebugViewProps {
  questions: ClientStage3QuestionPayload[];
  codeByQuestion: Record<number, string>;
  codeLockedByQuestion: Record<number, boolean>;
  defenseByQuestion: Record<number, ChoiceId | undefined>;
  defenseLockedByQuestion: Record<number, boolean>;
  onChangeCode: (
    questionId: number,
    prevCode: string,
    nextCode: string,
    options?: { isReset?: boolean }
  ) => void;
  onLockCode: (questionId: number) => Promise<void>;
  onSelectDefense: (questionId: number, choice: ChoiceId) => void;
  onCompleteDefense: (questionId: number) => Promise<void>;
  onSubmitExam: () => Promise<void>;
  isSubmitting: boolean;
  displayStageNumber?: number;
}

function formatJsonPreview(value: unknown): string {
  if (value === undefined) return "undefined";
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

export function Stage3DebugView({
  questions,
  codeByQuestion,
  codeLockedByQuestion,
  defenseByQuestion,
  defenseLockedByQuestion,
  onChangeCode,
  displayStageNumber = 3,
  onLockCode,
  onSelectDefense,
  onCompleteDefense,
  onSubmitExam,
  isSubmitting,
}: Stage3DebugViewProps) {
  const { t } = useLocale();
  const [activeIndex, setActiveIndex] = useState(0);
  const [running, setRunning] = useState(false);
  const [runResults, setRunResults] = useState<
    Record<number, SampleWorkerRunResult | undefined>
  >({});
  const [defenseModalQuestionId, setDefenseModalQuestionId] = useState<
    number | null
  >(null);
  const [defenseSecondsLeft, setDefenseSecondsLeft] = useState(
    DEFENSE_DURATION_SEC
  );
  const [lockingQuestionId, setLockingQuestionId] = useState<number | null>(null);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const activeWorkerRef = useRef<Worker | null>(null);
  const activeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const defenseExpiresAtMsRef = useRef<number | null>(null);
  const onCompleteDefenseRef = useRef(onCompleteDefense);

  useEffect(() => {
    onCompleteDefenseRef.current = onCompleteDefense;
  }, [onCompleteDefense]);

  const safeIndex = Math.min(activeIndex, Math.max(0, questions.length - 1));
  const question = questions[safeIndex];

  useEffect(() => {
    return () => {
      if (activeTimerRef.current) clearTimeout(activeTimerRef.current);
      if (activeWorkerRef.current) activeWorkerRef.current.terminate();
    };
  }, []);

  // 45-second countdown for Rapid Code Defense modal (timestamp-based, pure state updates)
  useEffect(() => {
    if (defenseModalQuestionId === null) {
      defenseExpiresAtMsRef.current = null;
      return;
    }

    const qid = defenseModalQuestionId;
    if (defenseExpiresAtMsRef.current === null) {
      defenseExpiresAtMsRef.current = Date.now() + DEFENSE_DURATION_SEC * 1000;
    }

    let cancelled = false;
    const tick = () => {
      if (cancelled || defenseExpiresAtMsRef.current === null) return;
      const remaining = Math.max(
        0,
        Math.ceil((defenseExpiresAtMsRef.current - Date.now()) / 1000)
      );
      setDefenseSecondsLeft(remaining);
      if (remaining === 0) {
        cancelled = true;
        clearInterval(interval);
        defenseExpiresAtMsRef.current = null;
        setDefenseModalQuestionId(null);
        void onCompleteDefenseRef.current(qid);
      }
    };

    const interval = setInterval(tick, 250);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [defenseModalQuestionId]);

  if (!question) {
    return (
      <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 text-sm text-[var(--text-secondary)]">
        {t(
          "Belum ada soal aktif yang dikonfigurasi untuk Tahap 3.",
          "No active questions configured for Stage 3."
        )}
      </div>
    );
  }

  const currentCode = codeByQuestion[question.id] ?? question.code ?? "";
  const isCodeLocked = Boolean(codeLockedByQuestion[question.id]);
  const isDefenseLocked = Boolean(defenseLockedByQuestion[question.id]);
  const currentRun = runResults[question.id];

  const handleRunSampleTests = () => {
    if (running) return;
    if (activeTimerRef.current) clearTimeout(activeTimerRef.current);
    if (activeWorkerRef.current) {
      activeWorkerRef.current.terminate();
      activeWorkerRef.current = null;
    }

    setRunning(true);
    const jobId = Date.now();
    const worker = new Worker("/workers/debug-runner.js");
    activeWorkerRef.current = worker;

    const cleanupWorker = () => {
      if (activeTimerRef.current) {
        clearTimeout(activeTimerRef.current);
        activeTimerRef.current = null;
      }
      worker.terminate();
      if (activeWorkerRef.current === worker) {
        activeWorkerRef.current = null;
      }
      setRunning(false);
    };

    activeTimerRef.current = setTimeout(() => {
      cleanupWorker();
      setRunResults((prev) => ({
        ...prev,
        [question.id]: {
          timedOut: true,
          passedTests: 0,
          totalTests: question.sampleTests.length,
          results: [],
          error: t(
            `Eksekusi dihentikan setelah timeout ${WORKER_TIMEOUT_MS}ms (periksa potensi infinite loop).`,
            `Execution terminated after ${WORKER_TIMEOUT_MS}ms timeout (check for infinite loops).`
          ),
        },
      }));
    }, WORKER_TIMEOUT_MS);

    worker.onmessage = (event) => {
      const data = event.data as SampleWorkerRunResult & { jobId?: number };
      if (!data || data.jobId !== jobId) return;
      cleanupWorker();
      setRunResults((prev) => ({
        ...prev,
        [question.id]: {
          timedOut: Boolean(data.timedOut),
          passedTests: data.passedTests ?? 0,
          totalTests: data.totalTests ?? question.sampleTests.length,
          results: Array.isArray(data.results) ? data.results : [],
          error: data.error,
        },
      }));
    };

    worker.onerror = (err) => {
      cleanupWorker();
      setRunResults((prev) => ({
        ...prev,
        [question.id]: {
          timedOut: false,
          passedTests: 0,
          totalTests: question.sampleTests.length,
          results: [],
          error: err.message || t("Kesalahan runtime Worker", "Worker runtime error"),
        },
      }));
    };

    worker.postMessage({
      jobId,
      candidateCode: currentCode,
      entryFunctionName: question.entryFunctionName,
      tests: question.sampleTests,
      timeoutMs: WORKER_TIMEOUT_MS,
    });
  };

  const handleEditorKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (isCodeLocked) return;
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      handleRunSampleTests();
      return;
    }
    if (e.key === "Tab") {
      e.preventDefault();
      const target = e.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const next = `${currentCode.slice(0, start)}  ${currentCode.slice(end)}`;
      onChangeCode(question.id, currentCode, next);
      requestAnimationFrame(() => {
        target.selectionStart = target.selectionEnd = start + 2;
      });
    }
  };

  const handleTriggerDefense = async () => {
    if (lockingQuestionId !== null || isSubmitting) return;
    const qid = question.id;
    setLockingQuestionId(qid);
    try {
      await onLockCode(qid);
      if (!isDefenseLocked) {
        defenseExpiresAtMsRef.current = Date.now() + DEFENSE_DURATION_SEC * 1000;
        setDefenseSecondsLeft(DEFENSE_DURATION_SEC);
        setDefenseModalQuestionId(qid);
      }
    } finally {
      setLockingQuestionId((prev) => (prev === qid ? null : prev));
    }
  };

  const defenseModalQuestion =
    defenseModalQuestionId !== null
      ? questions.find((q) => q.id === defenseModalQuestionId) ?? null
      : null;

  return (
    <div className="space-y-4">
      {/* Task tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          {questions.map((q, idx) => {
            const isCurrent = idx === safeIndex;
            const locked = Boolean(codeLockedByQuestion[q.id]);
            const defended = Boolean(defenseByQuestion[q.id]);
            return (
              <button
                key={q.id}
                type="button"
                onClick={() => setActiveIndex(idx)}
                className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1 font-mono text-xs transition-colors ${
                  isCurrent
                    ? "border-[var(--accent-focus)] bg-[var(--accent-focus)]/15 text-[var(--text-primary)]"
                    : locked && defended
                      ? "border-[var(--status-clean)]/40 bg-[var(--status-clean)]/10 text-[var(--status-clean)]"
                      : "border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                <span>Debug {idx + 1}</span>
                {locked && <Lock className="h-3 w-3" />}
              </button>
            );
          })}
        </div>

        <div className="font-mono text-xs text-[var(--text-secondary)]">
          {t(
            `Web Worker Terisolasi · Timeout ${WORKER_TIMEOUT_MS}ms · +45 dtk Defense`,
            `Isolated Web Worker · ${WORKER_TIMEOUT_MS}ms Timeout · +45s Defense`
          )}
        </div>
      </div>

      {/* Main split workspace */}
      <div className="grid gap-4 lg:grid-cols-12">
        {/* Left: Task prompt & sample test results */}
        <div className="lg:col-span-5 space-y-4">
          <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="font-mono text-xs text-[var(--status-warn)]">
                  {t(
                    `${displayStageNumber === 4 ? "BABAK 04" : "TAHAP 03"} · TUGAS ${safeIndex + 1} DARI ${questions.length}`,
                    `STAGE 0${displayStageNumber} · TASK ${safeIndex + 1} OF ${questions.length}`
                  )}
                </div>
                <h2 className="mt-1 text-lg font-semibold text-[var(--text-primary)]">
                  {question.title}
                </h2>
              </div>
              <span className="rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 py-1 font-mono text-xs text-[var(--text-secondary)]">
                {question.debuggingPoints}+{question.defensePoints} {t("poin", "pts")}
              </span>
            </div>

            <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
              {question.prompt}
            </p>

            <div className="rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 space-y-1 text-xs">
              <div className="font-mono uppercase tracking-wider text-[var(--text-muted)]">
                {t("Fungsi Utama (Entry Function)", "Entry Function")}
              </div>
              <div className="font-mono text-[var(--accent-focus)]">
                {question.entryFunctionName}(...)
              </div>
              <p className="text-[11px] text-[var(--text-muted)] pt-1">
                {t(
                  `Kirim & kunci perbaikan kode Anda untuk membuka Rapid Code Defense khusus teks selama 45 detik (${question.defensePoints} poin).`,
                  `Submit & lock your code fix to unlock the 45-second text-only Rapid Code Defense (${question.defensePoints} pts).`
                )}
              </p>
            </div>
          </div>

          {/* Sample test runner results */}
          <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
            <div className="flex items-center justify-between border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-4 py-2 font-mono text-xs text-[var(--text-secondary)]">
              <span>{t("Contoh Kasus Uji", "Sample Test Cases")}</span>
              {currentRun && (
                <span
                  className={
                    currentRun.timedOut
                      ? "text-[var(--status-danger)]"
                      : currentRun.passedTests === currentRun.totalTests
                        ? "text-[var(--status-clean)]"
                        : "text-[var(--status-warn)]"
                  }
                >
                  {currentRun.passedTests}/{currentRun.totalTests} {t("lulus", "passed")}
                </span>
              )}
            </div>

            <div className="p-4 space-y-2.5">
              {currentRun?.error && (
                <div className="rounded border border-[var(--status-danger)]/40 bg-[var(--status-danger)]/10 p-3 font-mono text-xs text-[var(--status-danger)]">
                  {currentRun.error}
                </div>
              )}

              {question.sampleTests.map((tc, idx) => {
                const resItem = currentRun?.results[idx];
                return (
                  <div
                    key={idx}
                    className="rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 space-y-1.5 font-mono text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--text-primary)]">
                        {tc.label}
                      </span>
                      {resItem ? (
                        resItem.passed ? (
                          <span className="inline-flex items-center gap-1 text-[var(--status-clean)]">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            {t("LULUS", "PASS")}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[var(--status-danger)]">
                            <XCircle className="h-3.5 w-3.5" />
                            {t("GAGAL", "FAIL")}
                          </span>
                        )
                      ) : (
                        <span className="text-[var(--text-muted)]">
                          {t("BELUM DIUJI", "NOT RUN")}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      args: {formatJsonPreview(tc.args)}
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      expected: {formatJsonPreview(tc.expected)}
                    </div>
                    {resItem && !resItem.passed && (
                      <div className="text-[11px] text-[var(--status-danger)]">
                        {resItem.error
                          ? `error: ${resItem.error}`
                          : `actual: ${formatJsonPreview(resItem.actual)}`}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right: Code Editor + Lock/Defense + Final Submit */}
        <div className="lg:col-span-7 space-y-4">
          <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-4 py-2.5">
              <div className="flex items-center gap-2 font-mono text-xs text-[var(--text-secondary)]">
                <span>
                  {t(
                    "SANDBOX LOGIKA MURNI JAVASCRIPT",
                    "JAVASCRIPT PURE LOGIC SANDBOX"
                  )}
                </span>
                {isCodeLocked && (
                  <span className="inline-flex items-center gap-1 rounded border border-[var(--status-warn)]/40 bg-[var(--status-warn)]/10 px-2 py-0.5 text-[11px] text-[var(--status-warn)]">
                    <Lock className="h-3 w-3" />
                    {t("KODE TERKUNCI", "CODE LOCKED")}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                {!isCodeLocked && (
                  <button
                    type="button"
                    onClick={() =>
                      onChangeCode(question.id, currentCode, question.code ?? "", {
                        isReset: true,
                      })
                    }
                    className="rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1 font-mono text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    {t("Reset Kode Buggy", "Reset Buggy Code")}
                  </button>
                )}
                <button
                  type="button"
                  disabled={running}
                  onClick={handleRunSampleTests}
                  className="inline-flex items-center gap-1.5 rounded bg-[var(--accent-focus)] px-3 py-1 font-mono text-xs font-semibold text-[#061118] transition-opacity hover:opacity-90 disabled:opacity-50"
                >
                  <Play className="h-3 w-3" />
                  <span>
                    {running
                      ? t("Menjalankan Worker...", "Running Worker...")
                      : t(
                          "Jalankan Uji Contoh (Ctrl+Enter)",
                          "Run Sample Tests (Ctrl+Enter)"
                        )}
                  </span>
                </button>
              </div>
            </div>

            <textarea
              value={currentCode}
              readOnly={isCodeLocked}
              onChange={(e) => {
                if (!isCodeLocked) {
                  onChangeCode(question.id, currentCode, e.target.value);
                }
              }}
              onKeyDown={handleEditorKeyDown}
              spellCheck={false}
              autoCapitalize="off"
              autoComplete="off"
              rows={15}
              className={`w-full resize-y bg-[#090B0E] p-4 font-mono text-sm leading-relaxed focus:outline-none ${
                isCodeLocked
                  ? "text-[var(--text-secondary)] opacity-85 cursor-not-allowed"
                  : "text-[var(--text-primary)]"
              }`}
            />
          </div>

          {/* Task Defense Status Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-3">
            <div className="text-xs text-[var(--text-secondary)]">
              {isDefenseLocked ? (
                <span className="inline-flex items-center gap-1.5 font-mono text-[var(--status-clean)]">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {t("Defense tersimpan: Opsi", "Defense recorded: Option")}{" "}
                  {defenseByQuestion[question.id] ?? t("Kosong", "None")}
                </span>
              ) : isCodeLocked ? (
                <span className="inline-flex items-center gap-1.5 font-mono text-[var(--status-warn)]">
                  <ShieldAlert className="h-3.5 w-3.5" />
                  {t(
                    "Kode terkunci. Selesaikan Rapid Code Defense.",
                    "Code locked. Complete Rapid Code Defense."
                  )}
                </span>
              ) : (
                <span>
                  {t(
                    `Kunci perbaikan Tugas ${safeIndex + 1} untuk menjawab Rapid Code Defense 45 detik.`,
                    `Lock your fix for Task ${safeIndex + 1} to answer its 45s Rapid Code Defense.`
                  )}
                </span>
              )}
            </div>

            {!isDefenseLocked && (
              <button
                type="button"
                disabled={lockingQuestionId === question.id || isSubmitting}
                onClick={() => void handleTriggerDefense()}
                className="inline-flex items-center gap-1.5 rounded border border-[var(--status-warn)]/50 bg-[var(--status-warn)]/15 px-3.5 py-1.5 font-mono text-xs font-semibold text-[var(--status-warn)] transition-colors hover:bg-[var(--status-warn)]/25 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Lock className="h-3.5 w-3.5" />
                <span>
                  {lockingQuestionId === question.id
                    ? t("Mengunci Kode...", "Locking Code...")
                    : isCodeLocked
                      ? t("Buka Code Defense 45 dtk", "Open 45s Code Defense")
                      : t(
                          "Kunci Kode & Mulai Defense 45 dtk",
                          "Lock Code & Start 45s Defense"
                        )}
                </span>
              </button>
            )}
          </div>

          {/* Bottom nav + Final Submission */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safeIndex === 0}
                onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}
                className="rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-40"
              >
                {t("Sebelumnya", "Previous")}
              </button>
              <button
                type="button"
                disabled={safeIndex >= questions.length - 1}
                onClick={() =>
                  setActiveIndex((i) => Math.min(questions.length - 1, i + 1))
                }
                className="rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-40"
              >
                {t("Berikutnya", "Next")}
              </button>
            </div>

            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => setConfirmSubmitOpen(true)}
              className="inline-flex items-center gap-2 rounded bg-[var(--status-clean)] px-4 py-2 text-xs font-semibold text-[#05130D] transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>{t("Kirim Ujian Akhir", "Submit Final Examination")}</span>
            </button>
          </div>
        </div>
      </div>

      {/* 45-second text-only Rapid Code Defense Modal */}
      {defenseModalQuestion && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-3">
              <div>
                <div className="font-mono text-xs uppercase tracking-wider text-[var(--status-warn)]">
                  {t(
                    "Rapid Code Defense · Khusus Teks",
                    "Rapid Code Defense · Text Only"
                  )}
                </div>
                <h3 className="text-base font-semibold text-[var(--text-primary)]">
                  {defenseModalQuestion.title}
                </h3>
              </div>
              <div
                className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1 font-mono text-sm font-semibold ${
                  defenseSecondsLeft <= 10
                    ? "border-[var(--status-danger)]/60 bg-[var(--status-danger)]/15 text-[var(--status-danger)]"
                    : "border-[var(--status-warn)]/50 bg-[var(--status-warn)]/10 text-[var(--status-warn)]"
                }`}
              >
                <Clock className="h-3.5 w-3.5" />
                <span>
                  {defenseSecondsLeft}
                  {t(" dtk", "s")}
                </span>
              </div>
            </div>

            <p className="text-sm leading-relaxed text-[var(--text-primary)]">
              {defenseModalQuestion.defenseQuestion}
            </p>

            <div className="grid gap-2">
              {defenseModalQuestion.defenseOptions.map((opt) => {
                const selected =
                  defenseByQuestion[defenseModalQuestion.id] === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onSelectDefense(defenseModalQuestion.id, opt.id)
                    }
                    className={`flex items-start gap-3 rounded-md border px-3.5 py-2.5 text-left transition-colors ${
                      selected
                        ? "border-[var(--accent-focus)] bg-[var(--accent-focus)]/15 text-[var(--text-primary)]"
                        : "border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    <span
                      className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded border font-mono text-xs font-semibold ${
                        selected
                          ? "border-[var(--accent-focus)] bg-[var(--accent-focus)] text-[#061118]"
                          : "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"
                      }`}
                    >
                      {opt.id}
                    </span>
                    <span className="text-sm leading-relaxed">{opt.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between border-t border-[var(--border-hairline)] pt-3">
              <span className="font-mono text-[11px] text-[var(--text-muted)]">
                {t(
                  "Terkirim otomatis saat 45 detik habis.",
                  "Auto-submits when 45s expires."
                )}
              </span>
              <button
                type="button"
                onClick={async () => {
                  const qid = defenseModalQuestion.id;
                  defenseExpiresAtMsRef.current = null;
                  setDefenseModalQuestionId(null);
                  await onCompleteDefense(qid);
                }}
                className="rounded bg-[var(--status-clean)] px-4 py-1.5 text-xs font-semibold text-[#05130D] hover:opacity-90"
              >
                {t("Konfirmasi Jawaban Defense", "Confirm Defense Answer")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Final Examination Confirmation Modal */}
      {confirmSubmitOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-md rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
            <div className="flex items-start gap-3">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[var(--status-warn)]" />
              <div className="space-y-2">
                <h3 className="text-base font-semibold text-[var(--text-primary)]">
                  {t("Kirim Ujian Akhir?", "Submit Final Examination?")}
                </h3>
                <p className="text-sm text-[var(--text-secondary)]">
                  {t(
                    "Kode Anda di semua tugas akan dinilai otomatis terhadap hidden test suite di server.",
                    "Your code across all tasks will be graded against hidden test suites on the server."
                  )}
                </p>
                <div className="space-y-1 rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 font-mono text-xs">
                  {questions.map((q, idx) => (
                    <div
                      key={q.id}
                      className="flex items-center justify-between text-[var(--text-secondary)]"
                    >
                      <span>Debug {idx + 1}</span>
                      <span>
                        {t("Kode:", "Code:")}{" "}
                        {codeLockedByQuestion[q.id]
                          ? t("Terkunci", "Locked")
                          : t("Draf", "Drafted")}{" "}
                        · Defense:{" "}
                        {defenseByQuestion[q.id]
                          ? t("Dijawab", "Answered")
                          : t("Dilewati", "Skipped")}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setConfirmSubmitOpen(false)}
                className="rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                {t("Kembali ke Arena", "Back to Arena")}
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={async () => {
                  await onSubmitExam();
                  setConfirmSubmitOpen(false);
                }}
                className="rounded bg-[var(--status-clean)] px-4 py-1.5 text-xs font-semibold text-[#05130D] disabled:opacity-50"
              >
                {isSubmitting
                  ? t("Mengirim...", "Submitting...")
                  : t("Konfirmasi Kirim Akhir", "Confirm Final Submit")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
