"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Award,
  CheckCircle2,
  Download,
  Eye,
  Printer,
  Search,
  ShieldAlert,
  X,
  XCircle,
} from "lucide-react";
import { AdminNav } from "@/components/admin/AdminNav";
import {
  CodeReplayPlayer,
  type ReplayQuestionStream,
} from "@/components/admin/CodeReplayPlayer";
import {
  adminFetchJson,
  formatDurationMs,
  formatSecondsClock,
  formatTimeShort,
  INTEGRITY_TIER_META,
  PARTICIPANT_STATUS_META,
  SEVERITY_BADGE_CLASS,
  type BatchStatus,
  type IntegritySeverity,
  type IntegrityTier,
  type ParticipantStatus,
} from "@/components/admin/admin-utils";
import { useLocale } from "@/components/i18n/LocaleProvider";
import {
  getIntegrityEventLabel,
  getIntegrityTierLabel,
  getParticipantStatusLabel,
  pickText,
} from "@/lib/i18n";

interface ResultsBatch {
  id: number;
  slug: string;
  title: string;
  subtitle: string;
  durationSeconds: number;
  knowledgeDurationSeconds?: number;
  status: BatchStatus;
  startedAt: string | null;
  endsAt: string | null;
}

interface LeaderboardRow {
  rank: number;
  id: number;
  name: string;
  email: string;
  affiliation: string;
  status: ParticipantStatus;
  integrityTier: IntegrityTier;
  finalScore?: number;
  knowledgeScore?: number;
  technicalScore: number;
  stage1Score: number;
  stage2Score: number;
  stage3Score: number;
  trustScore: number;
  completionSeconds: number | null;
  disqualifiedReason: string | null;
  startedAt: string | null;
  submittedAt: string | null;
}

interface ReplayDetailResponse {
  participant: {
    id: number;
    batchId: number;
    name: string;
    email: string;
    affiliation: string;
    tokenCode: string;
    variantSeed: number;
    status: ParticipantStatus;
    currentStage: number;
    startedAt: string | null;
    submittedAt: string | null;
    technicalScore: number;
    knowledgeScore?: number;
    stage1Score: number;
    stage2Score: number;
    stage3Score: number;
    trustScore: number;
    disqualifiedReason: string | null;
    integrityTier: IntegrityTier;
  };
  questions: Array<{
    id: number;
    stage: number;
    orderIndex: number;
    type: string;
    title: string;
    codeTemplate: string;
    points: number;
  }>;
  submissions: Array<{
    id: number;
    questionId: number;
    stage: number;
    answerPayloadJson: Record<string, unknown>;
    defenseAnswerJson: Record<string, unknown> | null;
    isCorrect: boolean;
    scoreAwarded: number;
    serverVerifiedAt: string | null;
    submittedAt: string;
  }>;
  integrityEvents: Array<{
    id: number;
    eventType: string;
    severity: IntegritySeverity;
    durationMs: number;
    deduction: number;
    metadataJson: Record<string, unknown> | null;
    createdAt: string;
  }>;
  replays: ReplayQuestionStream[];
}

type DeepDiveTab = "replay" | "submissions" | "integrity";

/**
 * Batch Results Leaderboard (1-100) with "Top 10 Clean" quick filter, CSV export,
 * Print-to-PDF layout, and Candidate Deep-Dive Code Replay drawer.
 */
