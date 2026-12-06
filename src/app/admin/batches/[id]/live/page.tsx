"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Award,
  Clock,
  LockOpen,
  Play,
  PlusCircle,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldOff,
  Square,
  Unlock,
} from "lucide-react";
import { AdminNav } from "@/components/admin/AdminNav";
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

interface LiveBatch {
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

interface LiveKpis {
  total: number;
  notJoined: number;
  lobby: number;
  inProgress: number;
  submitted: number;
  frozen: number;
  cleanCount: number;
  reviewCount: number;
  flaggedCount: number;
  disqualifiedCount: number;
  stageCounts: {
    stage0?: number;
    stage1: number;
    stage2: number;
    stage3: number;
  };
}

interface LiveParticipant {
  id: number;
  name: string;
  email: string;
  affiliation: string;
  status: ParticipantStatus;
  currentStage: number;
  technicalScore: number;
  knowledgeScore?: number;
  trustScore: number;
  disqualifiedReason: string | null;
  startedAt: string | null;
  submittedAt: string | null;
  lastSeenAt: string | null;
  integrityTier: IntegrityTier;
  violationCount: number;
  hasActiveSession: boolean;
}

interface LiveAlert {
  id: number;
  participantId: number;
  participantName: string;
  participantEmail: string;
  eventType: string;
  severity: IntegritySeverity;
  durationMs: number;
  deduction: number;
  metadataJson: Record<string, unknown> | null;
  createdAt: string;
}

interface LiveSnapshot {
  batch: LiveBatch;
  serverNow: string;
  kpis: LiveKpis;
  participants: LiveParticipant[];
  alerts: LiveAlert[];
}

type GridFilter =
  | "all"
  | "not_joined"
  | "lobby"
  | "stage_0"
  | "stage_1"
  | "stage_2"
  | "stage_3"
  | "submitted"
  | "frozen";

const POLL_INTERVAL_MS = 4000;

/**
 * Live Proctor Control Room: 4-second auto-refreshing arena monitor with session lifecycle
 * controls, KPI strip, filterable 100-participant status grid, alert feed, and interventions.
 */
export default function AdminBatchLivePage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { locale, t } = useLocale();
  const localeRef = useRef(locale);

  useEffect(() => {
    localeRef.current = locale;
  }, [locale]);

  const batchId = params.id;

  const [snapshot, setSnapshot] = useState<LiveSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<Date | null>(null);

  const [serverDriftMs, setServerDriftMs] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [gridFilter, setGridFilter] = useState<GridFilter>("all");
  const [flaggedOnly, setFlaggedOnly] = useState(false);
  const [search, setSearch] = useState("");

  const [busyBatchAction, setBusyBatchAction] = useState(false);
  const [confirmEndOpen, setConfirmEndOpen] = useState(false);
  const [busyParticipantId, setBusyParticipantId] = useState<number | null>(
    null
  );

  // Freeze modal state
  const [freezeTarget, setFreezeTarget] = useState<LiveParticipant | null>(
    null
  );
  const [freezeReason, setFreezeReason] = useState("");

  const isMountedRef = useRef(true);

  const applySnapshot = useCallback((data: LiveSnapshot) => {
    setError(null);
    setSnapshot(data);
    const now = Date.now();
    setLastUpdatedAt(new Date(now));
    setNowMs(now);

    const serverMs = new Date(data.serverNow).getTime();
    if (Number.isFinite(serverMs)) {
      setServerDriftMs(serverMs - now);
    }
    setLoading(false);
  }, []);

  const fetchLiveSnapshot = useCallback(async () => {
    const res = await adminFetchJson<LiveSnapshot>(
      `/api/admin/batches/${batchId}/live`
    );

    if (!isMountedRef.current) return;

    if (res.unauthorized) {
      router.replace("/admin/login");
      return;
    }
    if (!res.ok || !res.data) {
      setError(
        res.error ??
          pickText(
            localeRef.current,
            "Gagal mengambil telemetri live",
            "Failed to fetch live telemetry"
          )
      );
      setLoading(false);
      return;
    }

    applySnapshot(res.data);
  }, [applySnapshot, batchId, router]);

