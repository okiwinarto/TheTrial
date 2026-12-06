"use client";

import { useState, type KeyboardEvent } from "react";
import {
  AlertCircle,
  ArrowRight,
  Database,
  Lock,
  Play,
  Table2,
  CheckCircle2,
} from "lucide-react";
import { useLocale } from "@/components/i18n/LocaleProvider";
import {
  runBrowserSqlQuery,
  type BrowserSqlResult,
} from "@/lib/client/sql-browser";
import type { ClientStage2QuestionPayload } from "@/lib/trial/variants";

export interface Stage2SqlViewProps {
  questions: ClientStage2QuestionPayload[];
  sqlByQuestion: Record<number, string>;
  onChangeSql: (
    questionId: number,
    prevSql: string,
    nextSql: string,
    options?: { isReset?: boolean }
  ) => void;
  onSubmitStage: () => Promise<void>;
  isSubmitting: boolean;
  displayStageNumber?: number;
}

export function Stage2SqlView({
  questions,
  sqlByQuestion,
  onChangeSql,
  onSubmitStage,
  isSubmitting,
  displayStageNumber = 2,
}: Stage2SqlViewProps) {
  const { t } = useLocale();
  const [activeIndex, setActiveIndex] = useState(0);
  const [running, setRunning] = useState(false);
  const [resultsByQuestion, setResultsByQuestion] = useState<
    Record<number, BrowserSqlResult | undefined>
  >({});
  const [confirmOpen, setConfirmOpen] = useState(false);

  const safeIndex = Math.min(activeIndex, Math.max(0, questions.length - 1));
  const question = questions[safeIndex];

  if (!question) {
    return (
      <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 text-sm text-[var(--text-secondary)]">
        {t(
          "Belum ada soal aktif yang dikonfigurasi untuk Babak 2.",
          "No active questions configured for Stage 2."
        )}
      </div>
    );
  }

  const currentSql = sqlByQuestion[question.id] ?? question.code ?? "";
  const currentResult = resultsByQuestion[question.id];

  const handleRun = async () => {
    if (running) return;
    setRunning(true);
    try {
      const res = await runBrowserSqlQuery(question.datasetSchemaSql, currentSql);
      setResultsByQuestion((prev) => ({ ...prev, [question.id]: res }));
    } finally {
      setRunning(false);
    }
  };

  const handleEditorKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      void handleRun();
      return;
    }
    if (e.key === "Tab") {
      e.preventDefault();
      const target = e.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const next = `${currentSql.slice(0, start)}  ${currentSql.slice(end)}`;
      onChangeSql(question.id, currentSql, next);
      requestAnimationFrame(() => {
        target.selectionStart = target.selectionEnd = start + 2;
      });
    }
  };

  const filledCount = questions.filter(
    (q) => (sqlByQuestion[q.id] ?? "").trim().length > 0
  ).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          {questions.map((q, idx) => {
            const isCurrent = idx === safeIndex;
            const hasSql = (sqlByQuestion[q.id] ?? "").trim().length > 0;
            return (
              <button
                key={q.id}
                type="button"
                onClick={() => setActiveIndex(idx)}
                className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1 font-mono text-xs transition-colors ${
                  isCurrent
                    ? "border-[var(--accent-focus)] bg-[var(--accent-focus)]/15 text-[var(--text-primary)]"
                    : hasSql
                      ? "border-[var(--status-clean)]/40 bg-[var(--status-clean)]/10 text-[var(--status-clean)]"
                      : "border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                <span>SQL {idx + 1}</span>
                {hasSql && <CheckCircle2 className="h-3 w-3" />}
              </button>
            );
          })}
        </div>
        <div className="font-mono text-xs text-[var(--text-secondary)]">
          {filledCount}/{questions.length}{" "}
          {t("terisi · Runner SQLite WASM Lokal", "drafted · SQLite WASM Local Runner")}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-12">
        <div className="lg:col-span-5 space-y-4">
          <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="font-mono text-xs text-[var(--status-clean)]">
                  {t(
                    `BABAK 0${displayStageNumber} · QUERY ${safeIndex + 1} DARI ${questions.length}`,
                    `STAGE 0${displayStageNumber} · QUERY ${safeIndex + 1} OF ${questions.length}`
                  )}
                </div>
                <h2 className="mt-1 text-lg font-semibold text-[var(--text-primary)]">
                  {question.title}
                </h2>
              </div>
              <span className="rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 py-1 font-mono text-xs text-[var(--text-secondary)]">
                {question.points} {t("poin", "pts")}
              </span>
            </div>

            <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
              {question.prompt}
            </p>

            <div className="rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono uppercase tracking-wider text-[var(--text-muted)]">
                  {t("Kolom Output yang Diharapkan", "Expected Output Columns")}
                </span>
                <span className="rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-secondary)]">
                  {question.orderMatters
                    ? t("Urutan wajib sama", "Order matters")
                    : t("Urutan bebas", "Order independent")}
                </span>
              </div>
              <div className="font-mono text-[var(--accent-focus)]">
                {question.expectedColumns.join(", ")}
              </div>
            </div>
          </div>

          <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-3">
            <div className="flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              <Database className="h-3.5 w-3.5 text-[var(--accent-focus)]" />
              <span>{t("Inspektor Skema Klinik", "Clinic Schema Inspector")}</span>
            </div>

            <div className="space-y-2.5 max-h-[340px] overflow-y-auto pr-1">
              {question.schemaSummary.map((tbl) => (
                <div
                  key={tbl.table}
                  className="rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 space-y-1.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-semibold text-[var(--text-primary)]">
                      {tbl.table}
                    </span>
                    <Table2 className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                  </div>
                  <div className="font-mono text-[11px] leading-relaxed text-[var(--accent-focus)]">
                    {tbl.columns.join(", ")}
                  </div>
                  {tbl.sampleNote && (
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {tbl.sampleNote}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 space-y-4">
          <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-4 py-2.5">
              <span className="font-mono text-xs text-[var(--text-secondary)]">
                {t(
                  "EDITOR SQLITE READ-ONLY · HANYA SELECT / WITH",
                  "SQLITE READ-ONLY EDITOR · SELECT / WITH ONLY"
                )}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onChangeSql(question.id, currentSql, question.code ?? "", {
                      isReset: true,
                    })
                  }
                  className="rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1 font-mono text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  {t("Reset Template", "Reset Template")}
                </button>
                <button
                  type="button"
                  disabled={running}
                  onClick={() => void handleRun()}
                  className="inline-flex items-center gap-1.5 rounded bg-[var(--accent-focus)] px-3 py-1 font-mono text-xs font-semibold text-[#061118] transition-opacity hover:opacity-90 disabled:opacity-50"
                >
                  <Play className="h-3 w-3" />
                  <span>
                    {running
                      ? t("Menjalankan...", "Running...")
                      : t("Jalankan Query (Ctrl+Enter)", "Run Query (Ctrl+Enter)")}
                  </span>
                </button>
              </div>
            </div>

            <textarea
              value={currentSql}
              onChange={(e) =>
                onChangeSql(question.id, currentSql, e.target.value)
              }
              onKeyDown={handleEditorKeyDown}
              spellCheck={false}
              autoCapitalize="off"
              autoComplete="off"
              rows={11}
              placeholder={t(
                "Tulis query SELECT Anda di sini...",
                "Write your SELECT query here..."
              )}
              className="w-full resize-y bg-[#090B0E] p-4 font-mono text-sm leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
            />
          </div>

          <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
            <div className="flex items-center justify-between border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-4 py-2 font-mono text-xs text-[var(--text-secondary)]">
              <span>{t("Pratinjau Hasil Query", "Query Output Preview")}</span>
              {currentResult && (
                <span>
                  {currentResult.ok
                    ? t(
                        `${currentResult.rowCount} baris · ${currentResult.elapsedMs}ms`,
                        `${currentResult.rowCount} row${currentResult.rowCount === 1 ? "" : "s"} · ${currentResult.elapsedMs}ms`
                      )
                    : t(
                        `Error · ${currentResult.elapsedMs}ms`,
                        `Error · ${currentResult.elapsedMs}ms`
                      )}
                </span>
              )}
            </div>

            {!currentResult ? (
              <div className="p-5 text-xs text-[var(--text-muted)]">
                {t(
                  "Jalankan query Anda untuk melihat hasil baris secara lokal menggunakan SQLite WASM.",
                  "Run your query to preview rows locally using SQLite WASM."
                )}
              </div>
            ) : !currentResult.ok ? (
              <div className="p-4 font-mono text-xs text-[var(--status-danger)] bg-[var(--status-danger)]/5">
                {currentResult.error}
              </div>
            ) : currentResult.columns.length === 0 ? (
              <div className="p-5 text-xs text-[var(--text-muted)]">
                {t(
                  "Query dieksekusi dengan 0 kolom.",
                  "Query executed with 0 columns returned."
                )}
              </div>
            ) : (
              <div className="overflow-x-auto max-h-72">
                <table className="w-full border-collapse text-left font-mono text-xs">
                  <thead className="sticky top-0 bg-[var(--bg-elevated)] text-[var(--text-secondary)]">
                    <tr>
                      {currentResult.columns.map((col, idx) => (
                        <th
                          key={`${col}-${idx}`}
                          className="border-b border-[var(--border-hairline)] px-3 py-2 font-semibold"
                        >
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {currentResult.rows.length === 0 ? (
                      <tr>
                        <td
                          colSpan={currentResult.columns.length}
                          className="px-3 py-4 text-center text-[var(--text-muted)]"
                        >
                          {t(
                            "Query menghasilkan 0 baris.",
                            "Query returned 0 rows."
                          )}
                        </td>
                      </tr>
                    ) : (
                      currentResult.rows.map((row, rIdx) => (
                        <tr
                          key={rIdx}
                          className="border-b border-[var(--border-hairline)]/60 hover:bg-[var(--bg-elevated)]/40"
                        >
                          {row.map((cell, cIdx) => (
                            <td
                              key={cIdx}
                              className="px-3 py-1.5 text-[var(--text-primary)] whitespace-nowrap"
                            >
                              {cell === null ? (
                                <span className="italic text-[var(--text-muted)]">
                                  NULL
                                </span>
                              ) : (
                                String(cell)
                              )}
                            </td>
                          ))}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
                {currentResult.truncated && (
                  <div className="border-t border-[var(--border-hairline)] px-3 py-2 font-mono text-[11px] text-[var(--status-warn)]">
                    {t(
                      "Pratinjau dibatasi maksimal 500 baris.",
                      "Preview capped at 500 rows."
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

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
              onClick={() => setConfirmOpen(true)}
              className="inline-flex items-center gap-2 rounded bg-[var(--status-clean)] px-4 py-2 text-xs font-semibold text-[#05130D] transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              <Lock className="h-3.5 w-3.5" />
              <span>
                {t(
                  `Kunci Babak ${displayStageNumber} & Lanjut ke Babak ${displayStageNumber + 1}`,
                  `Lock Stage ${displayStageNumber} & Advance to Stage ${displayStageNumber + 1}`
                )}
              </span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {confirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-md rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
            <div className="flex items-start gap-3">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[var(--status-warn)]" />
              <div className="space-y-1.5">
                <h3 className="text-base font-semibold text-[var(--text-primary)]">
                  {t(
                    `Konfirmasi Kunci Babak ${displayStageNumber}`,
                    `Confirm Stage ${displayStageNumber} Lock`
                  )}
                </h3>
                <p className="text-sm text-[var(--text-secondary)]">
                  {t("Anda telah menulis", "You have drafted")}{" "}
                  <span className="font-mono font-semibold text-[var(--text-primary)]">
                    {filledCount} {t("dari", "of")} {questions.length}
                  </span>{" "}
                  {t(
                    `query SQL. Setelah dikunci, Babak ${displayStageNumber} langsung dinilai dan Anda tidak dapat kembali.`,
                    `SQL queries. Once locked, Stage ${displayStageNumber} will be graded and you cannot return.`
                  )}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setConfirmOpen(false)}
                className="rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                {t("Periksa Query", "Review Queries")}
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={async () => {
                  await onSubmitStage();
                  setConfirmOpen(false);
                }}
                className="inline-flex items-center gap-1.5 rounded bg-[var(--status-clean)] px-4 py-1.5 text-xs font-semibold text-[#05130D] disabled:opacity-50"
              >
                {isSubmitting
                  ? t("Mengunci...", "Locking...")
                  : t("Konfirmasi & Lanjut", "Confirm & Proceed")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
