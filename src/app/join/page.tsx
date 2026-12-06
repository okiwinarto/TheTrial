"use client";

import { Suspense, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  KeyRound,
  Lock,
  MonitorCheck,
  PlayCircle,
  ShieldCheck,
  Video,
} from "lucide-react";
import { LanguageToggle } from "@/components/i18n/LanguageToggle";
import { useLocale } from "@/components/i18n/LocaleProvider";
import { BriefingVideoGate } from "@/components/join/BriefingVideoGate";
import { BRIEFING_EMBED_URL, readBriefingCompleted } from "@/lib/briefing";

interface JoinSuccessPayload {
  participant: {
    id: number;
    name: string;
    status: string;
    currentStage: number;
  };
  batch: {
    id: number;
    title: string;
    subtitle: string;
    status: "draft" | "lobby" | "running" | "ended";
  };
}

interface JoinErrorPayload {
  error?: string;
  reason?: string;
}

function JoinForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { t } = useLocale();
  const [token, setToken] = useState(
    () => searchParams.get("token")?.trim().toUpperCase() ?? ""
  );
  const [briefingHydrated, setBriefingHydrated] = useState(false);
  const [briefingCompleted, setBriefingCompleted] = useState(false);
  const [rewatchOpen, setRewatchOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorReason, setErrorReason] = useState<string | null>(null);

  useEffect(() => {
    const rafId = requestAnimationFrame(() => {
      if (readBriefingCompleted()) {
        setBriefingCompleted(true);
      }
      setBriefingHydrated(true);
    });
    return () => cancelAnimationFrame(rafId);
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!briefingCompleted) {
      setErrorMsg(
        t(
          "Tonton video briefing hingga selesai terlebih dahulu sebelum memasukkan token.",
          "Please watch the briefing video completely before entering your token."
        )
      );
      setErrorReason(null);
      return;
    }

    const trimmed = token.trim();
    if (trimmed.length < 4) {
      setErrorMsg(
        t(
          "Masukkan token akses peserta Anda (minimal 4 karakter).",
          "Enter your candidate access token (at least 4 characters)."
        )
      );
      setErrorReason(null);
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    setErrorReason(null);

    try {
      const res = await fetch("/api/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: trimmed }),
      });

      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as JoinErrorPayload;
        setErrorMsg(
          errBody.error ||
            t(
              "Tidak dapat masuk ke sesi ujian.",
              "Unable to join examination session."
            )
        );
        setErrorReason(errBody.reason ?? null);
        return;
      }

      const data = (await res.json()) as JoinSuccessPayload;
      if (
        data.batch.status === "running" ||
        data.participant.status === "in_progress"
      ) {
        router.replace("/arena");
      } else {
        router.replace("/lobby");
      }
    } catch {
      setErrorMsg(
        t(
          "Gangguan jaringan saat memverifikasi token. Silakan coba lagi.",
          "Network error while verifying token. Please retry."
        )
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col">
      <header className="border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <Link href="/" className="flex items-center gap-3">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] font-mono text-xs font-semibold text-[var(--accent-focus)]">
              TT
            </span>
            <span className="font-mono text-sm font-semibold tracking-tight text-[var(--text-primary)]">
              THE TRIAL
            </span>
          </Link>
          <div className="flex items-center gap-3">
            <span className="hidden sm:inline font-mono text-xs text-[var(--text-muted)]">
              {t("GERBANG PESERTA", "CANDIDATE ENTRY")}
            </span>
            <LanguageToggle />
          </div>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-6 py-10 space-y-5">
        {/* Step 1: Mandatory Briefing Video */}
        <section className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 space-y-4">
          {!briefingHydrated ? (
            <div className="py-8 text-center font-mono text-xs text-[var(--text-secondary)]">
              {t("Memeriksa status briefing...", "Checking briefing status...")}
            </div>
          ) : briefingCompleted ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-[var(--status-clean)]">
                  <CheckCircle2 className="h-5 w-5 shrink-0" />
                  <div>
                    <div className="font-mono text-[11px] uppercase tracking-wider">
                      {t("LANGKAH 1 SELESAI", "STEP 1 COMPLETE")}
                    </div>
                    <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                      {t(
                        "Video Briefing Selesai Ditonton · Akses Token Terbuka",
                        "Briefing Video Completed · Token Entry Unlocked"
                      )}
                    </h2>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setRewatchOpen((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  <PlayCircle className="h-3.5 w-3.5 text-[var(--accent-focus)]" />
                  {rewatchOpen
                    ? t("Sembunyikan Video", "Hide Video")
                    : t("Tonton Ulang", "Watch Again")}
                </button>
              </div>

              {rewatchOpen && (
                <div className="aspect-video w-full overflow-hidden rounded-md border border-[var(--border-hairline)] bg-[#090B0E]">
                  <iframe
                    src={BRIEFING_EMBED_URL}
                    title="Briefing Video The Trial"
                    className="h-full w-full"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                    allowFullScreen
                  />
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="space-y-2">
                <div className="inline-flex items-center gap-1.5 rounded border border-[var(--status-warn)]/40 bg-[var(--status-warn)]/10 px-2.5 py-0.5 font-mono text-[11px] text-[var(--status-warn)]">
                  <Video className="h-3 w-3" />
                  <span>
                    {t("LANGKAH 1 · WAJIB SEBELUM MASUK", "STEP 1 · MANDATORY BEFORE ENTRY")}
                  </span>
                </div>
                <h1 className="text-xl font-semibold text-[var(--text-primary)]">
                  {t(
                    "Tonton Video Briefing & Penjelasan The Trial",
                    "Watch The Trial Briefing & Walkthrough Video"
                  )}
                </h1>
                <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                  {t(
                    "Sebelum mengisi token peserta, tonton penjelasan sistem seleksi The Trial berikut secara penuh dan berurutan (tidak dapat dilompati). Kolom token otomatis terbuka setelah video selesai.",
                    "Before entering your candidate token, watch the walkthrough video below completely and sequentially (seeking ahead is disabled). Token entry unlocks automatically once finished."
                  )}
                </p>
              </div>

              <BriefingVideoGate
                onCompleted={() => {
                  setBriefingCompleted(true);
                  setErrorMsg(null);
                }}
              />
            </div>
          )}
        </section>

        {/* Step 2: Token Entry Form (Locked until briefing completes) */}
        <section
          className={`rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 space-y-6 transition-opacity ${
            briefingCompleted ? "opacity-100" : "opacity-65"
          }`}
        >
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--accent-focus)]">
                <KeyRound className="h-3 w-3" />
                <span>{t("LANGKAH 2 · TOKEN AKSES 1 PERANGKAT", "STEP 2 · SINGLE-DEVICE TOKEN")}</span>
              </div>

              {!briefingCompleted && (
                <span className="inline-flex items-center gap-1 rounded border border-[var(--status-warn)]/40 bg-[var(--status-warn)]/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--status-warn)]">
                  <Lock className="h-3 w-3" />
                  {t("TERKUNCI", "LOCKED")}
                </span>
              )}
            </div>

            <h2 className="text-xl font-semibold text-[var(--text-primary)]">
              {t("Masuk Ruang Tunggu Ujian", "Enter Examination Lobby")}
            </h2>
            <p className="text-sm text-[var(--text-secondary)]">
              {briefingCompleted
                ? t(
                    "Masukkan token akses pribadi dari Proctor. Setelah dipakai, sesi terkunci ke browser ini hingga ujian selesai atau di-reset.",
                    "Enter the personal access token provided by your Proctor. Once claimed, your session is bound to this browser until submitted or reset."
                  )
                : t(
                    "Terkunci — Selesaikan video briefing di atas terlebih dahulu untuk mengaktifkan input token peserta.",
                    "Locked — Finish watching the briefing video above first to enable candidate token entry."
                  )}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="candidate-token"
                className="block font-mono text-xs uppercase tracking-wider text-[var(--text-secondary)]"
              >
                {t("Token Akses", "Access Token")}
              </label>
              <input
                id="candidate-token"
                type="text"
                disabled={!briefingCompleted}
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="TRIAL-XXXX-XXXX"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                className="w-full rounded border border-[var(--border-hairline)] bg-[#090B0E] px-3.5 py-2.5 font-mono text-sm tracking-wider text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-focus)] focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
              />
            </div>

            {errorMsg && (
              <div className="rounded border border-[var(--status-danger)]/40 bg-[var(--status-danger)]/10 p-3.5 space-y-1.5">
                <div className="flex items-start gap-2 text-xs text-[var(--status-danger)]">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
                {errorReason === "device_locked" && (
                  <p className="pl-6 text-[11px] text-[var(--text-secondary)]">
                    {t(
                      "Jika browser Anda mengalami crash, minta Proctor menekan tombol Reset Kunci Perangkat sebelum masuk ulang.",
                      "If your browser crashed, ask the Proctor to click Reset Device Lock before re-entering."
                    )}
                  </p>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={!briefingCompleted || submitting}
              className="flex w-full items-center justify-center gap-2 rounded bg-[var(--status-clean)] px-4 py-2.5 text-sm font-semibold text-[#05130D] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <span>
                {!briefingCompleted
                  ? t("Tonton Video Briefing untuk Membuka Token", "Watch Briefing Video to Unlock")
                  : submitting
                    ? t("Memverifikasi Token...", "Verifying Token...")
                    : t("Verifikasi & Masuk Lobby", "Verify & Enter Lobby")}
              </span>
              {!briefingCompleted ? (
                <Lock className="h-4 w-4" />
              ) : (
                <ArrowRight className="h-4 w-4" />
              )}
            </button>
          </form>

          <div className="border-t border-[var(--border-hairline)] pt-4 space-y-2 text-xs text-[var(--text-muted)]">
            <div className="flex items-center gap-2">
              <MonitorCheck className="h-3.5 w-3.5 text-[var(--status-clean)] shrink-0" />
              <span>
                {t(
                  "Disarankan: Layar desktop/laptop (>= 1024px) & mode Fullscreen.",
                  "Recommended: Desktop viewport (>= 1024px) & Fullscreen mode."
                )}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent-focus)] shrink-0" />
              <span>
                {t(
                  "Tanpa meminta izin kamera/mikrofon browser. Pengawasan langsung tetap di Zoom.",
                  "Zero camera/mic permissions requested. Live proctoring stays on Zoom."
                )}
              </span>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}

export default function JoinPage() {
  return (
    <Suspense fallback={null}>
      <JoinForm />
    </Suspense>
  );
}
