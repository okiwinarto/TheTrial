"use client";

import Link from "next/link";
import { ArrowRight, Code2, Database, ShieldCheck, Timer } from "lucide-react";
import { LanguageToggle } from "@/components/i18n/LanguageToggle";
import { useLocale } from "@/components/i18n/LocaleProvider";

export default function HomePage() {
  const { t } = useLocale();

  const stages = [
    {
      code: t("BABAK 01", "STAGE 01"),
      title: t("Canvas & Logika Kode", "Canvas & Logic"),
      points: t("25 poin", "25 pts"),
      summary: t(
        "5 soal cepat membaca & menganalisis kode JavaScript, PHP, HTML/CSS, dan logika algoritma.",
        "5 timed questions across JavaScript, PHP, HTML/CSS, and algorithmic reasoning."
      ),
      icon: ShieldCheck,
      accent:
        "text-[var(--accent-focus)] border-[var(--accent-focus)]/30 bg-[var(--accent-focus)]/10",
    },
    {
      code: t("BABAK 02", "STAGE 02"),
      title: t("Query SQL Klinik Langsung", "Live Clinic SQL"),
      points: t("35 poin", "35 pts"),
      summary: t(
        "2 tugas query SQL operasional yang dieksekusi langsung di browser menggunakan SQLite WASM.",
        "2 operational SQL queries executed locally in-browser via SQLite WASM."
      ),
      icon: Database,
      accent:
        "text-[var(--status-clean)] border-[var(--status-clean)]/30 bg-[var(--status-clean)]/10",
    },
    {
      code: t("BABAK 03", "STAGE 03"),
      title: t("Debugging Web & Code Defense", "Web Debugging & Defense"),
      points: t("40 poin", "40 pts"),
      summary: t(
        "2 perbaikan bug logika JavaScript di Web Worker terisolasi plus verifikasi pemahaman 45 detik.",
        "2 pure-logic JavaScript fixes in an isolated Web Worker plus 45-second Code Defense."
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
              {t("ARENA 900 DETIK", "900s ARENA")}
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
                "SESI OTORITATIF 15:00 · KUNCI BABAK SATU ARAH · 100 POIN",
                "15:00 AUTHORITATIVE SESSION · ONE-WAY STAGE LOCK · 100 PTS"
              )}
            </span>
          </div>

          <h1 className="text-3xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-5xl">
            {t(
              "Seleksi teknis 15 menit yang fokus, objektif, dan bebas ribet.",
              "Focused 15-minute technical screening without workspace friction."
            )}
          </h1>

          <p className="max-w-2xl text-base leading-relaxed text-[var(--text-secondary)]">
            {t(
              "Peserta masuk memakai token akses unik 1 perangkat, cek kesiapan di Lobby, lalu mengerjakan 3 babak berurutan—dengan eksekusi SQL dan pengujian JavaScript langsung di browser.",
              "Candidates enter with a single-use access token, verify readiness in the Lobby, and progress sequentially through three timed stages—running SQL and JavaScript checks directly in the browser."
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

        <div className="mt-12 grid gap-4 md:grid-cols-3">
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
