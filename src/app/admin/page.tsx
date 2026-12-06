"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  Activity,
  Award,
  Copy,
  Edit3,
  FileCode2,
  Plus,
  RefreshCw,
  Users,
  X,
} from "lucide-react";
import { AdminNav } from "@/components/admin/AdminNav";
import {
  adminFetchJson,
  BATCH_STATUS_META,
  formatSecondsClock,
  type BatchStatus,
} from "@/components/admin/admin-utils";
import { useLocale } from "@/components/i18n/LocaleProvider";
import { getBatchStatusLabel, pickText } from "@/lib/i18n";
import {
  DEFAULT_QUESTION_BANK_PRESET,
  QUESTION_BANK_PRESETS,
  type QuestionBankPresetId,
} from "@/lib/seed/default-questions";

interface BatchItem {
  id: number;
  slug: string;
  title: string;
  subtitle: string;
  durationSeconds: number;
  knowledgeDurationSeconds?: number;
  status: BatchStatus;
  startedAt: string | null;
  endsAt: string | null;
  createdAt: string;
  participantCount: number;
  joinedCount: number;
  submittedCount: number;
  frozenCount: number;
  questionCount: number;
  activeQuestionCount: number;
}

const KNOWLEDGE_DURATION_PRESETS = [
  { label: "5m", seconds: 300 },
  { label: "8m", seconds: 480 },
  { label: "10m", seconds: 600 },
  { label: "12m", seconds: 720 },
] as const;

const DURATION_PRESETS = [
  { label: "15m", seconds: 900 },
  { label: "20m", seconds: 1200 },
  { label: "25m", seconds: 1500 },
  { label: "30m", seconds: 1800 },
] as const;

const DEFAULT_PRESET_SOURCE = `preset:${DEFAULT_QUESTION_BANK_PRESET}`;

/**
 * Proctor Batches Console: list examination batches, create new batches with configurable
 * title/subtitle/duration, clone question banks from existing batches, and jump to tools.
 */
