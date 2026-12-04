"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, Clock, Loader2, ShieldCheck } from "lucide-react";
import { LanguageToggle } from "@/components/i18n/LanguageToggle";
import { useLocale } from "@/components/i18n/LocaleProvider";

interface SubmittedStatusResponse {
  batchStatus: "draft" | "lobby" | "running" | "ended";
  title: string;
  subtitle: string;
  frozen: boolean;
  participant: {
    name: string;
    status: string;
    submittedAt: string | null;
    startedAt: string | null;
  };
}

function formatDuration(
  startedAt: string | null,
  submittedAt: string | null,
  isId: boolean
): string | null {
  if (!startedAt || !submittedAt) return null;
  const diffSec = Math.max(
    0,
    Math.round((Date.parse(submittedAt) - Date.parse(startedAt)) / 1000)
  );
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  return isId
    ? `${mins}m ${String(secs).padStart(2, "0")}d`
    : `${mins}m ${String(secs).padStart(2, "0")}s`;
}

export default function SubmittedPage() {
  const router = useRouter();
  const { locale, t } = useLocale();
  const [data, setData] = useState<SubmittedStatusResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (typeof document !== "undefined" && document.fullscreenElement) {
      void document.exitFullscreen?.().catch(() => undefined);
    }

    let cancelled = false;
    let redirected = false;
    const load = async () => {
      try {
        const res = await fetch("/api/arena/status", { cache: "no-store" });
        if (cancelled) return;
        if (res.status === 401) {
          redirected = true;
          router.replace("/join");
          return;
        }
        if (!res.ok) {
          setLoadError(
            t(
              "Tidak dapat memverifikasi tanda terima pengiriman ujian.",
              "Unable to verify examination submission receipt."
            )
          );
          return;
        }
        const json = (await res.json()) as SubmittedStatusResponse;
        if (cancelled) return;

        if (json.frozen || json.participant.status === "frozen") {
          redirected = true;
          router.replace("/arena");
          return;
        }
        if (json.participant.status === "in_progress") {
          redirected = true;
          router.replace("/arena");
          return;
        }
        if (
          (json.participant.status === "lobby" ||
            json.participant.status === "not_joined") &&
          json.batchStatus !== "ended"
        ) {
          redirected = true;
          router.replace("/lobby");
          return;
        }

        setData(json);
      } catch {
        if (!cancelled) {
          setLoadError(
            t(
              "Gangguan jaringan saat memverifikasi tanda terima pengiriman.",
              "Network error while verifying submission receipt."
            )
          );
        }
      } finally {
        if (!cancelled && !redirected) setLoading(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [router, t]);

  if (loading) {
    return (
      <main className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex items-center justify-center p-6">
        <div className="flex items-center gap-3 font-mono text-sm text-[var(--text-secondary)]">
          <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-focus)]" />
          <span>
            {t(
              "Mengonfirmasi Tanda Terima Ujian...",
              "Confirming Submission Receipt..."
            )}
          </span>
        </div>
      </main>
    );
  }

  if (loadError) {
    return (
      <main className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex items-center justify-center p-6">
        <div className="w-full max-w-md rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h1 className="text-base font-semibold text-[var(--status-danger)]">
              {t("Verifikasi Tidak Tersedia", "Verification Unavailable")}
            </h1>
            <LanguageToggle />
          </div>
          <p className="text-sm text-[var(--text-secondary)]">{loadError}</p>
          <div className="flex items-center gap-2">
            <Link
              href="/join"
              className="rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-4 py-2 text-xs font-medium text-[var(--text-primary)]"
            >
              {t("Kembali ke Halaman Masuk", "Return to Entry")}
            </Link>
          </div>
        </div>
      </main>
    );
  }

  const durationText = formatDuration(
    data?.participant.startedAt ?? null,
    data?.participant.submittedAt ?? null,
    locale === "id"
  );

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
                {data?.title || "THE TRIAL"}
              </div>
              {data?.subtitle && (
                <div className="text-xs text-[var(--text-secondary)]">
                  {data.subtitle}
                </div>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <LanguageToggle />
            <span className="rounded border border-[var(--status-clean)]/40 bg-[var(--status-clean)]/10 px-2.5 py-0.5 font-mono text-xs text-[var(--status-clean)]">
              {t("TANDA TERIMA SAH", "RECEIPT CONFIRMED")}
            </span>
          </div>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center px-6 py-12">
        <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 space-y-5">
          <div className="flex items-center gap-3 text-[var(--status-clean)]">
            <CheckCircle2 className="h-7 w-7 shrink-0" />
            <div>
              <h1 className="text-xl font-semibold text-[var(--text-primary)]">
                {t("Ujian Telah Dikirim", "Examination Submitted")}
              </h1>
              {data?.participant.name && (
                <p className="text-xs text-[var(--text-secondary)]">
                  {t("Peserta:", "Candidate:")} {data.participant.name}
                </p>
              )}
            </div>
          </div>

          <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
            {t(
              "Seluruh jawaban babak, query SQL, perbaikan debugging, dan catatan telemetri Anda telah tersimpan aman di server. Hasil evaluasi ditinjau langsung oleh tim Proctor.",
              "All of your stage responses, SQL queries, debugging fixes, and telemetry records have been securely recorded on the server. Results are reviewed directly by the Proctor panel."
            )}
          </p>

          <div className="rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4 space-y-2 font-mono text-xs">
            <div className="flex items-center justify-between text-[var(--text-secondary)]">
              <span className="inline-flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 text-[var(--accent-focus)]" />
                {t("Waktu Pengiriman", "Submitted At")}
              </span>
              <span className="text-[var(--text-primary)]">
                {data?.participant.submittedAt
                  ? new Date(data.participant.submittedAt).toLocaleString(
                      locale === "id" ? "id-ID" : "en-US"
                    )
                  : t("Tercatat", "Recorded")}
              </span>
            </div>
            {durationText && (
              <div className="flex items-center justify-between text-[var(--text-secondary)]">
                <span>{t("Durasi Pengerjaan", "Completion Time")}</span>
                <span className="text-[var(--text-primary)]">{durationText}</span>
              </div>
            )}
            <div className="flex items-center justify-between text-[var(--text-secondary)]">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-[var(--status-clean)]" />
                {t("Status Sesi", "Session Status")}
              </span>
              <span className="text-[var(--status-clean)]">
                {t("TERKUNCI & TERVERIFIKASI", "LOCKED & VERIFIED")}
              </span>
            </div>
          </div>

          <div className="flex items-center justify-between pt-2">
            <span className="text-xs text-[var(--text-muted)]">
              {t(
                "Anda dapat menutup tab ini atau mengikuti arahan Proctor di Zoom.",
                "You may now close this tab or follow your Proctor's Zoom instructions."
              )}
            </span>
            <Link
              href="/"
              className="rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              {t("Beranda", "Home")}
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
