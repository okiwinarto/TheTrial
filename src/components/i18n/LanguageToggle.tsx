"use client";

import { useLocale } from "@/components/i18n/LocaleProvider";

export function LanguageToggle({ className = "" }: { className?: string }) {
  const { locale, setLocale } = useLocale();

  return (
    <div
      role="group"
      aria-label="Bahasa / Language"
      className={`inline-flex items-center rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-0.5 font-mono text-[11px] ${className}`}
    >
      <button
        type="button"
        onClick={() => setLocale("id")}
        aria-pressed={locale === "id"}
        className={`rounded-sm px-2 py-0.5 font-medium transition-colors ${
          locale === "id"
            ? "bg-[var(--accent-focus)]/15 text-[var(--accent-focus)]"
            : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
        }`}
      >
        ID
      </button>
      <button
        type="button"
        onClick={() => setLocale("en")}
        aria-pressed={locale === "en"}
        className={`rounded-sm px-2 py-0.5 font-medium transition-colors ${
          locale === "en"
            ? "bg-[var(--accent-focus)]/15 text-[var(--accent-focus)]"
            : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
        }`}
      >
        EN
      </button>
    </div>
  );
}