export default function AdminBatchesPage() {
  const router = useRouter();
  const { locale, t } = useLocale();
  const [batches, setBatches] = useState<BatchItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [slug, setSlug] = useState("");
  const [durationSeconds, setDurationSeconds] = useState(1500);
  const [knowledgeDurationSeconds, setKnowledgeDurationSeconds] = useState(600);
  const [questionBankSource, setQuestionBankSource] = useState<string>(
    DEFAULT_PRESET_SOURCE
  );
  const [creating, setCreating] = useState(false);

  const [editingBatchId, setEditingBatchId] = useState<number | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editSubtitle, setEditSubtitle] = useState("");
  const [editDuration, setEditDuration] = useState(1500);
  const [editKnowledgeDuration, setEditKnowledgeDuration] = useState(0);
  const [savingEdit, setSavingEdit] = useState(false);

  const loadBatches = useCallback(async () => {
    const res = await adminFetchJson<{ batches: BatchItem[] }>("/api/admin/batches");
    if (res.unauthorized) {
      router.replace("/admin/login");
      return;
    }
    if (!res.ok || !res.data) {
      setError(
        res.error ??
          pickText(locale, "Gagal memuat daftar batch", "Failed to load batches")
      );
      setLoading(false);
      return;
    }
    setError(null);
    setBatches(res.data.batches);
    setLoading(false);
  }, [locale, router]);

  useEffect(() => {
    let cancelled = false;
    const init = async () => {
      const res = await adminFetchJson<{ batches: BatchItem[] }>("/api/admin/batches");
      if (cancelled) return;
      if (res.unauthorized) {
        router.replace("/admin/login");
        return;
      }
      if (!res.ok || !res.data) {
        setError(res.error ?? "Gagal memuat daftar batch");
        setLoading(false);
        return;
      }
      setError(null);
      setBatches(res.data.batches);
      setLoading(false);
    };
    void init();
    return () => {
      cancelled = true;
    };
  }, [router]);

  function openCloneForm(source: BatchItem) {
    setTitle(`${source.title} (${t("Salinan", "Copy")})`);
    setSubtitle(source.subtitle);
    setSlug("");
    setDurationSeconds(source.durationSeconds);
    setKnowledgeDurationSeconds(source.knowledgeDurationSeconds ?? 0);
    setQuestionBankSource(`clone:${source.id}`);
    setShowCreate(true);
    setNotice(null);
    setError(null);
  }

  function handleQuestionBankSourceChange(nextSource: string) {
    setQuestionBankSource(nextSource);
    if (nextSource.startsWith("preset:")) {
      const presetId = nextSource.slice(7);
      const found = QUESTION_BANK_PRESETS.find((p) => p.id === presetId);
      if (found) {
        setDurationSeconds(found.defaultDurationSeconds);
        setKnowledgeDurationSeconds(found.defaultKnowledgeDurationSeconds);
      }
    } else if (nextSource.startsWith("clone:")) {
      const cloneId = Number(nextSource.slice(6));
      const found = batches.find((b) => b.id === cloneId);
      if (found) {
        setDurationSeconds(found.durationSeconds);
        setKnowledgeDurationSeconds(found.knowledgeDurationSeconds ?? 0);
      }
    }
  }

  function startEditingBatch(batch: BatchItem) {
    setEditingBatchId(batch.id);
    setEditTitle(batch.title);
    setEditSubtitle(batch.subtitle);
    setEditDuration(batch.durationSeconds);
    setEditKnowledgeDuration(batch.knowledgeDurationSeconds ?? 0);
    setError(null);
  }

  async function handleCreateBatch(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!title.trim() || creating) return;

    setCreating(true);
    setError(null);
    setNotice(null);

    const payload: Record<string, unknown> = {
      title: title.trim(),
      subtitle: subtitle.trim(),
      durationSeconds: Number(durationSeconds) || 1500,
      knowledgeDurationSeconds: Math.max(
        0,
        Number(knowledgeDurationSeconds) || 0
      ),
    };
    if (slug.trim()) payload.slug = slug.trim();
    if (questionBankSource.startsWith("clone:")) {
      payload.cloneFromBatchId = Number(questionBankSource.slice(6));
    } else if (questionBankSource.startsWith("preset:")) {
      payload.questionBankPreset = questionBankSource.slice(
        7
      ) as QuestionBankPresetId;
    }

    const res = await adminFetchJson<{
      batch: BatchItem;
      questionsSeeded: number;
    }>("/api/admin/batches", {
      method: "POST",
      body: JSON.stringify(payload),
    });

    setCreating(false);
    if (res.unauthorized) {
      router.replace("/admin/login");
      return;
    }
    if (!res.ok || !res.data) {
      setError(
        res.error ??
          pickText(locale, "Gagal membuat batch", "Failed to create batch")
      );
      return;
    }

    setShowCreate(false);
    setTitle("");
    setSubtitle("");
    setSlug("");
    setDurationSeconds(1500);
    setKnowledgeDurationSeconds(600);
    setQuestionBankSource(DEFAULT_PRESET_SOURCE);
    setNotice(
      pickText(
        locale,
        `Berhasil membuat "${res.data.batch.title}" dengan ${res.data.questionsSeeded} soal.`,
        `Created "${res.data.batch.title}" with ${res.data.questionsSeeded} questions.`
      )
    );
    await loadBatches();
  }

  async function handleSaveMeta(batch: BatchItem) {
    if (!editTitle.trim() || savingEdit) return;
    setSavingEdit(true);
    setError(null);

    const body: Record<string, unknown> = {
      action: "update",
      title: editTitle.trim(),
      subtitle: editSubtitle.trim(),
    };
    if (batch.status === "draft" || batch.status === "lobby") {
      body.durationSeconds = Number(editDuration) || batch.durationSeconds;
      if ((batch.knowledgeDurationSeconds ?? 0) > 0 || editKnowledgeDuration > 0) {
        body.knowledgeDurationSeconds = Math.max(
          0,
          Number(editKnowledgeDuration) || 0
        );
      }
    }

    const res = await adminFetchJson<{ batch: BatchItem }>(
      `/api/admin/batches/${batch.id}`,
      {
        method: "PATCH",
        body: JSON.stringify(body),
      }
    );

    setSavingEdit(false);
    if (res.unauthorized) {
      router.replace("/admin/login");
      return;
    }
    if (!res.ok) {
      setError(
        res.error ??
          pickText(
            locale,
            "Gagal memperbarui metadata batch",
            "Failed to update batch metadata"
          )
      );
      return;
    }

    setEditingBatchId(null);
    setNotice(
      pickText(
        locale,
        `Metadata batch #${batch.id} berhasil diperbarui.`,
        `Updated batch #${batch.id} metadata.`
      )
    );
    await loadBatches();
  }

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <AdminNav />

      <main className="mx-auto max-w-7xl space-y-6 px-5 py-7">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
              {t("Daftar Batch Ujian", "Examination Batches")}
            </h1>
            <p className="text-sm text-[var(--text-secondary)]">
              {t(
                "Buat kelompok seleksi terisolasi, atur judul batch, duplikasi bank soal, dan jalankan pengawasan live.",
                "Create isolated cohorts, configure customizable batch headings, clone question banks, and launch live proctoring."
              )}
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => void loadBatches()}
              className="inline-flex items-center gap-1.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              {t("Muat Ulang", "Refresh")}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowCreate((prev) => !prev);
                setQuestionBankSource(DEFAULT_PRESET_SOURCE);
                setDurationSeconds(1500);
                setKnowledgeDurationSeconds(600);
              }}
              className="inline-flex items-center gap-1.5 rounded bg-[var(--status-clean)] px-4 py-2 text-xs font-semibold text-[#05130D] transition-opacity hover:opacity-90"
            >
              {showCreate ? (
                <>
                  <X className="h-3.5 w-3.5" />
                  {t("Tutup Form", "Close Form")}
                </>
              ) : (
                <>
                  <Plus className="h-3.5 w-3.5" />
                  {t("Batch Baru", "New Batch")}
                </>
              )}
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded border border-[var(--status-danger)]/40 bg-[var(--status-danger)]/10 px-4 py-3 text-xs text-[#FCA5A5]">
            {error}
          </div>
        )}

        {notice && (
          <div className="rounded border border-[var(--status-clean)]/40 bg-[var(--status-clean)]/10 px-4 py-3 text-xs text-[var(--status-clean)]">
            {notice}
          </div>
        )}

        {showCreate && (
          <form
            onSubmit={handleCreateBatch}
            className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                {questionBankSource.startsWith("clone:")
                  ? t(
                      `Duplikasi Batch #${questionBankSource.slice(6)}`,
                      `Clone Batch #${questionBankSource.slice(6)}`
                    )
                  : t("Buat Batch Ujian Baru", "Create New Examination Batch")}
              </h2>
              <span className="font-mono text-[11px] text-[var(--text-muted)]">
                {(() => {
                  if (questionBankSource.startsWith("clone:")) {
                    return t("SALIN BANK SOAL DARI BATCH", "CLONES SOURCE BATCH BANK");
                  }
                  const preset =
                    QUESTION_BANK_PRESETS.find(
                      (p) => `preset:${p.id}` === questionBankSource
                    ) ?? QUESTION_BANK_PRESETS[0]!;
                  return t(
                    `ISI ${preset.questionCount} SOAL · ${preset.optionCount} OPSI`,
                    `SEEDS ${preset.questionCount} QUESTIONS · ${preset.optionCount} CHOICES`
                  );
                })()}
              </span>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-1.5">
                <label className="block font-mono text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
                  {t("Judul Batch *", "Batch Title *")}
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={t(
                    "cth. Seleksi Magang Programmer — Gelombang 1",
                    "e.g. Fullstack Cohort — Wave Alpha"
                  )}
                  className="w-full rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-focus)] focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block font-mono text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
                  {t("Subjudul Batch", "Batch Subtitle")}
                </label>
                <input
                  type="text"
                  value={subtitle}
                  onChange={(e) => setSubtitle(e.target.value)}
                  placeholder={t(
                    "cth. Arena Seleksi Teknis — Durasi 25 Menit",
                    "e.g. Technical Screening Arena — 25m Timed"
                  )}
                  className="w-full rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-focus)] focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block font-mono text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
                  {t("Slug Kustom (opsional)", "Custom Slug (optional)")}
                </label>
                <input
                  type="text"
                  value={slug}
                  onChange={(e) => setSlug(e.target.value)}
                  placeholder={t(
                    "dibuat otomatis jika kosong (huruf, angka, tanda hubung)",
                    "auto-generated if blank (letters, numbers, hyphens)"
                  )}
                  className="w-full rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-focus)] focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block font-mono text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
                  {knowledgeDurationSeconds > 0
                    ? t("Durasi Babak Teknis (detik)", "Technical Duration (seconds)")
                    : t("Durasi (detik)", "Duration (seconds)")}
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="number"
                    min={60}
                    max={7200}
                    value={durationSeconds}
                    onChange={(e) => setDurationSeconds(Number(e.target.value))}
                    className="w-28 rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 font-mono text-sm text-[var(--text-primary)] focus:border-[var(--accent-focus)] focus:outline-none"
                  />
                  {DURATION_PRESETS.map((preset) => (
                    <button
                      key={preset.seconds}
                      type="button"
                      onClick={() => setDurationSeconds(preset.seconds)}
                      className={`rounded border px-2.5 py-1.5 font-mono text-xs ${
                        durationSeconds === preset.seconds
                          ? "border-[var(--accent-focus)]/50 bg-[var(--accent-focus)]/10 text-[var(--accent-focus)]"
                          : "border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              {knowledgeDurationSeconds > 0 && (
                <div className="space-y-1.5 md:col-span-2">
                  <label className="block font-mono text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
                    {t(
                      "Durasi Khusus Babak 1 Wawasan (detik)",
                      "Stage 1 Knowledge Timer (seconds)"
                    )}
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="number"
                      min={60}
                      max={3600}
                      value={knowledgeDurationSeconds}
                      onChange={(e) =>
                        setKnowledgeDurationSeconds(Number(e.target.value))
                      }
                      className="w-28 rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 font-mono text-sm text-[var(--text-primary)] focus:border-[var(--accent-focus)] focus:outline-none"
                    />
                    {KNOWLEDGE_DURATION_PRESETS.map((preset) => (
                      <button
                        key={preset.seconds}
                        type="button"
                        onClick={() =>
                          setKnowledgeDurationSeconds(preset.seconds)
                        }
                        className={`rounded border px-2.5 py-1.5 font-mono text-xs ${
                          knowledgeDurationSeconds === preset.seconds
                            ? "border-[var(--accent-focus)]/50 bg-[var(--accent-focus)]/10 text-[var(--accent-focus)]"
                            : "border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="block font-mono text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
                {t("Sumber Bank Soal", "Question Bank Source")}
              </label>
              <select
                value={questionBankSource}
                onChange={(e) => handleQuestionBankSourceChange(e.target.value)}
                className="w-full rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent-focus)] focus:outline-none"
              >
                {QUESTION_BANK_PRESETS.map((preset) => (
                  <option key={preset.id} value={`preset:${preset.id}`}>
                    {t(preset.labelId, preset.labelEn)} —{" "}
                    {t(preset.summaryId, preset.summaryEn)}
                  </option>
                ))}
                {batches.map((b) => (
                  <option key={b.id} value={`clone:${b.id}`}>
                    {t("Salin soal dari", "Clone questions from")} #{b.id} — {b.title} (
                    {b.questionCount} {t("soal", "questions")})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-4 py-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                {t("Batal", "Cancel")}
              </button>
              <button
                type="submit"
                disabled={creating || !title.trim()}
                className="rounded bg-[var(--status-clean)] px-4 py-2 text-xs font-semibold text-[#05130D] hover:opacity-90 disabled:opacity-50"
              >
                {creating
                  ? t("Membuat Batch...", "Creating Batch...")
                  : t("Buat Batch", "Create Batch")}
              </button>
            </div>
          </form>
        )}

        {loading ? (
          <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 text-center font-mono text-xs text-[var(--text-secondary)]">
            {t("Memuat daftar batch ujian...", "Loading examination batches...")}
          </div>
        ) : batches.length === 0 ? (
          <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-10 text-center space-y-3">
            <p className="text-sm text-[var(--text-secondary)]">
              {t("Belum ada batch ujian yang dibuat.", "No examination batches created yet.")}
            </p>
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="inline-flex items-center gap-1.5 rounded bg-[var(--status-clean)] px-4 py-2 text-xs font-semibold text-[#05130D]"
            >
              <Plus className="h-3.5 w-3.5" />
              {t("Buat Batch Pertama", "Create First Batch")}
            </button>
          </div>
        ) : (
          <div className="grid gap-4">
            {batches.map((batch) => {
              const statusMeta = BATCH_STATUS_META[batch.status];
              const isEditing = editingBatchId === batch.id;

              return (
                <article
                  key={batch.id}
                  className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 transition-colors hover:border-[#334155]"
                >
                  {isEditing ? (
                    <div className="space-y-3">
                      <div className="grid gap-3 md:grid-cols-3">
                        <input
                          type="text"
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          placeholder={t("Judul Batch", "Batch Title")}
                          className="rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 text-sm text-[var(--text-primary)] focus:border-[var(--accent-focus)] focus:outline-none"
                        />
                        <input
                          type="text"
                          value={editSubtitle}
                          onChange={(e) => setEditSubtitle(e.target.value)}
                          placeholder={t("Subjudul Batch", "Batch Subtitle")}
                          className="rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 text-sm text-[var(--text-primary)] focus:border-[var(--accent-focus)] focus:outline-none"
                        />
                        <input
                          type="number"
                          min={60}
                          max={7200}
                          disabled={batch.status !== "draft" && batch.status !== "lobby"}
                          value={editDuration}
                          onChange={(e) => setEditDuration(Number(e.target.value))}
                          className="rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 font-mono text-sm text-[var(--text-primary)] disabled:opacity-50 focus:border-[var(--accent-focus)] focus:outline-none"
                        />
                      </div>
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingBatchId(null)}
                          className="rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs text-[var(--text-secondary)]"
                        >
                          {t("Batal", "Cancel")}
                        </button>
                        <button
                          type="button"
                          disabled={savingEdit || !editTitle.trim()}
                          onClick={() => void handleSaveMeta(batch)}
                          className="rounded bg-[var(--accent-focus)] px-3 py-1.5 text-xs font-semibold text-[#06131A] disabled:opacity-50"
                        >
                          {savingEdit
                            ? t("Menyimpan...", "Saving...")
                            : t("Simpan Metadata", "Save Metadata")}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="font-mono text-xs text-[var(--text-muted)]">
                            #{batch.id}
                          </span>
                          <h2 className="text-base font-semibold text-[var(--text-primary)]">
                            {batch.title}
                          </h2>
                          <span
                            className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold tracking-wider ${statusMeta.badgeClass}`}
                          >
                            {getBatchStatusLabel(batch.status, locale)}
                          </span>
                        </div>

                        {batch.subtitle && (
                          <p className="text-xs text-[var(--text-secondary)]">
                            {batch.subtitle}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 font-mono text-[11px] text-[var(--text-muted)]">
                          <span>slug: {batch.slug}</span>
                          <span>
                            {t("durasi:", "duration:")}{" "}
                            {(batch.knowledgeDurationSeconds ?? 0) > 0
                              ? `${formatSecondsClock(batch.knowledgeDurationSeconds)} + ${formatSecondsClock(batch.durationSeconds)}`
                              : `${formatSecondsClock(batch.durationSeconds)} (${batch.durationSeconds}${t(" dtk", "s")})`}
                          </span>
                          <span>
                            {t("peserta:", "candidates:")} {batch.participantCount} total ·{" "}
                            {batch.joinedCount} {t("masuk", "joined")} ·{" "}
                            {batch.submittedCount} {t("terkirim", "submitted")}
                            {batch.frozenCount > 0
                              ? ` · ${batch.frozenCount} ${t("dibekukan", "frozen")}`
                              : ""}
                          </span>
                          <span>
                            {t("soal:", "questions:")} {batch.activeQuestionCount}/
                            {batch.questionCount} {t("aktif", "active")}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`/admin/batches/${batch.id}/participants`}
                          className="inline-flex items-center gap-1.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent-focus)]/50"
                        >
                          <Users className="h-3.5 w-3.5 text-[var(--accent-focus)]" />
                          {t("Peserta", "Participants")}
                        </Link>
                        <Link
                          href={`/admin/batches/${batch.id}/questions`}
                          className="inline-flex items-center gap-1.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent-focus)]/50"
                        >
                          <FileCode2 className="h-3.5 w-3.5 text-[var(--status-warn)]" />
                          {t("Soal", "Questions")}
                        </Link>
                        <Link
                          href={`/admin/batches/${batch.id}/live`}
                          className="inline-flex items-center gap-1.5 rounded border border-[var(--status-clean)]/40 bg-[var(--status-clean)]/10 px-3 py-1.5 text-xs font-semibold text-[var(--status-clean)] transition-opacity hover:opacity-90"
                        >
                          <Activity className="h-3.5 w-3.5" />
                          {t("Ruang Live", "Live Room")}
                        </Link>
                        <Link
                          href={`/admin/batches/${batch.id}/results`}
                          className="inline-flex items-center gap-1.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent-focus)]/50"
                        >
                          <Award className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                          {t("Hasil", "Results")}
                        </Link>

                        <button
                          type="button"
                          onClick={() => startEditingBatch(batch)}
                          title={t(
                            "Ubah judul, subjudul, atau durasi batch",
                            "Edit batch title, subtitle, or duration"
                          )}
                          className="inline-flex items-center gap-1 rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          {t("Ubah", "Edit")}
                        </button>
                        <button
                          type="button"
                          onClick={() => openCloneForm(batch)}
                          title={t(
                            "Duplikasi bank soal dari batch ini",
                            "Clone this batch's question bank"
                          )}
                          className="inline-flex items-center gap-1 rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                        >
                          <Copy className="h-3.5 w-3.5" />
                          {t("Duplikasi", "Clone")}
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