  useEffect(() => {
    isMountedRef.current = true;
    let cancelled = false;

    const poll = async () => {
      const res = await adminFetchJson<LiveSnapshot>(
        `/api/admin/batches/${batchId}/live`
      );
      if (cancelled || !isMountedRef.current) return;
      if (res.unauthorized) {
        router.replace("/admin/login");
        return;
      }
      if (!res.ok || !res.data) {
        setError(
          res.error ??
            pickText(
              localeRef.current,
              "Gagal mengambil telemetri live",
              "Failed to fetch live telemetry"
            )
        );
        setLoading(false);
        return;
      }
      applySnapshot(res.data);
    };

    void poll();
    const pollTimer = window.setInterval(() => {
      void poll();
    }, POLL_INTERVAL_MS);

    return () => {
      cancelled = true;
      isMountedRef.current = false;
      window.clearInterval(pollTimer);
    };
  }, [applySnapshot, batchId, router]);

  // 1-second local clock tick for live authoritative countdown
  useEffect(() => {
    const tick = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(tick);
  }, []);

  const remainingSeconds = useMemo(() => {
    const b = snapshot?.batch;
    if (!b) return null;
    if (b.status === "draft" || b.status === "lobby") {
      return b.durationSeconds;
    }
    if (b.status === "ended" || !b.endsAt) {
      return 0;
    }
    const endsAtMs = new Date(b.endsAt).getTime();
    const approxServerNow = nowMs + serverDriftMs;
    return Math.max(0, Math.ceil((endsAtMs - approxServerNow) / 1000));
  }, [snapshot?.batch, nowMs, serverDriftMs]);

  async function executeBatchAction(
    body:
      | { action: "open_lobby" | "start" | "end" }
      | { action: "extend"; minutes: number }
  ) {
    if (busyBatchAction) return;
    setBusyBatchAction(true);
    setError(null);
    setNotice(null);

    const res = await adminFetchJson<{ batch: LiveBatch }>(
      `/api/admin/batches/${batchId}`,
      {
        method: "PATCH",
        body: JSON.stringify(body),
      }
    );

    setBusyBatchAction(false);
    setConfirmEndOpen(false);

    if (res.unauthorized) {
      router.replace("/admin/login");
      return;
    }
    if (!res.ok) {
      setError(
        res.error ??
          pickText(
            localeRef.current,
            "Gagal memperbarui status batch",
            "Failed to update batch status"
          )
      );
      return;
    }

    setNotice(
      body.action === "extend"
        ? pickText(
            localeRef.current,
            `Durasi ujian diperpanjang +${body.minutes} menit.`,
            `Extended trial timer by +${body.minutes} min.`
          )
        : pickText(
            localeRef.current,
            `Status batch berubah menjadi "${res.data?.batch.status ?? body.action}".`,
            `Batch transitioned to "${res.data?.batch.status ?? body.action}".`
          )
    );
    await fetchLiveSnapshot();
  }

  async function executeParticipantAction(
    participantId: number,
    payload: {
      action: "reset_device_lock" | "freeze" | "unfreeze";
      reason?: string;
    }
  ) {
    if (busyParticipantId !== null) return;
    setBusyParticipantId(participantId);
    setError(null);
    setNotice(null);

    const res = await adminFetchJson<{ participant: LiveParticipant }>(
      `/api/admin/participants/${participantId}/action`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    );

    setBusyParticipantId(null);

    if (res.unauthorized) {
      router.replace("/admin/login");
      return;
    }
    if (!res.ok) {
      setError(
        res.error ??
          pickText(
            localeRef.current,
            "Tindakan Proctor pada peserta gagal",
            "Participant intervention failed"
          )
      );
      return;
    }

    setFreezeTarget(null);
    setFreezeReason("");
    setNotice(
      pickText(
        localeRef.current,
        `Tindakan "${payload.action}" dijalankan untuk ${res.data?.participant.name ?? `#${participantId}`}.`,
        `Executed "${payload.action}" for ${res.data?.participant.name ?? `#${participantId}`}.`
      )
    );
    await fetchLiveSnapshot();
  }

