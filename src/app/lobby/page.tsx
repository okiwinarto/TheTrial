"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Expand,
  Loader2,
  Monitor,
  ShieldAlert,
  Timer,
} from "lucide-react";
import { LanguageToggle } from "@/components/i18n/LanguageToggle";
import { useLocale } from "@/components/i18n/LocaleProvider";
import { preloadSqlWasm } from "@/lib/client/sql-browser";

interface ArenaStatusResponse {
  batchStatus: "draft" | "lobby" | "running" | "ended";
  title: string;
  subtitle: string;
  durationSeconds: number;
  knowledgeDurationSeconds?: number;
  frozen: boolean;
  participant: {
    id: number;
    name: string;
    status: string;
    currentStage: number;
    disqualifiedReason: string | null;
  };
}

export default function LobbyPage() {
  const router = useRouter();
  const { t } = useLocale();
  const [statusData, setStatusData] = useState<ArenaStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [wasmState, setWasmState] = useState<"loading" | "ready" | "error">("loading");
  const [isDesktopViewport, setIsDesktopViewport] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [fullscreenSupported, setFullscreenSupported] = useState(true);
  const [fullscreenError, setFullscreenError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void preloadSqlWasm().then((res) => {
      if (!active) return;
      setWasmState(res.ok ? "ready" : "error");
    });

    const checkViewport = () => {
      setIsDesktopViewport(window.innerWidth >= 1024);
    };
    const checkFullscreen = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };

    const rafId = requestAnimationFrame(() => {
      checkViewport();
      checkFullscreen();
      setFullscreenSupported(Boolean(document.documentElement.requestFullscreen));
    });

    window.addEventListener("resize", checkViewport);
    document.addEventListener("fullscreenchange", checkFullscreen);
    return () => {
      active = false;
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", checkViewport);
      document.removeEventListener("fullscreenchange", checkFullscreen);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const pollStatus = async () => {
      try {
        const res = await fetch("/api/arena/status", { cache: "no-store" });
        if (cancelled) return;

        if (res.status === 401) {
          router.replace("/join");
          return;
        }

        if (res.ok) {
          const data = (await res.json()) as ArenaStatusResponse;
          if (cancelled) return;
          setStatusData(data);
          setLoading(false);

          if (data.participant.status === "submitted") {
            router.replace("/submitted");
            return;
          }

          if (data.batchStatus === "running" && !data.frozen) {
            router.replace("/arena");
            return;
          }
        }
      } catch {
        // Keep polling on transient network blips
      } finally {
        if (!cancelled) {
          const jitterMs = 3000 + Math.floor(Math.random() * 1000);
          timer = setTimeout(pollStatus, jitterMs);
        }
      }
    };

    void pollStatus();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [router]);

  const handleEnterFullscreen = async () => {
    setFullscreenError(null);
    try {
      await document.documentElement.requestFullscreen();
      setIsFullscreen(true);
    } catch {
      setFullscreenError(
        t(
          "Permintaan Fullscreen ditolak browser Anda. Anda masih bisa mengaktifkan Fullscreen setelah Arena dibuka.",
          "Fullscreen request was declined by your browser. You can still enter Fullscreen once the Arena opens."
        )
      );
    }
  };

  if (loading) {
    return (
      <main className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex items-center justify-center p-6">
        <div className="flex items-center gap-3 font-mono text-sm text-[var(--text-secondary)]">
          <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-focus)]" />
          <span>{t("Menghubungkan ke Ruang Tunggu...", "Connecting to Waiting Lobby...")}</span>
        </div>
      </main>
    );
  }

  if (statusData?.frozen || statusData?.participant.status === "frozen") {
    return (
      <main className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex items-center justify-center p-6">
        <div className="w-full max-w-lg rounded-md border border-[var(--status-danger)]/50 bg-[var(--bg-surface)] p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 text-[var(--status-danger)]">
              <ShieldAlert className="h-5 w-5" />
              <h1 className="text-lg font-semibold">
                {t("Sesi Dibekukan oleh Proctor", "Session Frozen by Proctor")}
              </h1>
            </div>
            <LanguageToggle />
          </div>
          <p className="text-sm text-[var(--text-secondary)]">
            {statusData.participant.disqualifiedReason ||
              t(
                "Sesi ujian Anda telah dibekukan. Silakan hubungi Proctor di Zoom.",
                "Your examination session has been frozen. Please contact your Proctor on Zoom."
              )}
          </p>
        </div>
      </main>
    );
  }

  const techMinutes = Math.round((statusData?.durationSeconds ?? 1500) / 60);
  const knowledgeSeconds = statusData?.knowledgeDurationSeconds ?? 0;
  const hasKnowledgeStage = knowledgeSeconds > 0;
  const knowledgeMinutes = Math.round(knowledgeSeconds / 60);

  return (
    <main className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col">
      <header className="border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4 gap-3">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] font-mono text-xs font-semibold text-[var(--accent-focus)]">
              TT
            </span>
            <div>
              <div className="text-sm font-semibold text-[var(--text-primary)]">
                {statusData?.title || t("Ruang Tunggu Ujian", "Examination Lobby")}
              </div>
              {statusData?.subtitle && (
                <div className="text-xs text-[var(--text-secondary)]">
                  {statusData.subtitle}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <LanguageToggle />
            <div className="flex items-center gap-2 rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-1 font-mono text-xs text-[var(--text-secondary)]">
              <span className="h-2 w-2 rounded-full bg-[var(--status-warn)]" />
              <span>
                {statusData?.batchStatus === "ended"
                  ? t("SESI SELESAI", "BATCH ENDED")
                  : t("MENUNGGU PROCTOR", "WAITING FOR PROCTOR")}
              </span>
            </div>
          </div>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-6 py-10 space-y-5">
        <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border-hairline)] pb-4">
            <div className="space-y-1">
              <div className="font-mono text-xs uppercase tracking-wider text-[var(--accent-focus)]">
                {t("RUANG KESIAPAN PESERTA", "CANDIDATE READY ROOM")}
              </div>
              <h1 className="text-xl font-semibold text-[var(--text-primary)]">
                {t("Selamat datang,", "Welcome,")} {statusData?.participant.name}
              </h1>
              <p className="text-sm text-[var(--text-secondary)]">
                {statusData?.batchStatus === "ended"
                  ? t(
                      "Batch ujian ini telah berakhir.",
                      "This examination batch has ended."
                    )
                  : t(
                      "Tetap fokus di tab ini. Arena akan terbuka otomatis begitu Proctor memulai sesi ujian.",
                      "Keep this tab focused. The Arena will open automatically as soon as the Proctor starts the batch."
                    )}
              </p>
            </div>

            <div className="flex items-center gap-2 rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 font-mono text-xs text-[var(--text-primary)]">
              <Timer className="h-4 w-4 text-[var(--accent-focus)]" />
              <span>
                {hasKnowledgeStage
                  ? `${knowledgeMinutes}m + ${techMinutes}m ${t("UJIAN", "EXAM")}`
                  : `${techMinutes}:00 ${t("UJIAN", "EXAM")}`}
              </span>
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="font-mono text-xs uppercase tracking-wider text-[var(--text-muted)]">
              {t("Pemeriksaan Kesiapan Pra-Ujian", "Pre-Flight Readiness Checks")}
            </div>

            <div className="flex items-center justify-between rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-4 py-3 text-xs">
              <div className="flex items-center gap-2.5">
                <Database className="h-4 w-4 text-[var(--accent-focus)]" />
                <div>
                  <div className="font-medium text-[var(--text-primary)]">
                    {t("Mesin SQLite WASM di Browser", "In-Browser SQLite WASM Runtime")}
                  </div>
                  <div className="text-[var(--text-muted)]">
                    {t(
                      "Dimuat diam-diam di awal untuk query instan Babak 2 tanpa jeda server",
                      "Preloaded silently for Stage 2 zero-latency queries"
                    )}
                  </div>
                </div>
              </div>
              {wasmState === "ready" ? (
                <span className="inline-flex items-center gap-1 font-mono text-[var(--status-clean)]">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {t("SIAP", "READY")}
                </span>
              ) : wasmState === "loading" ? (
                <span className="inline-flex items-center gap-1 font-mono text-[var(--text-secondary)]">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  {t("MEMUAT", "WARMING")}
                </span>
              ) : (
                <span className="font-mono text-[var(--status-warn)]">
                  {t("MUAT ULANG DI ARENA", "RETRY ON ENTRY")}
                </span>
              )}
            </div>

            <div className="flex items-center justify-between rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-4 py-3 text-xs">
              <div className="flex items-center gap-2.5">
                <Monitor className="h-4 w-4 text-[var(--accent-focus)]" />
                <div>
                  <div className="font-medium text-[var(--text-primary)]">
                    {t("Layar Desktop (>= 1024px)", "Desktop Viewport (>= 1024px)")}
                  </div>
                  <div className="text-[var(--text-muted)]">
                    {isDesktopViewport
                      ? t(
                          "Lebar layar desktop terverifikasi.",
                          "Desktop screen width verified."
                        )
                      : t(
                          "Lebar layar kurang dari 1024px; perlebar jendela browser agar tampilan SQL & kode optimal.",
                          "Viewport is narrower than 1024px; expand your browser window for optimal SQL & code layout."
                        )}
                  </div>
                </div>
              </div>
              {isDesktopViewport ? (
                <span className="inline-flex items-center gap-1 font-mono text-[var(--status-clean)]">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {t("TERVERIFIKASI", "VERIFIED")}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 font-mono text-[var(--status-warn)]">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  {t("SEMPIT", "NARROW")}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-4 py-3 text-xs">
              <div className="flex items-center gap-2.5">
                <Expand className="h-4 w-4 text-[var(--accent-focus)]" />
                <div>
                  <div className="font-medium text-[var(--text-primary)]">
                    {t("Pemeriksaan Mode Fullscreen", "Fullscreen Mode Check")}
                  </div>
                  <div className="text-[var(--text-muted)]">
                    {isFullscreen
                      ? t("Mode Fullscreen aktif.", "Fullscreen active.")
                      : fullscreenSupported
                        ? t(
                            "Disarankan sebelum ujian dimulai agar tidak keluar fokus secara tidak sengaja.",
                            "Recommended before exam start to prevent accidental focus exits."
                          )
                        : t(
                            "API Fullscreen tidak tersedia di browser ini; mode jendela standar dipakai.",
                            "Fullscreen API unavailable in this browser; standard window fallback applies."
                          )}
                  </div>
                </div>
              </div>

              {isFullscreen ? (
                <span className="inline-flex items-center gap-1 font-mono text-[var(--status-clean)]">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {t("AKTIF", "ACTIVE")}
                </span>
              ) : fullscreenSupported ? (
                <button
                  type="button"
                  onClick={() => void handleEnterFullscreen()}
                  className="rounded border border-[var(--accent-focus)]/50 bg-[var(--accent-focus)]/10 px-3 py-1 font-mono text-[11px] font-medium text-[var(--accent-focus)] hover:bg-[var(--accent-focus)]/20"
                >
                  {t("Aktifkan Fullscreen", "Enter Fullscreen")}
                </button>
              ) : (
                <span className="font-mono text-[var(--text-muted)]">FALLBACK</span>
              )}
            </div>

            {fullscreenError && (
              <p className="text-xs text-[var(--status-warn)]">{fullscreenError}</p>
            )}
          </div>

          <div className="rounded border border-[var(--border-hairline)] bg-[#090B0E] p-4 text-xs text-[var(--text-secondary)] space-y-1.5">
            <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-primary)]">
              {t("Aturan Ujian & Pengawasan Zoom", "Exam Rules & Zoom Proctoring")}
            </div>
            <ul className="list-disc pl-4 space-y-1">
              <li>
                {hasKnowledgeStage
                  ? t(
                      "Babak terkunci satu arah (Babak 1 Wawasan 10m -> Babak 2 Kanvas -> Babak 3 SQL -> Babak 4 Debug AI).",
                      "Stages lock monotonically (Stage 1 Knowledge -> Stage 2 Canvas -> Stage 3 SQL -> Stage 4 AI Debug)."
                    )
                  : t(
                      "Babak terkunci satu arah (Babak 1 -> Babak 2 -> Babak 3).",
                      "Stages lock monotonically (Stage 1 -> Stage 2 -> Stage 3)."
                    )}
              </li>
              <li>
                {t(
                  "Copy, paste, drop teks, klik kanan, dan pintasan DevTools dipantau serta diblokir.",
                  "Copy, paste, drop, context menu, and DevTools shortcuts are monitored and blocked."
                )}
              </li>
              <li>
                {t(
                  "Popup Zoom/OS singkat (< 3 detik) mendapat toleransi minimal; pindah tab yang lama mengurangi Trust Score.",
                  "Brief OS/Zoom popups (< 3s) receive minimal tolerance penalties; prolonged tab switches reduce Trust Score."
                )}
              </li>
              <li>
                {t(
                  "Aplikasi web tidak meminta izin kamera atau mikrofon (tetap nyalakan kamera & mic di Zoom).",
                  "No browser camera or microphone permissions are required."
                )}
              </li>
            </ul>
          </div>
        </div>
      </div>
    </main>
  );
}
