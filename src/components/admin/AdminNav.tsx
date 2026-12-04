"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import {
  Activity,
  Award,
  FileCode2,
  Layers,
  LogOut,
  Users,
} from "lucide-react";
import {
  BATCH_STATUS_META,
  type BatchStatus,
} from "@/components/admin/admin-utils";
import { LanguageToggle } from "@/components/i18n/LanguageToggle";
import { useLocale } from "@/components/i18n/LocaleProvider";
import { getBatchStatusLabel } from "@/lib/i18n";

export interface AdminNavProps {
  batchId?: number | string;
  batchTitle?: string;
  batchSubtitle?: string;
  batchStatus?: BatchStatus;
}

/**
 * Shared Proctor/Admin header and batch sub-navigation bar in the Full Dark Arena aesthetic.
 */
export function AdminNav({
  batchId,
  batchTitle,
  batchSubtitle,
  batchStatus,
}: AdminNavProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { locale, t } = useLocale();
  const [loggingOut, setLoggingOut] = useState(false);

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await fetch("/api/admin/logout", { method: "POST" });
    } finally {
      router.push("/admin/login");
      router.refresh();
    }
  }

  const batchNavItems =
    batchId !== undefined
      ? [
          {
            href: `/admin/batches/${batchId}/participants`,
            label: t("Peserta", "Participants"),
            icon: Users,
          },
          {
            href: `/admin/batches/${batchId}/questions`,
            label: t("Soal Ujian", "Questions"),
            icon: FileCode2,
          },
          {
            href: `/admin/batches/${batchId}/live`,
            label: t("Ruang Kontrol Live", "Live Control Room"),
            icon: Activity,
          },
          {
            href: `/admin/batches/${batchId}/results`,
            label: t("Hasil & Replay", "Results & Replay"),
            icon: Award,
          },
        ]
      : [];

  const statusMeta = batchStatus ? BATCH_STATUS_META[batchStatus] : null;

  return (
    <header className="border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] print:hidden">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-5 py-3.5">
        <div className="flex items-center gap-3">
          <Link
            href="/admin"
            className="flex items-center gap-2.5 text-[var(--text-primary)] hover:opacity-90"
          >
            <span className="inline-flex h-7 w-7 items-center justify-center rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] font-mono text-xs font-semibold text-[var(--accent-focus)]">
              TT
            </span>
            <span className="font-mono text-sm font-semibold tracking-tight">
              THE TRIAL
            </span>
          </Link>
          <span className="rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2 py-0.5 font-mono text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
            {t("Konsol Proctor", "Proctor Console")}
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          <LanguageToggle />
          <Link
            href="/admin"
            className={`inline-flex items-center gap-1.5 rounded border px-3 py-1.5 text-xs font-medium transition-colors ${
              pathname === "/admin"
                ? "border-[var(--accent-focus)]/50 bg-[var(--accent-focus)]/10 text-[var(--accent-focus)]"
                : "border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            {t("Daftar Batch", "Batches")}
          </Link>

          <button
            type="button"
            onClick={handleLogout}
            disabled={loggingOut}
            className="inline-flex items-center gap-1.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--status-danger)]/50 hover:text-[var(--status-danger)] disabled:opacity-50"
          >
            <LogOut className="h-3.5 w-3.5" />
            {loggingOut
              ? t("Keluar...", "Signing out...")
              : t("Keluar", "Sign Out")}
          </button>
        </div>
      </div>

      {batchId !== undefined && (
        <div className="border-t border-[var(--border-hairline)] bg-[var(--bg-canvas)]/60">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-5 py-2.5">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="font-mono text-xs text-[var(--text-muted)]">
                  BATCH #{batchId}
                </span>
                {batchTitle && (
                  <h1 className="truncate text-sm font-semibold text-[var(--text-primary)]">
                    {batchTitle}
                  </h1>
                )}
                {statusMeta && batchStatus && (
                  <span
                    className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold tracking-wider ${statusMeta.badgeClass}`}
                  >
                    {getBatchStatusLabel(batchStatus, locale)}
                  </span>
                )}
              </div>
              {batchSubtitle && (
                <p className="truncate text-xs text-[var(--text-secondary)]">
                  {batchSubtitle}
                </p>
              )}
            </div>

            <nav
              aria-label={t("Bagian batch", "Batch sections")}
              className="flex flex-wrap items-center gap-1.5"
            >
              {batchNavItems.map((item) => {
                const Icon = item.icon;
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`inline-flex items-center gap-1.5 rounded border px-3 py-1.5 text-xs font-medium transition-colors ${
                      active
                        ? "border-[var(--accent-focus)]/50 bg-[var(--accent-focus)]/10 text-[var(--accent-focus)]"
                        : "border-transparent bg-transparent text-[var(--text-secondary)] hover:border-[var(--border-hairline)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>
        </div>
      )}
    </header>
  );
}
