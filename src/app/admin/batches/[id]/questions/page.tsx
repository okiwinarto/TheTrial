"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Check, Lock, Plus, Save, Trash2, X } from "lucide-react";
import { AdminNav } from "@/components/admin/AdminNav";
import {
  adminFetchJson,
  parseVariantParamDrafts,
  toVariantParamDrafts,
  type BatchStatus,
  type VariantParamDraft,
} from "@/components/admin/admin-utils";
import { useLocale } from "@/components/i18n/LocaleProvider";
import { pickText } from "@/lib/i18n";
import {
  ALL_CHOICE_IDS,
  type ChoiceId,
  type QuestionConfig,
  type Stage0QuestionConfig,
  type Stage1QuestionConfig,
} from "@/lib/seed/default-questions";
import { KNOWLEDGE_PILLAR_LABELS } from "@/lib/seed/knowledge-questions";

interface BatchInfo {
  id: number;
  title: string;
  subtitle: string;
  status: BatchStatus;
  knowledgeDurationSeconds?: number;
}

interface QuestionItem {
  id: number;
  batchId: number;
  stage: 0 | 1 | 2 | 3;
  orderIndex: number;
  type: string;
  title: string;
  promptTemplate: string;
  codeTemplate: string;
  configJson: QuestionConfig;
  points: number;
  isActive: boolean;
}

const FOUR_CHOICE_IDS: readonly ChoiceId[] = ["A", "B", "C", "D"];

function getStageMeta(stage: 0 | 1 | 2 | 3, hasKnowledgeStage: boolean) {
  if (stage === 0) {
    return {
      titleId: "Babak 1 · Wawasan Kerja & IT RS",
      titleEn: "Stage 1 · Workplace & Hospital IT",
      badgeClass:
        "border-[#A855F7]/40 bg-[#A855F7]/10 text-[#E9D5FF]",
    };
  }
  const displayNum = hasKnowledgeStage ? stage + 1 : stage;
  if (stage === 1) {
    return {
      titleId: `${hasKnowledgeStage ? "Babak" : "Tahap"} ${displayNum} · Kanvas & Logika`,
      titleEn: `Stage ${displayNum} · Canvas & Logic`,
      badgeClass:
        "border-[var(--accent-focus)]/40 bg-[var(--accent-focus)]/10 text-[var(--accent-focus)]",
    };
  }
  if (stage === 2) {
    return {
      titleId: `${hasKnowledgeStage ? "Babak" : "Tahap"} ${displayNum} · Query SQL Klinik Live`,
      titleEn: `Stage ${displayNum} · Live Clinic SQL`,
      badgeClass:
        "border-[var(--status-clean)]/40 bg-[var(--status-clean)]/10 text-[var(--status-clean)]",
    };
  }
  return {
    titleId: `${hasKnowledgeStage ? "Babak" : "Tahap"} ${displayNum} · Debug JS & Defense`,
    titleEn: `Stage ${displayNum} · JS Debug & Defense`,
    badgeClass:
      "border-[var(--status-warn)]/40 bg-[var(--status-warn)]/10 text-[var(--status-warn)]",
  };
}

interface QuestionEditorCardProps {
  question: QuestionItem;
  batchId: string;
  hasKnowledgeStage: boolean;
  onUnauthorized: () => void;
  onSaved: (updated: QuestionItem) => void;
}

