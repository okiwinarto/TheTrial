"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ArrowLeft, Lock, ShieldAlert } from "lucide-react";

/**
 * Proctor / Admin authentication screen for entering the Full Dark Arena control console.
 */
export default function AdminLoginPage() {
  const router = useRouter();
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
            `${payload.error ?? "Too many attempts."} Retry in ${payload.retryAfterSec}s.`
          );
        } else {
          setError(payload?.error ?? "Invalid administrator password.");
        }
        return;
      }

      router.push("/admin");
      router.refresh();
    } catch {
      setError("Network error while reaching authentication service.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen flex-col justify-between bg-[var(--bg-canvas)] px-5 py-8 text-[var(--text-primary)]">
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Arena Home
        </Link>
        <span className="font-mono text-xs text-[var(--text-muted)]">
          THE TRIAL · PROCTOR ACCESS
        </span>
      </div>

      <div className="mx-auto w-full max-w-md rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-7">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--accent-focus)]">
            <Lock className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-semibold tracking-tight text-[var(--text-primary)]">
              Proctor Console Sign-In
            </h1>
            <p className="text-xs text-[var(--text-secondary)]">
              Enter your administrator passphrase to manage batches and live sessions.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="admin-password"
              className="block font-mono text-xs uppercase tracking-wider text-[var(--text-secondary)]"
            >
              Admin Passphrase
            </label>
            <input
              id="admin-password"
              type="password"
              required
              autoFocus
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter ADMIN_PASSWORD"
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
            {submitting ? "Verifying..." : "Enter Proctor Console"}
          </button>
        </form>
      </div>

      <div className="mx-auto w-full max-w-5xl text-center font-mono text-[11px] text-[var(--text-muted)]">
        HTTP-ONLY SIGNED SESSION · RATE-LIMITED AUTHENTICATION
      </div>
    </main>
  );
}