export default function AdminBatchResultsPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { locale, t } = useLocale();
  const localeRef = useRef(locale);

  useEffect(() => {
    localeRef.current = locale;
  }, [locale]);

  const batchId = params.id;

  const [batch, setBatch] = useState<ResultsBatch | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [top10Clean, setTop10Clean] = useState(false);
  const [sortBy, setSortBy] = useState<"final" | "technical" | "knowledge">("final");
  const [tierFilter, setTierFilter] = useState<"all" | IntegrityTier>("all");
  const [search, setSearch] = useState("");

  const [selectedCandidateId, setSelectedCandidateId] = useState<number | null>(
    null
  );
  const [deepDiveLoading, setDeepDiveLoading] = useState(false);
  const [deepDiveError, setDeepDiveError] = useState<string | null>(null);
  const [deepDive, setDeepDive] = useState<ReplayDetailResponse | null>(null);
  const [deepDiveTab, setDeepDiveTab] = useState<DeepDiveTab>("replay");
  const deepDiveRequestSeqRef = useRef(0);
  const deepDiveAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      deepDiveAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const init = async () => {
      const res = await adminFetchJson<{
        batch: ResultsBatch;
        leaderboard: LeaderboardRow[];
      }>(`/api/admin/batches/${batchId}/results`);
      if (cancelled) return;
      if (res.unauthorized) {
        router.replace("/admin/login");
        return;
      }
      if (!res.ok || !res.data) {
        setError(
          res.error ??
            pickText(
              localeRef.current,
              "Gagal memuat hasil batch",
              "Failed to load batch results"
            )
        );
        setLoading(false);
        return;
      }
      setError(null);
      setBatch(res.data.batch);
      setLeaderboard(res.data.leaderboard);
      setLoading(false);
    };
    void init();
    return () => {
      cancelled = true;
    };
  }, [batchId, router]);

  function closeDeepDive() {
    deepDiveRequestSeqRef.current += 1;
    deepDiveAbortRef.current?.abort();
    deepDiveAbortRef.current = null;
    setSelectedCandidateId(null);
    setDeepDive(null);
    setDeepDiveError(null);
    setDeepDiveLoading(false);
  }

  async function openDeepDive(participantId: number) {
    const requestSeq = deepDiveRequestSeqRef.current + 1;
    deepDiveRequestSeqRef.current = requestSeq;
    deepDiveAbortRef.current?.abort();
    const controller = new AbortController();
    deepDiveAbortRef.current = controller;

    setSelectedCandidateId(participantId);
    setDeepDive(null);
    setDeepDiveError(null);
    setDeepDiveLoading(true);
    setDeepDiveTab("replay");

    try {
      const res = await adminFetchJson<ReplayDetailResponse>(
        `/api/admin/participants/${participantId}/replay`,
        { signal: controller.signal }
      );

      if (
        deepDiveRequestSeqRef.current !== requestSeq ||
        controller.signal.aborted
      ) {
        return;
      }

      setDeepDiveLoading(false);
      if (res.unauthorized) {
        router.replace("/admin/login");
        return;
      }
      if (!res.ok || !res.data) {
        setDeepDiveError(
          res.error ??
            pickText(
              localeRef.current,
              "Gagal memuat data replay peserta",
              "Failed to load candidate replay"
            )
        );
        return;
      }

      setDeepDive(res.data);
    } catch {
      if (
        deepDiveRequestSeqRef.current !== requestSeq ||
        controller.signal.aborted
      ) {
        return;
      }
      setDeepDiveLoading(false);
      setDeepDiveError(
        pickText(
          localeRef.current,
          "Gagal memuat data replay peserta",
          "Failed to load candidate replay"
        )
      );
    }
  }

  const hasKnowledgeStage = (batch?.knowledgeDurationSeconds ?? 0) > 0;

  const displayedRows = useMemo(() => {
    const q = search.trim().toLowerCase();

    let rows = leaderboard.filter((row) => {
      if (top10Clean && row.integrityTier !== "Clean") return false;
      if (!top10Clean && tierFilter !== "all" && row.integrityTier !== tierFilter) {
        return false;
      }
      if (!q) return true;
      return (
        row.name.toLowerCase().includes(q) ||
        row.email.toLowerCase().includes(q) ||
        row.affiliation.toLowerCase().includes(q)
      );
    });

    if (hasKnowledgeStage && sortBy !== "final") {
      rows = [...rows].sort((a, b) => {
        const aFrozen = a.status === "frozen";
        const bFrozen = b.status === "frozen";
        if (aFrozen !== bFrozen) return aFrozen ? 1 : -1;
        if (sortBy === "technical") {
          return (
            b.technicalScore - a.technicalScore ||
            (b.knowledgeScore ?? 0) - (a.knowledgeScore ?? 0) ||
            a.rank - b.rank
          );
        }
        return (
          (b.knowledgeScore ?? 0) - (a.knowledgeScore ?? 0) ||
          b.technicalScore - a.technicalScore ||
          a.rank - b.rank
        );
      });
    }

    if (top10Clean) {
      rows = rows.slice(0, 10);
    }

    return rows;
  }, [leaderboard, top10Clean, tierFilter, search, hasKnowledgeStage, sortBy]);

  const submissionByQuestionId = useMemo(() => {
    const map = new Map<
      number,
      ReplayDetailResponse["submissions"][number]
    >();
    for (const sub of deepDive?.submissions ?? []) {
      map.set(sub.questionId, sub);
    }
    return map;
  }, [deepDive]);

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] print:bg-white print:text-black">
      <AdminNav
        batchId={batchId}
        batchTitle={batch?.title}
        batchSubtitle={batch?.subtitle}
        batchStatus={batch?.status}
      />

      <main className="mx-auto max-w-7xl space-y-5 px-5 py-7 print:max-w-none print:px-0 print:py-2">
        {/* Print-only clean header using batch Title & Subtitle */}
        <div className="hidden border-b border-gray-300 pb-3 print:block">
          <h1 className="text-xl font-bold text-black">
            {batch?.title ?? t(`Hasil Batch #${batchId}`, `Batch #${batchId} Results`)}
          </h1>
          {batch?.subtitle && (
            <p className="text-sm text-gray-700">{batch.subtitle}</p>
          )}
          <div className="mt-1 font-mono text-xs text-gray-600">
            {t("Papan Peringkat", "Ranked Leaderboard")} · {displayedRows.length}{" "}
            {t("peserta ditampilkan", "candidates shown")}
            {top10Clean
              ? t(" (Filter 10 Besar Bersih)", " (Top 10 Clean Filter)")
              : ""}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 print:hidden">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">
              {t("Peringkat Hasil & Code Replay", "Ranked Leaderboard & Code Replay")}
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              {hasKnowledgeStage
                ? t(
                    "Diurutkan default berdasarkan Skor Akhir (70% Teknis + 30% Wawasan), waktu selesai, dan trust score.",
                    "Sorted by weighted Final Score (70% Technical + 30% Knowledge), completion time, and trust score."
                  )
                : t(
                    "Diurutkan berdasarkan status lolos diskualifikasi, skor teknis, waktu selesai, dan trust score.",
                    "Sorted by non-disqualified status, technical score, completion time, and trust score."
                  )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setTop10Clean((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 rounded border px-3.5 py-2 text-xs font-semibold transition-colors ${
                top10Clean
                  ? "border-[var(--status-clean)] bg-[var(--status-clean)] text-[#05130D]"
                  : "border-[var(--status-clean)]/40 bg-[var(--status-clean)]/10 text-[var(--status-clean)] hover:opacity-90"
              }`}
            >
              <Award className="h-3.5 w-3.5" />
              {t("10 Besar Bersih", "Top 10 Clean")}
            </button>

            <a
              href={`/api/admin/batches/${batchId}/results?format=csv`}
              className="inline-flex items-center gap-1.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-focus)]/50"
            >
              <Download className="h-3.5 w-3.5 text-[var(--accent-focus)]" />
              {t("Unduh CSV", "Download CSV")}
            </a>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-focus)]/50"
            >
              <Printer className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
              {t("Cetak / PDF", "Print / PDF")}
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded border border-[var(--status-danger)]/40 bg-[var(--status-danger)]/10 px-4 py-3 text-xs text-[#FCA5A5] print:hidden">
            {error}
          </div>
        )}

        <section className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] print:border-gray-300 print:bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] p-4 print:hidden">
            <div className="relative min-w-[240px] flex-1 max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[var(--text-muted)]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t(
                  "Cari peserta di papan peringkat...",
                  "Search ranked candidates..."
                )}
                className="w-full rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] py-1.5 pl-8 pr-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-focus)] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {hasKnowledgeStage && (
                <div className="mr-2 flex items-center gap-1 rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-0.5 font-mono text-[11px]">
                  {(
                    [
                      ["final", t("Urut: Akhir (70/30)", "Sort: Final (70/30)")],
                      ["technical", t("Teknis", "Technical")],
                      ["knowledge", t("Wawasan", "Knowledge")],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setSortBy(key)}
                      className={`rounded px-2 py-0.5 transition-colors ${
                        sortBy === key
                          ? "bg-[var(--bg-elevated)] text-[var(--accent-focus)]"
                          : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
              {(["all", "Clean", "Review", "Flagged", "Disqualified"] as const).map(
                (tier) => (
                  <button
                    key={tier}
                    type="button"
                    disabled={top10Clean}
                    onClick={() => setTierFilter(tier)}
                    className={`rounded border px-2.5 py-1 text-[11px] font-medium disabled:opacity-40 ${
                      !top10Clean && tierFilter === tier
                        ? "border-[var(--accent-focus)]/50 bg-[var(--accent-focus)]/10 text-[var(--accent-focus)]"
                        : "border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {tier === "all"
                      ? t(`Semua (${leaderboard.length})`, `All (${leaderboard.length})`)
                      : getIntegrityTierLabel(tier, locale)}
                  </button>
                )
              )}
            </div>
          </div>

          {loading ? (
            <div className="p-8 text-center font-mono text-xs text-[var(--text-secondary)]">
              {t("Menghitung papan peringkat...", "Calculating ranked leaderboard...")}
            </div>
          ) : displayedRows.length === 0 ? (
            <div className="p-8 text-center text-xs text-[var(--text-secondary)]">
              {t(
                "Tidak ada peserta yang cocok dengan filter peringkat.",
                "No candidates match the selected leaderboard filters."
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)] font-mono text-[11px] uppercase tracking-wider text-[var(--text-secondary)] print:border-gray-300 print:bg-gray-100 print:text-gray-700">
                    <th className="px-4 py-2.5">{t("Peringkat", "Rank")}</th>
                    <th className="px-4 py-2.5">{t("Peserta", "Candidate")}</th>
                    <th className="px-4 py-2.5">{t("Afiliasi", "Affiliation")}</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5 text-right">
                      {t("T1 / T2 / T3", "S1 / S2 / S3")}
                    </th>
                    {hasKnowledgeStage && (
                      <th className="px-4 py-2.5 text-right">
                        {t("Wawasan", "Knowledge")}
                      </th>
                    )}
                    <th className="px-4 py-2.5 text-right">
                      {t("Skor Teknis", "Tech Score")}
                    </th>
                    {hasKnowledgeStage && (
                      <th className="px-4 py-2.5 text-right">
                        {t("Skor Akhir", "Final Score")}
                      </th>
                    )}
                    <th className="px-4 py-2.5 text-right">{t("Waktu", "Time")}</th>
                    <th className="px-4 py-2.5 text-right">Trust</th>
                    <th className="px-4 py-2.5">{t("Kategori", "Tier")}</th>
                    <th className="px-4 py-2.5 text-right print:hidden">
                      {t("Inspeksi", "Inspect")}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)] print:divide-gray-200">
                  {displayedRows.map((row) => {
                    const statusMeta = PARTICIPANT_STATUS_META[row.status];
                    const tierMeta = INTEGRITY_TIER_META[row.integrityTier];
                    return (
                      <tr
                        key={row.id}
                        className="hover:bg-[var(--bg-elevated)]/40 print:hover:bg-transparent"
                      >
                        <td className="px-4 py-2.5 font-mono font-semibold text-[var(--text-primary)] print:text-black">
                          #{row.rank}
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="font-medium text-[var(--text-primary)] print:text-black">
                            {row.name}
                          </div>
                          <div className="font-mono text-[11px] text-[var(--text-muted)] print:text-gray-600">
                            {row.email}
                          </div>
                        </td>
                        <td className="px-4 py-2.5 text-[var(--text-secondary)] print:text-gray-700">
                          {row.affiliation || "—"}
                        </td>
                        <td className="px-4 py-2.5">
                          <span
                            className={`inline-block rounded border px-2 py-0.5 font-mono text-[10px] font-semibold print:border-gray-400 print:bg-transparent print:text-black ${statusMeta.badgeClass}`}
                          >
                            {getParticipantStatusLabel(row.status, locale)}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-[11px] text-[var(--text-secondary)] print:text-gray-700">
                          {row.stage1Score.toFixed(1)} /{" "}
                          {row.stage2Score.toFixed(1)} /{" "}
                          {row.stage3Score.toFixed(1)}
                        </td>
                        {hasKnowledgeStage && (
                          <td className="px-4 py-2.5 text-right font-mono text-[var(--accent-focus)] print:text-black">
                            {(row.knowledgeScore ?? 0).toFixed(1)}
                          </td>
                        )}
                        <td className="px-4 py-2.5 text-right font-mono font-semibold text-[var(--text-primary)] print:text-black">
                          {row.technicalScore.toFixed(1)}
                        </td>
                        {hasKnowledgeStage && (
                          <td className="px-4 py-2.5 text-right font-mono font-semibold text-[var(--status-clean)] print:text-black">
                            {(row.finalScore ?? row.technicalScore).toFixed(1)}
                          </td>
                        )}
                        <td className="px-4 py-2.5 text-right font-mono text-[var(--text-secondary)] print:text-gray-700">
                          {formatSecondsClock(row.completionSeconds)}
                        </td>
                        <td
                          className={`px-4 py-2.5 text-right font-mono font-semibold print:text-black ${tierMeta.textClass}`}
                        >
                          {row.trustScore}
                        </td>
                        <td className="px-4 py-2.5">
                          <span
                            className={`inline-block rounded border px-2 py-0.5 font-mono text-[10px] font-semibold print:border-gray-400 print:bg-transparent print:text-black ${tierMeta.badgeClass}`}
                          >
                            {getIntegrityTierLabel(row.integrityTier, locale)}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-right print:hidden">
                          <button
                            type="button"
                            onClick={() => void openDeepDive(row.id)}
                            className="inline-flex items-center gap-1 rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 py-1 text-[11px] font-medium text-[var(--accent-focus)] hover:border-[var(--accent-focus)]/50"
                          >
                            <Eye className="h-3 w-3" />
                            {t("Inspeksi", "Deep Dive")}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>

      {/* Candidate Deep-Dive Modal / Drawer */}
      {selectedCandidateId !== null && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex justify-end bg-black/75 print:hidden"
        >
          <div className="flex h-full w-full max-w-4xl flex-col border-l border-[var(--border-hairline)] bg-[var(--bg-surface)]">
            <div className="flex items-start justify-between gap-4 border-b border-[var(--border-hairline)] px-6 py-4">
              {deepDive ? (
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h3 className="text-base font-semibold text-[var(--text-primary)]">
                      {deepDive.participant.name}
                    </h3>
                    <span
                      className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                        INTEGRITY_TIER_META[deepDive.participant.integrityTier]
                          .badgeClass
                      }`}
                    >
                      {getIntegrityTierLabel(deepDive.participant.integrityTier, locale)} · Trust{" "}
                      {deepDive.participant.trustScore}
                    </span>
                    {hasKnowledgeStage ? (
                      <>
                        <span className="rounded border border-[var(--accent-focus)]/40 bg-[var(--accent-focus)]/10 px-2 py-0.5 font-mono text-[11px] text-[var(--accent-focus)]">
                          {t("Wawasan", "Knowledge")}{" "}
                          {(deepDive.participant.knowledgeScore ?? 0).toFixed(1)}
                        </span>
                        <span className="rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-primary)]">
                          {t("Teknis", "Technical")}{" "}
                          {deepDive.participant.technicalScore.toFixed(1)}
                        </span>
                        <span className="rounded border border-[var(--status-clean)]/40 bg-[var(--status-clean)]/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--status-clean)]">
                          {t("Akhir", "Final")}{" "}
                          {(
                            0.7 * deepDive.participant.technicalScore +
                            0.3 * (deepDive.participant.knowledgeScore ?? 0)
                          ).toFixed(1)}
                        </span>
                      </>
                    ) : (
                      <span className="rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-primary)]">
                        {t("Skor", "Score")} {deepDive.participant.technicalScore.toFixed(1)}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-[var(--text-secondary)]">
                    <span>{deepDive.participant.email}</span>
                    {deepDive.participant.affiliation && (
                      <span>· {deepDive.participant.affiliation}</span>
                    )}
                    <span>· token: {deepDive.participant.tokenCode}</span>
                    <span>· seed: {deepDive.participant.variantSeed}</span>
                  </div>
                  {deepDive.participant.disqualifiedReason && (
                    <div className="mt-1 inline-flex items-center gap-1.5 rounded border border-[var(--status-danger)]/40 bg-[var(--status-danger)]/10 px-2.5 py-1 text-xs text-[#FCA5A5]">
                      <ShieldAlert className="h-3.5 w-3.5" />
                      {deepDive.participant.disqualifiedReason}
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-sm font-semibold text-[var(--text-primary)]">
                  {t("Inspeksi Peserta", "Candidate Deep-Dive")} #{selectedCandidateId}
                </div>
              )}

              <button
                type="button"
                onClick={closeDeepDive}
                aria-label={t("Tutup panel inspeksi", "Close deep dive drawer")}
                className="rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {deepDive && (
              <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]/60 px-6 py-2.5">
                {(
                  [
                    ["replay", `Code Replay (${deepDive.replays.length})`],
                    [
                      "submissions",
                      t(
                        `Jawaban & Verifikasi (${deepDive.submissions.length}/${deepDive.questions.length})`,
                        `Answers & Verification (${deepDive.submissions.length}/${deepDive.questions.length})`
                      ),
                    ],
                    [
                      "integrity",
                      t(
                        `Lini Masa Integritas (${deepDive.integrityEvents.length})`,
                        `Integrity Timeline (${deepDive.integrityEvents.length})`
                      ),
                    ],
                  ] as const
                ).map(([tabKey, label]) => (
                  <button
                    key={tabKey}
                    type="button"
                    onClick={() => setDeepDiveTab(tabKey)}
                    className={`rounded border px-3 py-1.5 text-xs font-medium ${
                      deepDiveTab === tabKey
                        ? "border-[var(--accent-focus)]/50 bg-[var(--accent-focus)]/10 text-[var(--accent-focus)]"
                        : "border-transparent text-[var(--text-secondary)] hover:border-[var(--border-hairline)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-6">
              {deepDiveLoading ? (
                <div className="py-12 text-center font-mono text-xs text-[var(--text-secondary)]">
                  {t(
                    "Memuat jawaban, event integritas, dan rekaman Code Replay...",
                    "Loading submissions, integrity events, and replay stream..."
                  )}
                </div>
              ) : deepDiveError ? (
                <div className="rounded border border-[var(--status-danger)]/40 bg-[var(--status-danger)]/10 p-4 text-xs text-[#FCA5A5]">
                  {deepDiveError}
                </div>
              ) : !deepDive ? null : deepDiveTab === "replay" ? (
                <CodeReplayPlayer replays={deepDive.replays} />
              ) : deepDiveTab === "submissions" ? (
                <div className="space-y-4">
                  {deepDive.questions.map((q) => {
                    const sub = submissionByQuestionId.get(q.id);
                    return (
                      <div
                        key={q.id}
                        className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 space-y-2.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2 py-0.5 font-mono text-[10px] text-[var(--text-secondary)]">
                              {hasKnowledgeStage ? t("BABAK", "STAGE") : t("TAHAP", "STAGE")}{" "}
                              {hasKnowledgeStage ? q.stage + 1 : q.stage} · Q{q.orderIndex}
                            </span>
                            <span className="text-sm font-semibold text-[var(--text-primary)]">
                              {q.title}
                            </span>
                          </div>

                          {sub ? (
                            <div className="flex items-center gap-2 font-mono text-xs">
                              {sub.isCorrect ? (
                                <span className="inline-flex items-center gap-1 text-[var(--status-clean)]">
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  {t("Terverifikasi Benar", "Verified Correct")}
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-[var(--status-warn)]">
                                  <XCircle className="h-3.5 w-3.5" />
                                  {t("Sebagian / Salah", "Partial / Incorrect")}
                                </span>
                              )}
                              <span className="rounded bg-[var(--bg-elevated)] px-2 py-0.5 text-[var(--text-primary)]">
                                {sub.scoreAwarded.toFixed(1)} / {q.points}{" "}
                                {t("poin", "pts")}
                              </span>
                            </div>
                          ) : (
                            <span className="font-mono text-xs text-[var(--text-muted)]">
                              {t("Belum dikirim", "Not submitted")}
                            </span>
                          )}
                        </div>

                        {sub && (
                          <div className="space-y-2 text-xs">
                            <div>
                              <div className="mb-1 font-mono text-[10px] uppercase text-[var(--text-muted)]">
                                {t("Payload Jawaban", "Answer Payload")}
                              </div>
                              <pre className="max-h-44 overflow-auto rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2.5 font-mono text-[11px] text-[var(--text-primary)]">
                                {JSON.stringify(sub.answerPayloadJson, null, 2)}
                              </pre>
                            </div>

                            {sub.defenseAnswerJson && (
                              <div>
                                <div className="mb-1 font-mono text-[10px] uppercase text-[var(--text-muted)]">
                                  {t(
                                    "Jawaban Code Defense Tahap 3",
                                    "Stage 3 Code Defense Response"
                                  )}
                                </div>
                                <pre className="overflow-auto rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2.5 font-mono text-[11px] text-[var(--text-primary)]">
                                  {JSON.stringify(sub.defenseAnswerJson, null, 2)}
                                </pre>
                              </div>
                            )}

                            <div className="font-mono text-[10px] text-[var(--text-muted)]">
                              {t("Dikirim:", "Submitted:")}{" "}
                              {formatTimeShort(sub.submittedAt)} ·{" "}
                              {t("Diverifikasi server:", "Server verified:")}{" "}
                              {formatTimeShort(sub.serverVerifiedAt)}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {deepDive.integrityEvents.length === 0 ? (
                    <div className="rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-6 text-center text-xs text-[var(--status-clean)]">
                      {t(
                        "Nol pelanggaran integritas tercatat — sesi bersih.",
                        "Zero integrity violations recorded — clean session."
                      )}
                    </div>
                  ) : (
                    deepDive.integrityEvents.map((ev) => (
                      <div
                        key={ev.id}
                        className="rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5 space-y-1.5 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <code
                              title={ev.eventType}
                              className="rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[11px] text-[var(--accent-focus)]"
                            >
                              {getIntegrityEventLabel(ev.eventType, locale)}
                            </code>
                            <span
                              className={`rounded border px-1.5 py-0.5 font-mono text-[10px] uppercase ${
                                SEVERITY_BADGE_CLASS[ev.severity]
                              }`}
                            >
                              {ev.severity}
                            </span>
                            <span className="font-mono text-[11px] text-[var(--text-secondary)]">
                              {t("durasi:", "duration:")}{" "}
                              {formatDurationMs(ev.durationMs)} ({ev.durationMs}ms)
                            </span>
                          </div>
                          <div className="flex items-center gap-3 font-mono text-[11px]">
                            <span className="font-semibold text-[var(--status-danger)]">
                              -{ev.deduction} trust
                            </span>
                            <span className="text-[var(--text-muted)]">
                              {formatTimeShort(ev.createdAt)}
                            </span>
                          </div>
                        </div>

                        {ev.metadataJson &&
                          Object.keys(ev.metadataJson).length > 0 && (
                            <pre className="overflow-auto rounded bg-[var(--bg-surface)] p-2 font-mono text-[10px] text-[var(--text-secondary)]">
                              {JSON.stringify(ev.metadataJson)}
                            </pre>
                          )}
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
