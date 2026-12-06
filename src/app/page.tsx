"use client";

import Link from "next/link";
import {
  ArrowRight,
  Briefcase,
  Code2,
  Database,
  ShieldCheck,
  Timer,
} from "lucide-react";
import { LanguageToggle } from "@/components/i18n/LanguageToggle";
import { useLocale } from "@/components/i18n/LocaleProvider";

export default function HomePage() {
  const { t } = useLocale();

  const stages = [
    {
      code: t("BABAK 01", "STAGE 01"),
      title: t("Wawasan Kerja & IT RS", "Workplace & Hospital IT"),
      points: t("Skor 0–100 · 10m", "0–100 Score · 10m"),
      summary: t(
        "20 soal non-koding (6 opsi A–F) di Canvas berwatermark: environment/Git, tech stack & AI, mobile Flutter/RN, safe coding, serta RME & UU PDP.",
        "20 non-coding scenarios (6 options A–F) on a watermarked Canvas: dev/staging workflow, tech stack & AI, Flutter/RN mobile, safe coding, and hospital EMR & PDP Law."
      ),
      icon: Briefcase,
      accent:
        "text-[var(--accent-focus)] border-[var(--accent-focus)]/30 bg-[var(--accent-focus)]/10",
    },
    {
      code: t("BABAK 02", "STAGE 02"),
      title: t("Canvas Fullstack & Audit AI", "Fullstack Canvas & AI Review"),
      points: t("35 poin Teknis", "35 Tech pts"),
      summary: t(
        "7 soal cepat (6 opsi A–F) seputar PHP/JS, HTML/CSS, keamanan web, serta review bug & risiko kode hasil vibe coding.",
        "7 timed questions (6 options A–F) on PHP/JS, HTML/CSS, web security, and AI/vibe-coding bug & safety review."
      ),
      icon: ShieldCheck,
      accent:
        "text-[var(--accent-focus)] border-[var(--accent-focus)]/30 bg-[var(--accent-focus)]/10",
    },
    {
      code: t("BABAK 03", "STAGE 03"),
      title: t("Query SQL Klinik Langsung", "Live Clinic SQL"),
      points: t("30 poin Teknis", "30 Tech pts"),
      summary: t(
        "3 tugas query SQL praktis dari filter dasar hingga JOIN & agregasi yang dijalankan langsung di browser via SQLite WASM.",
        "3 practical SQL queries from basic filtering to JOINs & aggregations executed locally in-browser via SQLite WASM."
      ),
      icon: Database,
      accent:
        "text-[var(--status-clean)] border-[var(--status-clean)]/30 bg-[var(--status-clean)]/10",
    },
    {
      code: t("BABAK 04", "STAGE 04"),
      title: t("Debug Kode AI & Code Defense", "AI Code Debug & Defense"),
      points: t("35 poin Teknis", "35 Tech pts"),
      summary: t(
        "2 perbaikan bug kode hasil AI di Web Worker terisolasi plus verifikasi pemahaman 45 detik (6 opsi A–F).",
        "2 fixes on AI-generated JavaScript bugs in an isolated Web Worker plus 45-second Code Defense (6 options A–F)."
      ),
      icon: Code2,
      accent:
        "text-[var(--status-warn)] border-[var(--status-warn)]/30 bg-[var(--status-warn)]/10",
    },
  ] as const;

  return (
    <main className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col">
      <header className="border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] font-mono text-xs font-semibold text-[var(--accent-focus)]">
              TT
            </span>
            <span className="font-mono text-sm font-semibold tracking-tight text-[var(--text-primary)]">
              THE TRIAL
            </span>
            <span className="hidden sm:inline-block rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-secondary)]">
              {t("DARK ARENA", "DARK ARENA")}
            </span>
          </div>

          <nav className="flex items-center gap-3">
            <LanguageToggle />
            <Link
              href="/admin"
              className="rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--accent-focus)]/50 hover:text-[var(--text-primary)]"
            >
              {t("Konsol Proctor", "Proctor Console")}
            </Link>
            <Link
              href="/join"
              className="inline-flex items-center gap-1.5 rounded bg-[var(--status-clean)] px-3.5 py-1.5 text-xs font-semibold text-[#05130D] transition-opacity hover:opacity-90"
            >
              {t("Masuk Arena", "Enter Arena")}
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </nav>
        </div>
      </header>

      <section className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-6 py-14">
        <div className="max-w-3xl space-y-5">
          <div className="inline-flex items-center gap-2 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1 font-mono text-xs text-[var(--text-secondary)]">
            <Timer className="h-3.5 w-3.5 text-[var(--accent-focus)]" />
            <span>
              {t(
                "SESI OTORITATIF · KUNCI BABAK SATU ARAH · 4 BABAK (10m + 25m)",
                "AUTHORITATIVE SESSION · ONE-WAY STAGE LOCK · 4 STAGES (10m + 25m)"
              )}
            </span>
          </div>

          <h1 className="text-3xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-5xl">
            {t(
              "Seleksi teknis programmer magang yang objektif, cepat, dan teruji.",
              "Objective, practical technical screening for IT programmer interns."
            )}
          </h1>

          <p className="max-w-2xl text-base leading-relaxed text-[var(--text-secondary)]">
            {t(
              "Peserta masuk memakai token akses unik 1 perangkat, cek kesiapan di Lobby, lalu mengerjakan 4 babak berurutan—dimulai dari Wawasan Kerja & IT Rumah Sakit (RME/UU PDP) hingga praktik SQL dan debugging JavaScript langsung di browser.",
              "Candidates enter with a single-use access token, verify readiness in the Lobby, and progress sequentially through four timed stages—from Workplace & Hospital IT (EMR/PDP Law) to live browser SQL and JavaScript debugging."
            )}
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Link
              href="/join"
              className="inline-flex items-center gap-2 rounded bg-[var(--status-clean)] px-5 py-2.5 text-sm font-semibold text-[#05130D] transition-opacity hover:opacity-90"
            >
              {t("Masuk dengan Token Peserta", "Join with Candidate Token")}
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/admin"
              className="inline-flex items-center gap-2 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-5 py-2.5 text-sm font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent-focus)]/60 hover:bg-[var(--bg-elevated)]"
            >
              {t("Buka Konsol Proctor", "Open Proctor Console")}
            </Link>
          </div>
        </div>

        <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {stages.map((stage) => {
            const Icon = stage.icon;
            return (
              <div
                key={stage.code}
                className="flex flex-col justify-between rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 font-mono text-[11px] font-medium ${stage.accent}`}
                    >
                      <Icon className="h-3 w-3" />
                      {stage.code}
                    </span>
                    <span className="font-mono text-xs font-semibold text-[var(--text-primary)]">
                      {stage.points}
                    </span>
                  </div>
                  <h2 className="text-base font-semibold text-[var(--text-primary)]">
                    {stage.title}
                  </h2>
                  <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                    {stage.summary}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <footer className="border-t border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-6 py-4 font-mono text-xs text-[var(--text-muted)]">
          <span>thetrial.okiwinarto.com</span>
          <span>
            {t(
              "WASM Browser + Worker Terisolasi · Tanpa Izin Kamera/Mikrofon",
              "Browser WASM + Isolated Worker · Zero Camera/Mic Permissions"
            )}
          </span>
        </div>
      </footer>
    </main>
  );
}