function QuestionEditorCard({
  question,
  batchId,
  hasKnowledgeStage,
  onUnauthorized,
  onSaved,
}: QuestionEditorCardProps) {
  const { locale, t } = useLocale();
  const [title, setTitle] = useState(question.title);
  const [promptTemplate, setPromptTemplate] = useState(question.promptTemplate);
  const [points, setPoints] = useState(String(question.points));
  const [isActive, setIsActive] = useState(question.isActive);
  const [variantDrafts, setVariantDrafts] = useState<VariantParamDraft[]>(() =>
    toVariantParamDrafts(question.configJson.variantPool)
  );

  // Stage 0 / Stage 1 MC editable fields
  const s0Config: Stage0QuestionConfig | null =
    question.stage === 0 && question.configJson.stage === 0
      ? question.configJson
      : null;
  const s1Config: Stage1QuestionConfig | null =
    question.stage === 1 && question.configJson.stage === 1
      ? question.configJson
      : null;
  const mcConfig = s0Config ?? s1Config;
  const isMcStage = question.stage === 0 || question.stage === 1;

  const [language, setLanguage] = useState<"javascript" | "php" | "html-css">(
    s1Config?.language ?? "javascript"
  );
  const [pillar, setPillar] = useState<string>(s0Config?.pillar ?? "environment");
  const [codeTemplate, setCodeTemplate] = useState(question.codeTemplate);
  const [options, setOptions] = useState(
    () =>
      mcConfig?.options.map((o) => ({ ...o })) ??
      ALL_CHOICE_IDS.map((id) => ({ id, labelTemplate: "" }))
  );
  const [answerOptions, setAnswerOptions] = useState<ChoiceId[]>(
    () => mcConfig?.variantPool.map((v) => v.answerOption) ?? []
  );

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  const stageMeta = getStageMeta(question.stage, hasKnowledgeStage);

  function updateVariantParam(
    variantIndex: number,
    key: string,
    rawValue: string
  ) {
    setVariantDrafts((prev) =>
      prev.map((row, idx) =>
        idx === variantIndex ? { ...row, [key]: rawValue } : row
      )
    );
  }

  async function handleSave() {
    if (saving) return;
    setSaving(true);
    setError(null);
    setSavedNotice(false);

    const parsedPoints = Number(points);
    if (!Number.isFinite(parsedPoints) || parsedPoints <= 0) {
      setError(
        pickText(
          locale,
          "Poin harus lebih besar dari 0.",
          "Points must be greater than 0."
        )
      );
      setSaving(false);
      return;
    }

    const parsedParamsResult = parseVariantParamDrafts(
      variantDrafts,
      question.configJson.variantPool
    );
    if (!parsedParamsResult.ok) {
      setError(parsedParamsResult.error);
      setSaving(false);
      return;
    }
    const parsedVariantParams = parsedParamsResult.paramsList;

    const payload: Record<string, unknown> = {
      id: question.id,
      title: title.trim(),
      promptTemplate: promptTemplate.trim(),
      points: parsedPoints,
      isActive,
    };

    if (question.stage === 0 && s0Config) {
      payload.language = "general";
      payload.pillar = pillar;
      payload.options = options.map((o) => ({
        id: o.id,
        labelTemplate: o.labelTemplate.trim(),
      }));
      payload.variantPool = parsedVariantParams.map((params, idx) => ({
        params,
        answerOption: answerOptions[idx] ?? "A",
      }));
    } else if (question.stage === 1 && s1Config) {
      payload.language = language;
      payload.codeTemplate = codeTemplate;
      payload.options = options.map((o) => ({
        id: o.id,
        labelTemplate: o.labelTemplate.trim(),
      }));
      payload.variantPool = parsedVariantParams.map((params, idx) => ({
        params,
        answerOption: answerOptions[idx] ?? "A",
      }));
    } else if (parsedVariantParams.length > 0) {
      payload.variantParams = parsedVariantParams;
    }

    const res = await adminFetchJson<{ question: QuestionItem }>(
      `/api/admin/batches/${batchId}/questions`,
      {
        method: "PATCH",
        body: JSON.stringify(payload),
      }
    );

    setSaving(false);
    if (res.unauthorized) {
      onUnauthorized();
      return;
    }
    if (!res.ok || !res.data) {
      setError(
        res.error ??
          pickText(locale, "Gagal memperbarui soal", "Failed to update question")
      );
      return;
    }

    onSaved(res.data.question);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2000);
  }

  return (
    <article className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] pb-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <span
            className={`rounded border px-2 py-0.5 font-mono text-[11px] font-semibold ${stageMeta.badgeClass}`}
          >
            {t(stageMeta.titleId, stageMeta.titleEn)}
          </span>
          <span className="font-mono text-xs text-[var(--text-muted)]">
            Q{question.orderIndex} · ID #{question.id}
          </span>
          {!isMcStage && (
            <span className="inline-flex items-center gap-1 rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2 py-0.5 font-mono text-[10px] text-[var(--text-secondary)]">
              <Lock className="h-3 w-3" />
              {t("Harness Penilai Terkunci", "Grader Harness Locked")}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[var(--text-secondary)]">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="h-3.5 w-3.5 accent-[var(--status-clean)]"
            />
            {t("Aktif di Arena", "Active in Arena")}
          </label>

          <div className="flex items-center gap-1.5">
            <span className="font-mono text-[11px] text-[var(--text-muted)]">
              {t("POIN", "PTS")}
            </span>
            <input
              type="number"
              step="0.5"
              min="0.5"
              max="100"
              value={points}
              onChange={(e) => setPoints(e.target.value)}
              className="w-20 rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-1 font-mono text-xs text-[var(--text-primary)] focus:border-[var(--accent-focus)] focus:outline-none"
            />
          </div>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-1.5">
          <label className="block font-mono text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
            {t("Judul Soal", "Title")}
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent-focus)] focus:outline-none"
          />
        </div>

        {question.stage === 0 && (
          <div className="space-y-1.5">
            <label className="block font-mono text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
              {t("Pilar Topik (Babak Wawasan)", "Knowledge Pillar (Stage 1)")}
            </label>
            <select
              value={pillar}
              onChange={(e) => setPillar(e.target.value)}
              className="w-full rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] focus:border-[var(--accent-focus)] focus:outline-none"
            >
              {Object.entries(KNOWLEDGE_PILLAR_LABELS).map(([key, labels]) => (
                <option key={key} value={key}>
                  {t(labels.id, labels.en)} ({key})
                </option>
              ))}
            </select>
          </div>
        )}

        {question.stage === 1 && (
          <div className="space-y-1.5">
            <label className="block font-mono text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
              {t("Bahasa Kanvas", "Canvas Language")}
            </label>
            <select
              value={language}
              onChange={(e) =>
                setLanguage(e.target.value as "javascript" | "php" | "html-css")
              }
              className="w-full rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] focus:border-[var(--accent-focus)] focus:outline-none"
            >
              <option value="javascript">javascript</option>
              <option value="php">php</option>
              <option value="html-css">html-css</option>
            </select>
          </div>
        )}
      </div>

      <div className="space-y-1.5">
        <label className="block font-mono text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
          {t("Template Pertanyaan (mendukung interpolasi", "Prompt Template (supports")}{" "}
          <code className="text-[var(--accent-focus)]">{"{{param}}"}</code>{" "}
          {t(")", "interpolation)")}
        </label>
        <textarea
          rows={3}
          value={promptTemplate}
          onChange={(e) => setPromptTemplate(e.target.value)}
          className="w-full rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-xs leading-relaxed text-[var(--text-primary)] focus:border-[var(--accent-focus)] focus:outline-none"
        />
      </div>

      {isMcStage ? (
        <div className="space-y-4">
          {question.stage === 1 && (
            <div className="space-y-1.5">
              <label className="block font-mono text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
                {t("Template Kanvas Kode", "Code Canvas Template")}
              </label>
              <textarea
                rows={6}
                value={codeTemplate}
                onChange={(e) => setCodeTemplate(e.target.value)}
                className="w-full rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 font-mono text-xs text-[var(--text-primary)] focus:border-[var(--accent-focus)] focus:outline-none"
              />
            </div>
          )}

          <div className="grid gap-2.5 sm:grid-cols-2">
            {options.map((opt, idx) => (
              <div key={opt.id} className="space-y-1">
                <label className="block font-mono text-[11px] text-[var(--text-secondary)]">
                  {t("Opsi", "Option")} {opt.id}
                </label>
                <input
                  type="text"
                  value={opt.labelTemplate}
                  onChange={(e) =>
                    setOptions((prev) =>
                      prev.map((item, i) =>
                        i === idx
                          ? { ...item, labelTemplate: e.target.value }
                          : item
                      )
                    )
                  }
                  className="w-full rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent-focus)] focus:outline-none"
                />
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)]/70 p-3 text-xs text-[var(--text-secondary)] space-y-1">
          <div className="font-mono text-[11px] text-[var(--text-muted)]">
            {question.stage === 2
              ? t(
                  "KONTRAK SQL TAHAP 2: Skema dataset, kolom ekspektasi, dan template SQL referensi dikunci di server.",
                  "STAGE 2 SQL CONTRACT: Dataset schema, expected columns, and reference SQL templates are server-locked."
                )
              : t(
                  `KONTRAK JS TAHAP 3: Fungsi "${
                    question.configJson.stage === 3
                      ? question.configJson.entryFunctionName
                      : ""
                  }", unit test tersembunyi, dan opsi defense dikunci di server. Mengubah poin akan menskalakan ulang porsi debug/defense secara otomatis.`,
                  `STAGE 3 JS CONTRACT: Entry "${
                    question.configJson.stage === 3
                      ? question.configJson.entryFunctionName
                      : ""
                  }", hidden unit tests, and defense options are server-locked. Updating points rescales debug/defense split automatically.`
                )}
          </div>
          {question.stage === 3 && question.configJson.stage === 3 && (
            <div className="font-mono text-[11px] text-[var(--status-warn)]">
              {t("Porsi Saat Ini: Debugging", "Current Split: Debugging")}{" "}
              {question.configJson.debuggingPoints} {t("poin", "pts")} · Defense{" "}
              {question.configJson.defensePoints} {t("poin", "pts")}
            </div>
          )}
        </div>
      )}

      {variantDrafts.length > 0 && (
        <div className="space-y-2">
          <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
            {t("Pool Seed Varian Terparameter", "Parameterized Variant Seed Pool")} (
            {variantDrafts.length} {t("varian", "variants")})
          </div>
          <div className="space-y-2">
            {variantDrafts.map((paramsRow, vIdx) => {
              const entries = Object.entries(paramsRow);
              return (
                <div
                  key={vIdx}
                  className="flex flex-wrap items-center gap-3 rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/60 p-2.5"
                >
                  <span className="font-mono text-[11px] text-[var(--text-muted)]">
                    V{vIdx + 1}
                  </span>
                  {entries.map(([key, val]) => {
                    const isNumeric =
                      typeof question.configJson.variantPool[vIdx]?.params[
                        key
                      ] === "number";
                    return (
                      <label
                        key={key}
                        className="flex items-center gap-1.5 text-xs"
                      >
                        <span className="font-mono text-[11px] text-[var(--text-secondary)]">
                          {key}:
                        </span>
                        <input
                          type={isNumeric ? "number" : "text"}
                          value={val}
                          onChange={(e) =>
                            updateVariantParam(vIdx, key, e.target.value)
                          }
                          className="w-32 rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-1 font-mono text-xs text-[var(--text-primary)] focus:border-[var(--accent-focus)] focus:outline-none"
                        />
                      </label>
                    );
                  })}

                  {isMcStage && (
                    <label className="ml-auto flex items-center gap-1.5 text-xs">
                      <span className="font-mono text-[11px] text-[var(--text-secondary)]">
                        {t("Jawaban:", "Answer:")}
                      </span>
                      <select
                        value={answerOptions[vIdx] ?? "A"}
                        onChange={(e) =>
                          setAnswerOptions((prev) =>
                            prev.map((ans, idx) =>
                              idx === vIdx ? (e.target.value as ChoiceId) : ans
                            )
                          )
                        }
                        className="rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-1 font-mono text-xs text-[var(--status-clean)] focus:border-[var(--accent-focus)] focus:outline-none"
                      >
                        {options.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.id}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {error && (
        <div className="rounded border border-[var(--status-danger)]/40 bg-[var(--status-danger)]/10 px-3 py-2 text-xs text-[#FCA5A5]">
          {error}
        </div>
      )}

      <div className="flex items-center justify-end gap-3 pt-1">
        {savedNotice && (
          <span className="inline-flex items-center gap-1 font-mono text-xs text-[var(--status-clean)]">
            <Check className="h-3.5 w-3.5" />
            {t("Tersimpan", "Saved")}
          </span>
        )}
        <button
          type="button"
          onClick={() => void handleSave()}
          disabled={saving}
          className="inline-flex items-center gap-1.5 rounded bg-[var(--accent-focus)] px-4 py-1.5 text-xs font-semibold text-[#06131A] transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          <Save className="h-3.5 w-3.5" />
          {saving ? t("Menyimpan...", "Saving...") : t("Simpan Soal", "Save Question")}
        </button>
      </div>
    </article>
  );
}

/**
 * Parameterized Question Editor screen for Stages 1-3 + Stage 1 MC question creation.
 */
export default function AdminBatchQuestionsPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { locale, t } = useLocale();
  const batchId = params.id;

  const [batch, setBatch] = useState<BatchInfo | null>(null);
  const [questions, setQuestions] = useState<QuestionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [stageFilter, setStageFilter] = useState<"all" | 0 | 1 | 2 | 3>("all");

  // Add MC Question modal/form state
  const [showNewStage1, setShowNewStage1] = useState(false);
  const [newTargetStage, setNewTargetStage] = useState<0 | 1>(1);
  const [newPillar, setNewPillar] = useState<string>("environment");
  const [newTitle, setNewTitle] = useState("");
  const [newLanguage, setNewLanguage] = useState<"javascript" | "php" | "html-css">(
    "javascript"
  );
  const [newPoints, setNewPoints] = useState("5");
  const [newPrompt, setNewPrompt] = useState("");
  const [newCode, setNewCode] = useState("");
  const [newOptionCount, setNewOptionCount] = useState<4 | 6>(6);
  const [newOptions, setNewOptions] = useState<
    Array<{ id: ChoiceId; labelTemplate: string }>
  >(ALL_CHOICE_IDS.map((id) => ({ id, labelTemplate: "" })));
  const [newParamKey, setNewParamKey] = useState("threshold");
  const [newVariants, setNewVariants] = useState<
    Array<{ paramValue: string; answerOption: ChoiceId }>
  >([
    { paramValue: "10", answerOption: "A" },
    { paramValue: "25", answerOption: "B" },
  ]);
  const [creatingStage1, setCreatingStage1] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const init = async () => {
      const res = await adminFetchJson<{
        batch: BatchInfo;
        questions: QuestionItem[];
      }>(`/api/admin/batches/${batchId}/questions`);
      if (cancelled) return;
      if (res.unauthorized) {
        router.replace("/admin/login");
        return;
      }
      if (!res.ok || !res.data) {
        setError(res.error ?? "Gagal memuat daftar soal");
        setLoading(false);
        return;
      }
      setError(null);
      setBatch(res.data.batch);
      setQuestions(res.data.questions);
      setLoading(false);
    };
    void init();
    return () => {
      cancelled = true;
    };
  }, [batchId, router]);

  function handleQuestionSaved(updated: QuestionItem) {
    setQuestions((prev) =>
      prev.map((q) => (q.id === updated.id ? updated : q))
    );
  }

  async function handleCreateStage1(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (creatingStage1) return;

    setCreateError(null);
    const pts = Number(newPoints);
    if (!Number.isFinite(pts) || pts <= 0) {
      setCreateError(
        pickText(locale, "Poin harus lebih besar dari 0.", "Points must be greater than 0.")
      );
      return;
    }

    const activeOptions = newOptions.slice(0, newOptionCount);
    if (activeOptions.some((o) => !o.labelTemplate.trim())) {
      setCreateError(
        pickText(
          locale,
          newOptionCount === 6
            ? "Keenam opsi (A–F) wajib diisi."
            : "Keempat opsi (A–D) wajib diisi.",
          newOptionCount === 6
            ? "All six options (A–F) must be filled."
            : "All four options (A–D) must be filled."
        )
      );
      return;
    }

    const key = newParamKey.trim() || "seed";
    const allowedOptionIds = new Set(activeOptions.map((o) => o.id));
    const variantPool: Stage1QuestionConfig["variantPool"] = newVariants.map(
      (v) => {
        const num = Number(v.paramValue);
        const val =
          v.paramValue.trim() !== "" && Number.isFinite(num)
            ? num
            : v.paramValue.trim() || "1";
        return {
          params: { [key]: val },
          answerOption: allowedOptionIds.has(v.answerOption)
            ? v.answerOption
            : "A",
        };
      }
    );

    setCreatingStage1(true);
    const res = await adminFetchJson<{ question: QuestionItem }>(
      `/api/admin/batches/${batchId}/questions`,
      {
        method: "POST",
        body: JSON.stringify({
          stage: newTargetStage,
          title: newTitle.trim(),
          promptTemplate: newPrompt.trim(),
          codeTemplate: newTargetStage === 0 ? "" : newCode,
          language: newTargetStage === 0 ? "general" : newLanguage,
          ...(newTargetStage === 0 ? { pillar: newPillar } : {}),
          points: pts,
          isActive: true,
          options: activeOptions.map((o) => ({
            id: o.id,
            labelTemplate: o.labelTemplate.trim(),
          })),
          variantPool,
        }),
      }
    );
    setCreatingStage1(false);

    if (res.unauthorized) {
      router.replace("/admin/login");
      return;
    }
    if (!res.ok || !res.data) {
      setCreateError(
        res.error ??
          pickText(
            locale,
            "Gagal membuat soal Tahap 1",
            "Failed to create Stage 1 question"
          )
      );
      return;
    }

    setQuestions((prev) => [...prev, res.data!.question]);
    setShowNewStage1(false);
    setNewTitle("");
    setNewPrompt("");
    setNewCode("");
    setNewOptionCount(6);
    setNewOptions(ALL_CHOICE_IDS.map((id) => ({ id, labelTemplate: "" })));
  }

  const hasKnowledgeStage = useMemo(
    () =>
      (batch?.knowledgeDurationSeconds ?? 0) > 0 ||
      questions.some((q) => q.stage === 0),
    [batch?.knowledgeDurationSeconds, questions]
  );

  const visibleQuestions = useMemo(() => {
    if (stageFilter === "all") return questions;
    return questions.filter((q) => q.stage === stageFilter);
  }, [questions, stageFilter]);

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <AdminNav
        batchId={batchId}
        batchTitle={batch?.title}
        batchSubtitle={batch?.subtitle}
        batchStatus={batch?.status}
      />

      <main className="mx-auto max-w-7xl space-y-6 px-5 py-7">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">
              {t("Bank Soal Terparameter", "Parameterized Question Bank")}
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              {t(
                "Atur rentang seed varian, prompt, bobot poin, status aktif, atau tambah soal Pilihan Ganda Kanvas Tahap 1.",
                "Tune variant seed ranges, prompts, point weights, and active flags, or add custom Stage 1 Canvas MC challenges."
              )}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowNewStage1((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded bg-[var(--status-clean)] px-4 py-2 text-xs font-semibold text-[#05130D] hover:opacity-90"
          >
            {showNewStage1 ? (
              <>
                <X className="h-3.5 w-3.5" />
                {t("Tutup Pembuat Soal", "Close Builder")}
              </>
            ) : (
              <>
                <Plus className="h-3.5 w-3.5" />
                {t("Tambah Soal PG Tahap 1", "Add Stage 1 MC Question")}
              </>
            )}
          </button>
        </div>

        {error && (
          <div className="rounded border border-[var(--status-danger)]/40 bg-[var(--status-danger)]/10 px-4 py-3 text-xs text-[#FCA5A5]">
            {error}
          </div>
        )}

        {showNewStage1 && (
          <form
            onSubmit={handleCreateStage1}
            className="rounded-lg border border-[var(--accent-focus)]/40 bg-[var(--bg-surface)] p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                {t(
                  "Tambah Soal Pilihan Ganda (Wawasan / Kanvas Kode)",
                  "New Multiple-Choice Question (Knowledge / Code Canvas)"
                )}
              </h3>
              <span className="font-mono text-[11px] text-[var(--accent-focus)]">
                {newTargetStage === 0 ? "KNOWLEDGE_MC" : "MC_BUG_SPOT"}
              </span>
            </div>

            <div className="grid gap-4 sm:grid-cols-4">
              <div className="space-y-1">
                <label className="block font-mono text-[11px] uppercase text-[var(--text-secondary)]">
                  {t("Babak Target", "Target Stage")}
                </label>
                <select
                  value={newTargetStage}
                  onChange={(e) => setNewTargetStage(Number(e.target.value) as 0 | 1)}
                  className="w-full rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] focus:border-[var(--accent-focus)] focus:outline-none"
                >
                  {hasKnowledgeStage && (
                    <option value={0}>
                      {t("Babak 1 · Wawasan Kerja & RS", "Stage 1 · Knowledge")}
                    </option>
                  )}
                  <option value={1}>
                    {hasKnowledgeStage
                      ? t("Babak 2 · Kanvas Kode", "Stage 2 · Code Canvas")
                      : t("Tahap 1 · Kanvas Kode", "Stage 1 · Code Canvas")}
                  </option>
                </select>
              </div>
              <div className="space-y-1 sm:col-span-1">
                <label className="block font-mono text-[11px] uppercase text-[var(--text-secondary)]">
                  {t("Judul *", "Title *")}
                </label>
                <input
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder={t(
                    "cth. Penjaga Diskon Off-by-one",
                    "e.g. Off-by-one Discount Guard"
                  )}
                  className="w-full rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent-focus)] focus:outline-none"
                />
              </div>
              {newTargetStage === 0 ? (
                <div className="space-y-1">
                  <label className="block font-mono text-[11px] uppercase text-[var(--text-secondary)]">
                    {t("Pilar Topik", "Pillar")}
                  </label>
                  <select
                    value={newPillar}
                    onChange={(e) => setNewPillar(e.target.value)}
                    className="w-full rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] focus:border-[var(--accent-focus)] focus:outline-none"
                  >
                    {Object.entries(KNOWLEDGE_PILLAR_LABELS).map(([key, labels]) => (
                      <option key={key} value={key}>
                        {t(labels.id, labels.en)}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="space-y-1">
                  <label className="block font-mono text-[11px] uppercase text-[var(--text-secondary)]">
                    {t("Bahasa", "Language")}
                  </label>
                  <select
                    value={newLanguage}
                    onChange={(e) =>
                      setNewLanguage(
                        e.target.value as "javascript" | "php" | "html-css"
                      )
                    }
                    className="w-full rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] focus:border-[var(--accent-focus)] focus:outline-none"
                  >
                    <option value="javascript">javascript</option>
                    <option value="php">php</option>
                    <option value="html-css">html-css</option>
                  </select>
                </div>
              )}
              <div className="space-y-1">
                <label className="block font-mono text-[11px] uppercase text-[var(--text-secondary)]">
                  {t("Poin", "Points")}
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="0.5"
                  max="100"
                  value={newPoints}
                  onChange={(e) => setNewPoints(e.target.value)}
                  className="w-full rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] focus:border-[var(--accent-focus)] focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="block font-mono text-[11px] uppercase text-[var(--text-secondary)]">
                {t("Template Pertanyaan *", "Prompt Template *")}
              </label>
              <textarea
                rows={2}
                required
                value={newPrompt}
                onChange={(e) => setNewPrompt(e.target.value)}
                placeholder={t(
                  "Jika threshold bernilai {{threshold}}, nilai apa yang dikembalikan cuplikan kode ini?",
                  "Given threshold {{threshold}}, what value does the snippet return?"
                )}
                className="w-full rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent-focus)] focus:outline-none"
              />
            </div>

            {newTargetStage === 1 && (
              <div className="space-y-1">
                <label className="block font-mono text-[11px] uppercase text-[var(--text-secondary)]">
                  {t("Cuplikan Kanvas Kode *", "Code Canvas Snippet *")}
                </label>
                <textarea
                  rows={4}
                  required
                  value={newCode}
                  onChange={(e) => setNewCode(e.target.value)}
                  placeholder={"function check(n) {\n  return n > {{threshold}} ? 'PASS' : 'FAIL';\n}"}
                  className="w-full rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5 font-mono text-xs text-[var(--text-primary)] focus:border-[var(--accent-focus)] focus:outline-none"
                />
              </div>
            )}

            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-[11px] uppercase text-[var(--text-secondary)]">
                  {t("Jumlah Opsi Jawaban", "Answer Choices")}
                </span>
                <div className="inline-flex rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-0.5 font-mono text-[11px]">
                  {([6, 4] as const).map((cnt) => (
                    <button
                      key={cnt}
                      type="button"
                      onClick={() => {
                        setNewOptionCount(cnt);
                        if (cnt === 4) {
                          setNewVariants((prev) =>
                            prev.map((v) =>
                              FOUR_CHOICE_IDS.includes(v.answerOption)
                                ? v
                                : { ...v, answerOption: "A" }
                            )
                          );
                        }
                      }}
                      className={`rounded px-2.5 py-1 transition-colors ${
                        newOptionCount === cnt
                          ? "bg-[var(--bg-elevated)] text-[var(--accent-focus)]"
                          : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      {cnt === 6
                        ? t("6 Opsi (A–F)", "6 Options (A–F)")
                        : t("4 Opsi (A–D)", "4 Options (A–D)")}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2">
                {newOptions.slice(0, newOptionCount).map((opt, idx) => (
                  <div key={opt.id} className="space-y-1">
                    <label className="block font-mono text-[11px] text-[var(--text-secondary)]">
                      {t("Opsi", "Option")} {opt.id} *
                    </label>
                    <input
                      type="text"
                      required
                      value={opt.labelTemplate}
                      onChange={(e) =>
                        setNewOptions((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? { ...item, labelTemplate: e.target.value }
                              : item
                          )
                        )
                      }
                      placeholder={t(
                        `Template pilihan ${opt.id}`,
                        `Choice ${opt.id} template`
                      )}
                      className="w-full rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent-focus)] focus:outline-none"
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-2 rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/50 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] uppercase text-[var(--text-secondary)]">
                    {t("Kunci Parameter:", "Parameter Key:")}
                  </span>
                  <input
                    type="text"
                    value={newParamKey}
                    onChange={(e) => setNewParamKey(e.target.value)}
                    className="w-36 rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-1 font-mono text-xs text-[var(--text-primary)]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setNewVariants((prev) => [
                      ...prev,
                      { paramValue: "30", answerOption: "A" },
                    ])
                  }
                  className="inline-flex items-center gap-1 rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  <Plus className="h-3 w-3" />
                  {t("Tambah Varian", "Add Variant")}
                </button>
              </div>

              <div className="space-y-2">
                {newVariants.map((variant, idx) => (
                  <div
                    key={idx}
                    className="flex flex-wrap items-center gap-3 text-xs"
                  >
                    <span className="font-mono text-[11px] text-[var(--text-muted)]">
                      V{idx + 1}
                    </span>
                    <input
                      type="text"
                      value={variant.paramValue}
                      onChange={(e) =>
                        setNewVariants((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? { ...item, paramValue: e.target.value }
                              : item
                          )
                        )
                      }
                      placeholder={t("Nilai parameter", "Parameter value")}
                      className="w-36 rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-1 font-mono text-xs text-[var(--text-primary)]"
                    />
                    <select
                      value={variant.answerOption}
                      onChange={(e) =>
                        setNewVariants((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? {
                                  ...item,
                                  answerOption: e.target.value as ChoiceId,
                                }
                              : item
                          )
                        )
                      }
                      className="rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-1 font-mono text-xs text-[var(--status-clean)]"
                    >
                      {ALL_CHOICE_IDS.slice(0, newOptionCount).map((c) => (
                        <option key={c} value={c}>
                          {t("Jawaban:", "Answer:")} {c}
                        </option>
                      ))}
                    </select>
                    {newVariants.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setNewVariants((prev) =>
                            prev.filter((_, i) => i !== idx)
                          )
                        }
                        aria-label={t("Hapus varian", "Remove variant")}
                        className="text-[var(--text-muted)] hover:text-[var(--status-danger)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {createError && (
              <div className="rounded border border-[var(--status-danger)]/40 bg-[var(--status-danger)]/10 px-3 py-2 text-xs text-[#FCA5A5]">
                {createError}
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewStage1(false)}
                className="rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-4 py-2 text-xs text-[var(--text-secondary)]"
              >
                {t("Batal", "Cancel")}
              </button>
              <button
                type="submit"
                disabled={creatingStage1}
                className="rounded bg-[var(--status-clean)] px-4 py-2 text-xs font-semibold text-[#05130D] disabled:opacity-50"
              >
                {creatingStage1
                  ? t("Membuat...", "Creating...")
                  : t("Buat Soal Tahap 1", "Create Stage 1 Question")}
              </button>
            </div>
          </form>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {(hasKnowledgeStage
            ? ([
                ["all", t(`Semua Soal (${questions.length})`, `All Questions (${questions.length})`)],
                [0, t("Babak 1 · Wawasan Kerja & IT RS", "Stage 1 · Workplace & Hospital IT")],
                [1, t("Babak 2 · Kanvas & Logika", "Stage 2 · Canvas & Logic")],
                [2, t("Babak 3 · SQL Live", "Stage 3 · Live SQL")],
                [3, t("Babak 4 · Debug AI & Defense", "Stage 4 · AI Debug & Defense")],
              ] as const)
            : ([
                ["all", t(`Semua Soal (${questions.length})`, `All Questions (${questions.length})`)],
                [1, t("Tahap 1 · Kanvas & Logika", "Stage 1 · Canvas & Logic")],
                [2, t("Tahap 2 · SQL Live", "Stage 2 · Live SQL")],
                [3, t("Tahap 3 · Debug JS & Defense", "Stage 3 · JS Debug & Defense")],
              ] as const)
          ).map(([stageVal, label]) => (
            <button
              key={String(stageVal)}
              type="button"
              onClick={() => setStageFilter(stageVal)}
              className={`rounded border px-3 py-1.5 text-xs font-medium ${
                stageFilter === stageVal
                  ? "border-[var(--accent-focus)]/50 bg-[var(--accent-focus)]/10 text-[var(--accent-focus)]"
                  : "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 text-center font-mono text-xs text-[var(--text-secondary)]">
            {t("Memuat bank soal...", "Loading question bank...")}
          </div>
        ) : (
          <div className="space-y-4">
            {visibleQuestions.map((question) => (
              <QuestionEditorCard
                key={question.id}
                question={question}
                batchId={batchId}
                hasKnowledgeStage={hasKnowledgeStage}
                onUnauthorized={() => router.replace("/admin/login")}
                onSaved={handleQuestionSaved}
              />
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
