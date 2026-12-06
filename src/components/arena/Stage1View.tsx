"use client";

import { useState } from "react";
import { ArrowRight, CheckCircle2, Lock, AlertCircle } from "lucide-react";
import { useLocale } from "@/components/i18n/LocaleProvider";
import type { ClientStage1QuestionPayload } from "@/lib/trial/variants";
import type { ChoiceId } from "@/lib/seed/default-questions";
import { CodeCanvas } from "./CodeCanvas";

export interface Stage1ViewProps {
  questions: ClientStage1QuestionPayload[];
  answers: Record<number, ChoiceId | undefined>;
  displayStageNumber?: number;
  onSelectAnswer: (questionId: number, choice: ChoiceId) => void;
  onCanaryTriggered: () => void;
  onSubmitStage: () => Promise<void>;
  isSubmitting: boolean;
}

export function Stage1View({
  questions,
  answers,
  displayStageNumber = 1,
  onSelectAnswer,
  onCanaryTriggered,
  onSubmitStage,
  isSubmitting,
}: Stage1ViewProps) {
  const { t } = useLocale();
  const [activeIndex, setActiveIndex] = useState(0);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const safeIndex = Math.min(activeIndex, Math.max(0, questions.length - 1));
  const question = questions[safeIndex];

  if (!question) {
    return (
      <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 text-sm text-[var(--text-secondary)]">
        {t(
          "Belum ada soal aktif yang dikonfigurasi untuk Babak 1.",
          "No active questions configured for Stage 1."
        )}
      </div>
    );
  }

  const answeredCount = questions.filter((q) => Boolean(answers[q.id])).length;
  const selectedChoice = answers[question.id];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          {questions.map((q, idx) => {
            const isCurrent = idx === safeIndex;
            const isAnswered = Boolean(answers[q.id]);
            return (
              <button
                key={q.id}
                type="button"
                onClick={() => setActiveIndex(idx)}
                className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1 font-mono text-xs transition-colors ${
                  isCurrent
                    ? "border-[var(--accent-focus)] bg-[var(--accent-focus)]/15 text-[var(--text-primary)]"
                    : isAnswered
                      ? "border-[var(--status-clean)]/40 bg-[var(--status-clean)]/10 text-[var(--status-clean)]"
                      : "border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                <span>Q{idx + 1}</span>
                {isAnswered && <CheckCircle2 className="h-3 w-3" />}
              </button>
            );
          })}
        </div>

        <div className="font-mono text-xs text-[var(--text-secondary)]">
          {answeredCount}/{questions.length} {t("terjawab", "answered")}
        </div>
      </div>

      <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="font-mono text-xs text-[var(--accent-focus)]">
              {t(
                `BABAK 0${displayStageNumber} · SOAL ${safeIndex + 1} DARI ${questions.length}`,
                `STAGE 0${displayStageNumber} · QUESTION ${safeIndex + 1} OF ${questions.length}`
              )}
            </div>
            <h2 className="text-lg font-semibold text-[var(--text-primary)]">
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

        <CodeCanvas
          code={question.code}
          language={question.language}
          onCanaryTriggered={onCanaryTriggered}
        />

        <div className="space-y-2.5">
          <div className="font-mono text-xs uppercase tracking-wider text-[var(--text-muted)]">
            {t("Pilih Satu Jawaban", "Select One Answer")}
          </div>
          <div className="grid gap-2.5">
            {question.options.map((opt) => {
              const selected = selectedChoice === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onSelectAnswer(question.id, opt.id)}
                  className={`flex items-start gap-3 rounded-md border px-4 py-3 text-left transition-colors ${
                    selected
                      ? "border-[var(--accent-focus)] bg-[var(--accent-focus)]/10 text-[var(--text-primary)]"
                      : "border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--text-muted)] hover:text-[var(--text-primary)]"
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
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-hairline)] pt-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={safeIndex === 0}
              onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}
              className="rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] disabled:opacity-40"
            >
              {t("Sebelumnya", "Previous")}
            </button>
            <button
              type="button"
              disabled={safeIndex >= questions.length - 1}
              onClick={() =>
                setActiveIndex((i) => Math.min(questions.length - 1, i + 1))
              }
              className="rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] disabled:opacity-40"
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
                  {t("Anda baru menjawab", "You have answered")}{" "}
                  <span className="font-mono font-semibold text-[var(--text-primary)]">
                    {answeredCount} {t("dari", "of")} {questions.length}
                  </span>{" "}
                  {t(
                    `soal. Setelah dikunci, Anda tidak dapat kembali ke Babak ${displayStageNumber}.`,
                    `questions. Once locked, you cannot return to Stage ${displayStageNumber}.`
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
                {t("Periksa Ulang", "Review Answers")}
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
