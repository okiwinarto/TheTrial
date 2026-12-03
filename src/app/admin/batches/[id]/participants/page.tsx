"use client";

import { useParams, useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import {
  Check,
  Copy,
  Download,
  Lock,
  Search,
  Upload,
  UserPlus,
} from "lucide-react";
import { AdminNav } from "@/components/admin/AdminNav";
import {
  adminFetchJson,
  PARTICIPANT_STATUS_META,
  type BatchStatus,
  type ParticipantStatus,
} from "@/components/admin/admin-utils";

interface BatchInfo {
  id: number;
  title: string;
  subtitle: string;
  status: BatchStatus;
}

interface ParticipantItem {
  id: number;
  name: string;
  email: string;
  affiliation: string;
  tokenCode: string;
  status: ParticipantStatus;
  currentStage: number;
  technicalScore: number;
  trustScore: number;
  disqualifiedReason: string | null;
  startedAt: string | null;
  submittedAt: string | null;
  lastSeenAt: string | null;
  hasActiveSession: boolean;
}

interface ImportResult {
  createdCount: number;
  skippedCount: number;
  skipped: Array<{ line: number; reason: string }>;
}

/**
 * Batch Participants & Token Provisioning screen: supports bulk CSV/text import,
 * single-candidate add, unique token copying, and formula-safe CSV export.
 */
export default function AdminBatchParticipantsPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const batchId = params.id;

  const [batch, setBatch] = useState<BatchInfo | null>(null);
  const [participants, setParticipants] = useState<ParticipantItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [importMode, setImportMode] = useState<"csv" | "single">("csv");
  const [csvText, setCsvText] = useState("");
  const [singleName, setSingleName] = useState("");
  const [singleEmail, setSingleEmail] = useState("");
  const [singleAffiliation, setSingleAffiliation] = useState("");
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | ParticipantStatus>("all");
  const [copiedId, setCopiedId] = useState<number | null>(null);

  const loadParticipants = useCallback(async () => {
    const res = await adminFetchJson<{
      batch: BatchInfo;
      participants: ParticipantItem[];
    }>(`/api/admin/batches/${batchId}/participants`);

    if (res.unauthorized) {
      router.replace("/admin/login");
      return;
    }
    if (!res.ok || !res.data) {
      setError(res.error ?? "Failed to load participants");
      setLoading(false);
      return;
    }

    setError(null);
    setBatch(res.data.batch);
    setParticipants(res.data.participants);
    setLoading(false);
  }, [batchId, router]);

  useEffect(() => {
    let cancelled = false;
    const init = async () => {
      const res = await adminFetchJson<{
        batch: BatchInfo;
        participants: ParticipantItem[];
      }>(`/api/admin/batches/${batchId}/participants`);
      if (cancelled) return;
      if (res.unauthorized) {
        router.replace("/admin/login");
        return;
      }
      if (!res.ok || !res.data) {
        setError(res.error ?? "Failed to load participants");
        setLoading(false);
        return;
      }
      setError(null);
      setBatch(res.data.batch);
      setParticipants(res.data.participants);
      setLoading(false);
    };
    void init();
    return () => {
      cancelled = true;
    };
  }, [batchId, router]);

  async function handleFileUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setCsvText(text);
    setImportMode("csv");
    e.target.value = "";
  }

  async function handleBulkImport(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!csvText.trim() || importing) return;

    setImporting(true);
    setError(null);
    setImportResult(null);

    const res = await adminFetchJson<ImportResult>(
      `/api/admin/batches/${batchId}/participants`,
      {
        method: "POST",
        body: JSON.stringify({ csvText }),
      }
    );

    setImporting(false);
    if (res.unauthorized) {
      router.replace("/admin/login");
      return;
    }
    if (!res.ok || !res.data) {
      setError(res.error ?? "Failed to import participants");
      return;
    }

    setImportResult(res.data);
    if (res.data.createdCount > 0) {
      setCsvText("");
    }
    await loadParticipants();
  }

  async function handleSingleAdd(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!singleName.trim() || !singleEmail.trim() || importing) return;

    setImporting(true);
    setError(null);
    setImportResult(null);

    const res = await adminFetchJson<ImportResult>(
      `/api/admin/batches/${batchId}/participants`,
      {
        method: "POST",
        body: JSON.stringify({
          participants: [
            {
              name: singleName.trim(),
              email: singleEmail.trim(),
              affiliation: singleAffiliation.trim(),
            },
          ],
        }),
      }
    );

    setImporting(false);
    if (res.unauthorized) {
      router.replace("/admin/login");
      return;
    }
    if (!res.ok || !res.data) {
      setError(res.error ?? "Failed to add participant");
      return;
    }

    setImportResult(res.data);
    if (res.data.createdCount > 0) {
      setSingleName("");
      setSingleEmail("");
      setSingleAffiliation("");
    }
    await loadParticipants();
  }

  async function handleCopyToken(p: ParticipantItem) {
    try {
      await navigator.clipboard.writeText(p.tokenCode);
      setCopiedId(p.id);
      window.setTimeout(() => {
        setCopiedId((cur) => (cur === p.id ? null : cur));
      }, 1500);
    } catch {
      // Clipboard may be unavailable in non-HTTPS contexts; ignore silently.
    }
  }

  const filteredParticipants = useMemo(() => {
    const q = search.trim().toLowerCase();
    return participants.filter((p) => {
      if (statusFilter !== "all" && p.status !== statusFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.email.toLowerCase().includes(q) ||
        p.affiliation.toLowerCase().includes(q) ||
        p.tokenCode.toLowerCase().includes(q)
      );
    });
  }, [participants, search, statusFilter]);

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <AdminNav
        batchId={batchId}
        batchTitle={batch?.title}
        batchSubtitle={batch?.subtitle}
        batchStatus={batch?.status}
      />

      <main className="mx-auto max-w-7xl space-y-6 px-5 py-7">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">
              Participants & Access Tokens
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Import up to 500 candidates via CSV or paste text, issue unique TRIAL tokens, and export rosters.
            </p>
          </div>

          <a
            href={`/api/admin/batches/${batchId}/participants?format=csv`}
            className="inline-flex items-center gap-1.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent-focus)]/50"
          >
            <Download className="h-3.5 w-3.5 text-[var(--accent-focus)]" />
            Export Tokens CSV
          </a>
        </div>

        {error && (
          <div className="rounded border border-[var(--status-danger)]/40 bg-[var(--status-danger)]/10 px-4 py-3 text-xs text-[#FCA5A5]">
            {error}
          </div>
        )}

        <section className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setImportMode("csv")}
                className={`inline-flex items-center gap-1.5 rounded border px-3 py-1.5 text-xs font-medium ${
                  importMode === "csv"
                    ? "border-[var(--accent-focus)]/50 bg-[var(--accent-focus)]/10 text-[var(--accent-focus)]"
                    : "border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
                }`}
              >
                <Upload className="h-3.5 w-3.5" />
                Bulk CSV / Text Import
              </button>
              <button
                type="button"
                onClick={() => setImportMode("single")}
                className={`inline-flex items-center gap-1.5 rounded border px-3 py-1.5 text-xs font-medium ${
                  importMode === "single"
                    ? "border-[var(--accent-focus)]/50 bg-[var(--accent-focus)]/10 text-[var(--accent-focus)]"
                    : "border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
                }`}
              >
                <UserPlus className="h-3.5 w-3.5" />
                Quick Add Candidate
              </button>
            </div>

            {importMode === "csv" && (
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
                <Upload className="h-3.5 w-3.5" />
                Load .csv / .txt File
                <input
                  type="file"
                  accept=".csv,.txt,text/csv,text/plain"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>
            )}
          </div>

          {importMode === "csv" ? (
            <form onSubmit={handleBulkImport} className="space-y-3">
              <textarea
                rows={5}
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
                placeholder={
                  "name,email,affiliation\nBudi Santoso,budi@example.com,Frontend Track\nSiti Rahma,siti@example.com,Fullstack Track"
                }
                className="w-full rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 font-mono text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-focus)] focus:outline-none"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-[11px] text-[var(--text-muted)]">
                  Supports header row or raw lines (`name,email,affiliation` or `name,email`)
                </span>
                <button
                  type="submit"
                  disabled={importing || !csvText.trim()}
                  className="rounded bg-[var(--status-clean)] px-4 py-2 text-xs font-semibold text-[#05130D] hover:opacity-90 disabled:opacity-50"
                >
                  {importing ? "Generating Tokens..." : "Import & Issue Tokens"}
                </button>
              </div>
            </form>
          ) : (
            <form
              onSubmit={handleSingleAdd}
              className="grid gap-3 sm:grid-cols-4 sm:items-end"
            >
              <div className="space-y-1">
                <label className="block font-mono text-[11px] uppercase text-[var(--text-secondary)]">
                  Name *
                </label>
                <input
                  type="text"
                  required
                  value={singleName}
                  onChange={(e) => setSingleName(e.target.value)}
                  placeholder="Candidate Name"
                  className="w-full rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent-focus)] focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="block font-mono text-[11px] uppercase text-[var(--text-secondary)]">
                  Email *
                </label>
                <input
                  type="email"
                  required
                  value={singleEmail}
                  onChange={(e) => setSingleEmail(e.target.value)}
                  placeholder="candidate@domain.com"
                  className="w-full rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent-focus)] focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="block font-mono text-[11px] uppercase text-[var(--text-secondary)]">
                  Affiliation
                </label>
                <input
                  type="text"
                  value={singleAffiliation}
                  onChange={(e) => setSingleAffiliation(e.target.value)}
                  placeholder="Team / University / Track"
                  className="w-full rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent-focus)] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={importing || !singleName.trim() || !singleEmail.trim()}
                className="rounded bg-[var(--status-clean)] px-4 py-2 text-xs font-semibold text-[#05130D] hover:opacity-90 disabled:opacity-50"
              >
                {importing ? "Adding..." : "Add Candidate"}
              </button>
            </form>
          )}

          {importResult && (
            <div className="rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 text-xs space-y-1.5">
              <div className="flex flex-wrap items-center gap-3 font-mono">
                <span className="text-[var(--status-clean)]">
                  Created: {importResult.createdCount}
                </span>
                <span className="text-[var(--status-warn)]">
                  Skipped: {importResult.skippedCount}
                </span>
              </div>
              {importResult.skipped.length > 0 && (
                <ul className="max-h-28 overflow-y-auto space-y-0.5 text-[11px] text-[var(--text-secondary)]">
                  {importResult.skipped.map((s, idx) => (
                    <li key={idx}>
                      Line {s.line}: {s.reason}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>

        <section className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] p-4">
            <div className="relative min-w-[240px] flex-1 max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[var(--text-muted)]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, email, affiliation, token..."
                className="w-full rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] py-1.5 pl-8 pr-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-focus)] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ["all", `All (${participants.length})`],
                  ["not_joined", "Not Joined"],
                  ["lobby", "Lobby"],
                  ["in_progress", "In Progress"],
                  ["submitted", "Submitted"],
                  ["frozen", "Frozen"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setStatusFilter(key)}
                  className={`rounded border px-2.5 py-1 text-[11px] font-medium ${
                    statusFilter === key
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
            <div className="p-8 text-center font-mono text-xs text-[var(--text-secondary)]">
              Loading participant tokens...
            </div>
          ) : filteredParticipants.length === 0 ? (
            <div className="p-8 text-center text-xs text-[var(--text-secondary)]">
              {participants.length === 0
                ? "No candidates imported yet. Paste CSV rows above to issue TRIAL tokens."
                : "No participants match the current search or status filter."}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)] font-mono text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
                    <th className="px-4 py-2.5">#</th>
                    <th className="px-4 py-2.5">Candidate</th>
                    <th className="px-4 py-2.5">Affiliation</th>
                    <th className="px-4 py-2.5">Access Token</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5">Session</th>
                    <th className="px-4 py-2.5 text-right">Trust</th>
                    <th className="px-4 py-2.5 text-right">Tech Score</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)]">
                  {filteredParticipants.map((p, index) => {
                    const statusMeta = PARTICIPANT_STATUS_META[p.status];
                    return (
                      <tr
                        key={p.id}
                        className="hover:bg-[var(--bg-elevated)]/40"
                      >
                        <td className="px-4 py-2.5 font-mono text-[var(--text-muted)]">
                          {index + 1}
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="font-medium text-[var(--text-primary)]">
                            {p.name}
                          </div>
                          <div className="font-mono text-[11px] text-[var(--text-muted)]">
                            {p.email}
                          </div>
                        </td>
                        <td className="px-4 py-2.5 text-[var(--text-secondary)]">
                          {p.affiliation || "—"}
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="inline-flex items-center gap-2">
                            <code className="rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-0.5 font-mono text-[11px] text-[var(--accent-focus)]">
                              {p.tokenCode}
                            </code>
                            <button
                              type="button"
                              onClick={() => void handleCopyToken(p)}
                              aria-label={`Copy token for ${p.name}`}
                              className="rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                            >
                              {copiedId === p.id ? (
                                <Check className="h-3 w-3 text-[var(--status-clean)]" />
                              ) : (
                                <Copy className="h-3 w-3" />
                              )}
                            </button>
                          </div>
                        </td>
                        <td className="px-4 py-2.5">
                          <span
                            className={`inline-block rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${statusMeta.badgeClass}`}
                          >
                            {statusMeta.label}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[11px] text-[var(--text-secondary)]">
                          {p.hasActiveSession ? (
                            <span className="inline-flex items-center gap-1 text-[var(--status-warn)]">
                              <Lock className="h-3 w-3" />
                              Locked
                            </span>
                          ) : (
                            <span className="text-[var(--text-muted)]">Unbound</span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono">
                          {p.trustScore}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono font-semibold">
                          {p.technicalScore.toFixed(1)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