  const filteredParticipants = useMemo(() => {
    const list = snapshot?.participants ?? [];
    const q = search.trim().toLowerCase();

    return list.filter((p) => {
      if (flaggedOnly && p.integrityTier === "Clean") return false;

      switch (gridFilter) {
        case "not_joined":
          if (p.status !== "not_joined") return false;
          break;
        case "lobby":
          if (p.status !== "lobby") return false;
          break;
        case "stage_0":
          if (!(p.status === "in_progress" && p.currentStage === 0)) return false;
          break;
        case "stage_1":
          if (!(p.status === "in_progress" && p.currentStage === 1)) return false;
          break;
        case "stage_2":
          if (!(p.status === "in_progress" && p.currentStage === 2)) return false;
          break;
        case "stage_3":
          if (!(p.status === "in_progress" && p.currentStage === 3)) return false;
          break;
        case "submitted":
          if (p.status !== "submitted") return false;
          break;
        case "frozen":
          if (p.status !== "frozen") return false;
          break;
      }

      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.email.toLowerCase().includes(q) ||
        p.affiliation.toLowerCase().includes(q)
      );
    });
  }, [snapshot?.participants, gridFilter, flaggedOnly, search]);

  const batch = snapshot?.batch;
  const hasKnowledgeStage = (batch?.knowledgeDurationSeconds ?? 0) > 0;
  const kpis = snapshot?.kpis;
  const alerts = snapshot?.alerts ?? [];

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <AdminNav
        batchId={batchId}
        batchTitle={batch?.title}
        batchSubtitle={batch?.subtitle}
        batchStatus={batch?.status}
      />

      <main className="mx-auto max-w-7xl space-y-5 px-5 py-6">
        {/* Session Controls Bar */}
        <section className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex items-center gap-2.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2">
                <Clock className="h-4 w-4 text-[var(--accent-focus)]" />
                <div>
                  <div className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                    {t("Timer Otoritatif", "Authoritative Timer")}
                  </div>
                  <div
                    className={`font-mono text-xl font-semibold tabular-nums ${
                      remainingSeconds !== null &&
                      remainingSeconds <= 120 &&
                      batch?.status === "running"
                        ? "text-[var(--status-danger)]"
                        : "text-[var(--text-primary)]"
                    }`}
                  >
                    {formatSecondsClock(remainingSeconds)}
                  </div>
                </div>
              </div>

              <div className="space-y-0.5 text-xs">
                <div className="flex items-center gap-2 font-mono text-[11px] text-[var(--text-secondary)]">
                  <span className="inline-block h-2 w-2 rounded-full bg-[var(--status-clean)]" />
                  <span>{t("AUTO-POLLING 4 dtk", "AUTO-POLLING 4s")}</span>
                  {lastUpdatedAt && (
                    <span className="text-[var(--text-muted)]">
                      · {t("sinkron", "synced")} {formatTimeShort(lastUpdatedAt)}
                    </span>
                  )}
                </div>
                <div className="font-mono text-[11px] text-[var(--text-muted)]">
                  {t("Durasi:", "Duration:")}{" "}
                  {hasKnowledgeStage
                    ? `${Math.round((batch?.knowledgeDurationSeconds ?? 0) / 60)}m + ${Math.round((batch?.durationSeconds ?? 1500) / 60)}m`
                    : `${batch?.durationSeconds ?? 900}${t(" dtk", "s")}`}{" "}
                  ·{" "}
                  {batch?.startedAt
                    ? `${t("Mulai", "Started")} ${formatTimeShort(batch.startedAt)}`
                    : t("Belum dimulai", "Not started yet")}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void fetchLiveSnapshot()}
                className="inline-flex items-center gap-1.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                {t("Sinkronkan", "Sync Now")}
              </button>

              {batch?.status === "draft" && (
                <button
                  type="button"
                  disabled={busyBatchAction}
                  onClick={() => void executeBatchAction({ action: "open_lobby" })}
                  className="inline-flex items-center gap-1.5 rounded border border-[var(--accent-focus)]/50 bg-[var(--accent-focus)]/10 px-3.5 py-2 text-xs font-semibold text-[var(--accent-focus)] hover:opacity-90 disabled:opacity-50"
                >
                  <LockOpen className="h-3.5 w-3.5" />
                  {t("Buka Lobby", "Open Lobby")}
                </button>
              )}

              {(batch?.status === "draft" || batch?.status === "lobby") && (
                <button
                  type="button"
                  disabled={busyBatchAction}
                  onClick={() => void executeBatchAction({ action: "start" })}
                  className="inline-flex items-center gap-1.5 rounded bg-[var(--status-clean)] px-4 py-2 text-xs font-semibold text-[#05130D] hover:opacity-90 disabled:opacity-50"
                >
                  <Play className="h-3.5 w-3.5" />
                  {t("MULAI UJIAN", "START TRIAL")}
                </button>
              )}

              {batch?.status === "running" && (
                <>
                  <button
                    type="button"
                    disabled={busyBatchAction}
                    onClick={() =>
                      void executeBatchAction({ action: "extend", minutes: 1 })
                    }
                    className="inline-flex items-center gap-1 rounded border border-[var(--status-warn)]/40 bg-[var(--status-warn)]/10 px-3 py-2 font-mono text-xs font-semibold text-[var(--status-warn)] hover:opacity-90 disabled:opacity-50"
                  >
                    <PlusCircle className="h-3.5 w-3.5" />
                    {t("+1 mnt", "+1 min")}
                  </button>
                  <button
                    type="button"
                    disabled={busyBatchAction}
                    onClick={() =>
                      void executeBatchAction({ action: "extend", minutes: 2 })
                    }
                    className="inline-flex items-center gap-1 rounded border border-[var(--status-warn)]/40 bg-[var(--status-warn)]/10 px-3 py-2 font-mono text-xs font-semibold text-[var(--status-warn)] hover:opacity-90 disabled:opacity-50"
                  >
                    <PlusCircle className="h-3.5 w-3.5" />
                    {t("+2 mnt", "+2 min")}
                  </button>
                </>
              )}

              {(batch?.status === "lobby" || batch?.status === "running") &&
                (!confirmEndOpen ? (
                  <button
                    type="button"
                    disabled={busyBatchAction}
                    onClick={() => setConfirmEndOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded border border-[var(--status-danger)]/50 bg-[var(--status-danger)]/15 px-3.5 py-2 text-xs font-semibold text-[var(--status-danger)] hover:opacity-90 disabled:opacity-50"
                  >
                    <Square className="h-3.5 w-3.5" />
                    {t("Akhiri Ujian", "End Trial")}
                  </button>
                ) : (
                  <div className="flex items-center gap-1.5 rounded border border-[var(--status-danger)]/60 bg-[var(--bg-canvas)] px-2.5 py-1">
                    <span className="font-mono text-[11px] text-[#FCA5A5]">
                      {t("Akhiri batch sekarang?", "End batch now?")}
                    </span>
                    <button
                      type="button"
                      disabled={busyBatchAction}
                      onClick={() => void executeBatchAction({ action: "end" })}
                      className="rounded bg-[var(--status-danger)] px-2.5 py-1 text-[11px] font-semibold text-white"
                    >
                      {t("Konfirmasi Akhiri", "Confirm End")}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmEndOpen(false)}
                      className="rounded border border-[var(--border-hairline)] px-2 py-1 text-[11px] text-[var(--text-secondary)]"
                    >
                      {t("Batal", "Cancel")}
                    </button>
                  </div>
                ))}

              {batch?.status === "ended" && (
                <Link
                  href={`/admin/batches/${batchId}/results`}
                  className="inline-flex items-center gap-1.5 rounded bg-[var(--accent-focus)] px-4 py-2 text-xs font-semibold text-[#06131A] hover:opacity-90"
                >
                  <Award className="h-3.5 w-3.5" />
                  {t("Lihat Hasil Peringkat", "View Ranked Results")}
                </Link>
              )}
            </div>
          </div>
        </section>

        {error && (
          <div className="rounded border border-[var(--status-danger)]/40 bg-[var(--status-danger)]/10 px-4 py-2.5 text-xs text-[#FCA5A5]">
            {error}
          </div>
        )}

        {notice && (
          <div className="rounded border border-[var(--status-clean)]/40 bg-[var(--status-clean)]/10 px-4 py-2.5 text-xs text-[var(--status-clean)]">
            {notice}
          </div>
        )}

        {/* KPI Strip */}
        {kpis && (
          <section className="grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-6">
            {[
              {
                label: t("Total Peserta", "Roster Total"),
                value: kpis.total,
                sub: `${kpis.notJoined} ${t("belum masuk", "not joined")}`,
                accent: "text-[var(--text-primary)]",
              },
              {
                label: t("Siap di Lobby", "Lobby Ready"),
                value: kpis.lobby,
                sub: t("Menunggu mulai", "Waiting start"),
                accent: "text-[var(--accent-focus)]",
              },
              {
                label: t("Sedang Mengerjakan", "In Progress"),
                value: kpis.inProgress,
                sub: hasKnowledgeStage
                  ? `B1:${kpis.stageCounts.stage0 ?? 0} · B2:${kpis.stageCounts.stage1} · B3:${kpis.stageCounts.stage2} · B4:${kpis.stageCounts.stage3}`
                  : `${t("T", "S")}1:${kpis.stageCounts.stage1} · ${t("T", "S")}2:${kpis.stageCounts.stage2} · ${t("T", "S")}3:${kpis.stageCounts.stage3}`,
                accent: "text-[var(--status-clean)]",
              },
              {
                label: t("Terkirim", "Submitted"),
                value: kpis.submitted,
                sub: t("Selesai", "Completed"),
                accent: "text-[#BAE6FD]",
              },
              {
                label: t("Trust Bersih", "Trust Clean"),
                value: kpis.cleanCount,
                sub: `${kpis.reviewCount} ${t("tinjau", "review")} · ${kpis.flaggedCount} ${t("ditandai", "flagged")}`,
                accent: "text-[var(--status-clean)]",
              },
              {
                label: t("Dibekukan / DQ", "Frozen / DQ"),
                value: kpis.frozen,
                sub: `${kpis.disqualifiedCount} ${t("didiskualifikasi", "disqualified")}`,
                accent:
                  kpis.frozen > 0
                    ? "text-[var(--status-danger)]"
                    : "text-[var(--text-secondary)]",
              },
            ].map((card) => (
              <div
                key={card.label}
                className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3.5"
              >
                <div className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                  {card.label}
                </div>
                <div
                  className={`mt-1 font-mono text-2xl font-semibold tabular-nums ${card.accent}`}
                >
                  {card.value}
                </div>
                <div className="mt-0.5 font-mono text-[11px] text-[var(--text-secondary)]">
                  {card.sub}
                </div>
              </div>
            ))}
          </section>
        )}

        {/* Main 2-column split: Participant Grid + Real-Time Alert Feed */}
        <div className="grid gap-5 lg:grid-cols-3">
          {/* Left 2/3: Filterable 100-Participant Status Grid */}
          <section className="space-y-3 lg:col-span-2">
            <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="relative min-w-[210px] flex-1">
                  <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[var(--text-muted)]" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={t(
                      "Filter peserta berdasarkan nama, email, afiliasi...",
                      "Filter participants by name, email, affiliation..."
                    )}
                    className="w-full rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] py-1.5 pl-8 pr-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-focus)] focus:outline-none"
                  />
                </div>

                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-[11px] text-[var(--text-secondary)]">
                  <input
                    type="checkbox"
                    checked={flaggedOnly}
                    onChange={(e) => setFlaggedOnly(e.target.checked)}
                    className="h-3.5 w-3.5 accent-[var(--status-warn)]"
                  />
                  {t("Hanya Trust Tidak Bersih", "Non-Clean Trust Only")}
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(hasKnowledgeStage
                  ? ([
                      ["all", t("Semua", "All")],
                      ["not_joined", getParticipantStatusLabel("not_joined", locale)],
                      ["lobby", getParticipantStatusLabel("lobby", locale)],
                      ["stage_0", t("Babak 1 (Wawasan)", "Stage 1 (Knowledge)")],
                      ["stage_1", t("Babak 2", "Stage 2")],
                      ["stage_2", t("Babak 3", "Stage 3")],
                      ["stage_3", t("Babak 4", "Stage 4")],
                      ["submitted", getParticipantStatusLabel("submitted", locale)],
                      ["frozen", getParticipantStatusLabel("frozen", locale)],
                    ] as const)
                  : ([
                      ["all", t("Semua", "All")],
                      ["not_joined", getParticipantStatusLabel("not_joined", locale)],
                      ["lobby", getParticipantStatusLabel("lobby", locale)],
                      ["stage_1", t("Tahap 1", "Stage 1")],
                      ["stage_2", t("Tahap 2", "Stage 2")],
                      ["stage_3", t("Tahap 3", "Stage 3")],
                      ["submitted", getParticipantStatusLabel("submitted", locale)],
                      ["frozen", getParticipantStatusLabel("frozen", locale)],
                    ] as const)
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setGridFilter(key)}
                    className={`rounded border px-2.5 py-1 text-[11px] font-medium ${
                      gridFilter === key
                        ? "border-[var(--accent-focus)]/50 bg-[var(--accent-focus)]/10 text-[var(--accent-focus)]"
                        : "border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {loading ? (
              <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 text-center font-mono text-xs text-[var(--text-secondary)]">
                {t(
                  "Menghubungkan ke ruang kontrol live...",
                  "Connecting to live control room..."
                )}
              </div>
            ) : filteredParticipants.length === 0 ? (
              <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 text-center text-xs text-[var(--text-secondary)]">
                {t(
                  "Tidak ada peserta yang sesuai dengan filter saat ini.",
                  "No participants match the selected filter."
                )}
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {filteredParticipants.map((p) => {
                  const statusMeta = PARTICIPANT_STATUS_META[p.status];
                  const tierMeta = INTEGRITY_TIER_META[p.integrityTier];
                  const isBusy = busyParticipantId === p.id;

                  return (
                    <article
                      key={p.id}
                      className={`rounded-lg border p-3.5 space-y-2.5 transition-colors ${
                        p.status === "frozen"
                          ? "border-[var(--status-danger)]/50 bg-[var(--status-danger)]/5"
                          : p.integrityTier === "Flagged"
                            ? "border-[var(--status-warn)]/40 bg-[var(--bg-surface)]"
                            : "border-[var(--border-hairline)] bg-[var(--bg-surface)]"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="truncate text-sm font-semibold text-[var(--text-primary)]">
                            {p.name}
                          </div>
                          <div className="truncate font-mono text-[11px] text-[var(--text-muted)]">
                            {p.email}
                          </div>
                        </div>

                        <span
                          className={`shrink-0 rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${statusMeta.badgeClass}`}
                        >
                          {p.status === "in_progress"
                            ? `${t("BABAK", "STAGE")} ${hasKnowledgeStage ? p.currentStage + 1 : p.currentStage}`
                            : getParticipantStatusLabel(p.status, locale).toUpperCase()}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)]/80 px-2.5 py-1.5 font-mono text-[11px]">
                        <div className="flex items-center gap-2">
                          <span className="text-[var(--text-muted)]">TRUST</span>
                          <span className={`font-semibold ${tierMeta.textClass}`}>
                            {p.trustScore}
                          </span>
                          <span
                            className={`rounded border px-1.5 py-0.2 text-[10px] ${tierMeta.badgeClass}`}
                          >
                            {getIntegrityTierLabel(p.integrityTier, locale)}
                          </span>
                        </div>

                        <div className="flex items-center gap-2.5 text-[var(--text-secondary)]">
                          <span>
                            {t("peringatan:", "alerts:")} {p.violationCount}
                          </span>
                          <span>
                            {hasKnowledgeStage
                              ? `W:${(p.knowledgeScore ?? 0).toFixed(0)} · T:${p.technicalScore.toFixed(0)}`
                              : `${t("poin:", "pts:")} ${p.technicalScore.toFixed(1)}`}
                          </span>
                        </div>
                      </div>

                      {p.disqualifiedReason && (
                        <div className="rounded border border-[var(--status-danger)]/30 bg-[var(--status-danger)]/10 px-2.5 py-1 text-[11px] text-[#FCA5A5]">
                          {p.disqualifiedReason}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                        <span className="font-mono text-[10px] text-[var(--text-muted)]">
                          {p.hasActiveSession
                            ? t("Perangkat Terkunci", "Device Locked")
                            : t("Sesi Bebas", "Session Free")}
                          {p.lastSeenAt
                            ? ` · ${t("aktif", "seen")} ${formatTimeShort(p.lastSeenAt)}`
                            : ""}
                        </span>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isBusy || !p.hasActiveSession}
                            onClick={() =>
                              void executeParticipantAction(p.id, {
                                action: "reset_device_lock",
                              })
                            }
                            title={t(
                              "Izinkan peserta mengikat ulang sesi di browser/perangkat lain",
                              "Allow candidate to re-bind on another browser/device"
                            )}
                            className="inline-flex items-center gap-1 rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2 py-1 text-[11px] text-[var(--text-secondary)] hover:border-[var(--accent-focus)]/50 hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            <Unlock className="h-3 w-3" />
                            {t("Reset Kunci", "Reset Lock")}
                          </button>

                          {p.status === "frozen" ? (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                void executeParticipantAction(p.id, {
                                  action: "unfreeze",
                                })
                              }
                              className="inline-flex items-center gap-1 rounded border border-[var(--status-clean)]/40 bg-[var(--status-clean)]/10 px-2 py-1 text-[11px] font-medium text-[var(--status-clean)] hover:opacity-90 disabled:opacity-40"
                            >
                              {t("Buka Beku", "Unfreeze")}
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => {
                                setFreezeTarget(p);
                                setFreezeReason("");
                              }}
                              className="inline-flex items-center gap-1 rounded border border-[var(--status-danger)]/40 bg-[var(--status-danger)]/10 px-2 py-1 text-[11px] font-medium text-[var(--status-danger)] hover:opacity-90 disabled:opacity-40"
                            >
                              <ShieldOff className="h-3 w-3" />
                              {t("Bekukan / DQ", "Freeze / DQ")}
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* Right 1/3: Real-Time Integrity Alert Feed */}
          <aside className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] flex flex-col max-h-[760px]">
            <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-4 py-3">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-[var(--status-warn)]" />
                <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-primary)]">
                  {t("Log Peringatan Real-Time", "Real-Time Alert Feed")}
                </h2>
              </div>
              <span className="font-mono text-[11px] text-[var(--text-muted)]">
                {t(`${alerts.length} terbaru`, `Latest ${alerts.length}`)}
              </span>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-[var(--border-hairline)]">
              {alerts.length === 0 ? (
                <div className="p-6 text-center text-xs text-[var(--text-secondary)]">
                  {t(
                    "Belum ada peringatan integritas tercatat pada batch ini.",
                    "No integrity alerts recorded for this batch yet."
                  )}
                </div>
              ) : (
                alerts.map((alert) => (
                  <div key={alert.id} className="p-3.5 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-medium text-[var(--text-primary)]">
                        {alert.participantName}
                      </span>
                      <span className="shrink-0 font-mono text-[10px] text-[var(--text-muted)]">
                        {formatTimeShort(alert.createdAt)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <code
                        title={alert.eventType}
                        className="rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--accent-focus)]"
                      >
                        {getIntegrityEventLabel(alert.eventType, locale)}
                      </code>
                      <span
                        className={`rounded border px-1.5 py-0.5 font-mono text-[10px] uppercase ${
                          SEVERITY_BADGE_CLASS[alert.severity]
                        }`}
                      >
                        {alert.severity}
                      </span>
                      <span className="font-mono text-[11px] text-[var(--text-secondary)]">
                        {formatDurationMs(alert.durationMs)}
                      </span>
                      <span className="ml-auto font-mono text-[11px] font-semibold text-[var(--status-danger)]">
                        -{alert.deduction} trust
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </aside>
        </div>
      </main>

      {/* Freeze / Disqualify Modal */}
      {freezeTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
        >
          <div className="w-full max-w-md rounded-lg border border-[var(--status-danger)]/50 bg-[var(--bg-surface)] p-5 space-y-4">
            <div className="flex items-start gap-3">
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-[var(--status-danger)]" />
              <div>
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  {t(
                    `Bekukan / Diskualifikasi ${freezeTarget.name}`,
                    `Freeze / Disqualify ${freezeTarget.name}`
                  )}
                </h3>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  {t(
                    "Langsung mengunci sesi peserta ini dan menandai statusnya sebagai Diskualifikasi. Anda dapat membuka pembekuan nanti jika perlu.",
                    "Immediately locks this candidate's session and marks their status as Disqualified. You can unfreeze later if needed."
                  )}
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block font-mono text-[11px] uppercase text-[var(--text-secondary)]">
                {t(
                  "Alasan Diskualifikasi (opsional)",
                  "Disqualification Reason (optional)"
                )}
              </label>
              <input
                type="text"
                autoFocus
                value={freezeReason}
                onChange={(e) => setFreezeReason(e.target.value)}
                placeholder={t(
                  "cth. Berpindah tab berkali-kali + memicu jebakan salin canary",
                  "e.g. Multiple extended tab switches + canary paste"
                )}
                className="w-full rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--status-danger)] focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setFreezeTarget(null);
                  setFreezeReason("");
                }}
                className="rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3.5 py-1.5 text-xs text-[var(--text-secondary)]"
              >
                {t("Batal", "Cancel")}
              </button>
              <button
                type="button"
                disabled={busyParticipantId === freezeTarget.id}
                onClick={() =>
                  void executeParticipantAction(freezeTarget.id, {
                    action: "freeze",
                    reason: freezeReason.trim() || undefined,
                  })
                }
                className="rounded bg-[var(--status-danger)] px-4 py-1.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
              >
                {t("Konfirmasi Pembekuan", "Confirm Freeze")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
