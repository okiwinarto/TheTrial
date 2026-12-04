"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ArrowLeft, Lock, ShieldAlert } from "lucide-react";
import { LanguageToggle } from "@/components/i18n/LanguageToggle";
import { useLocale } from "@/components/i18n/LocaleProvider";
import { pickText } from "@/lib/i18n";

/**
 * Proctor / Admin authentication screen for entering the Full Dark Arena control console.
 */
export default function AdminLoginPage() {
  const router = useRouter();
  const { locale, t } = useLocale();
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!password.trim() || submitting) return;

    setSubmitting(true);
    setError(null);

    try {
      const response = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });

      const payload = (await response.json().catch(() => null)) as {
        error?: string;
        retryAfterSec?: number;
      } | null;

      if (!response.ok) {
        if (response.status === 429 && payload?.retryAfterSec) {
          setError(
            pickText(
              locale,
              `${payload.error ?? "Terlalu banyak percobaan."} Coba lagi dalam ${payload.retryAfterSec} detik.`,
              `${payload.error ?? "Too many attempts."} Retry in ${payload.retryAfterSec}s.`
            )
          );
        } else {
          setError(
            payload?.error ??
              pickText(
                locale,
                "Kata sandi administrator tidak valid.",
                "Invalid administrator password."
              )
          );
        }
        return;
      }

      router.push("/admin");
      router.refresh();
    } catch {
      setError(
        pickText(
          locale,
          "Gangguan jaringan saat menghubungi layanan autentikasi.",
          "Network error while reaching authentication service."
        )
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen flex-col justify-between bg-[var(--bg-canvas)] px-5 py-8 text-[var(--text-primary)]">
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {t("Beranda Arena", "Arena Home")}
        </Link>
        <div className="flex items-center gap-3">
          <span className="hidden font-mono text-xs text-[var(--text-muted)] sm:inline">
            {t("THE TRIAL · AKSES PROCTOR", "THE TRIAL · PROCTOR ACCESS")}
          </span>
          <LanguageToggle />
        </div>
      </div>

      <div className="mx-auto w-full max-w-md rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-7">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--accent-focus)]">
            <Lock className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-semibold tracking-tight text-[var(--text-primary)]">
              {t("Masuk Konsol Proctor", "Proctor Console Sign-In")}
            </h1>
            <p className="text-xs text-[var(--text-secondary)]">
              {t(
                "Masukkan passphrase administrator untuk mengelola batch dan sesi live.",
                "Enter your administrator passphrase to manage batches and live sessions."
              )}
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="admin-password"
              className="block font-mono text-xs uppercase tracking-wider text-[var(--text-secondary)]"
            >
              {t("Passphrase Admin", "Admin Passphrase")}
            </label>
            <input
              id="admin-password"
              type="password"
              required
              autoFocus
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={t("Masukkan ADMIN_PASSWORD", "Enter ADMIN_PASSWORD")}
              className="w-full rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5 font-mono text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-focus)] focus:outline-none"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded border border-[var(--status-danger)]/40 bg-[var(--status-danger)]/10 px-3 py-2.5 text-xs text-[#FCA5A5]"
            >
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-danger)]" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || !password}
            className="w-full rounded bg-[var(--accent-focus)] px-4 py-2.5 text-sm font-semibold text-[#06131A] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting
              ? t("Memverifikasi...", "Verifying...")
              : t("Masuk Konsol Proctor", "Enter Proctor Console")}
          </button>
        </form>
      </div>

      <div className="mx-auto w-full max-w-5xl text-center font-mono text-[11px] text-[var(--text-muted)]">
        {t(
          "SESI TERENKRIPSI HTTP-ONLY · AUTENTIKASI TERBATAS RATE-LIMIT",
          "HTTP-ONLY SIGNED SESSION · RATE-LIMITED AUTHENTICATION"
        )}
      </div>
    </main>
  );
}
