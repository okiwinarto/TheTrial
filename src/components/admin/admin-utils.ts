export type BatchStatus = "draft" | "lobby" | "running" | "ended";
export type ParticipantStatus =
  | "not_joined"
  | "lobby"
  | "in_progress"
  | "submitted"
  | "frozen";
export type IntegrityTier = "Clean" | "Review" | "Flagged" | "Disqualified";
export type IntegritySeverity = "low" | "medium" | "high" | "critical";

export const BATCH_STATUS_META: Record<
  BatchStatus,
  { label: string; badgeClass: string }
> = {
  draft: {
    label: "DRAFT",
    badgeClass:
      "border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]",
  },
  lobby: {
    label: "LOBBY OPEN",
    badgeClass:
      "border-[var(--accent-focus)]/40 bg-[var(--accent-focus)]/10 text-[var(--accent-focus)]",
  },
  running: {
    label: "LIVE RUNNING",
    badgeClass:
      "border-[var(--status-clean)]/40 bg-[var(--status-clean)]/10 text-[var(--status-clean)]",
  },
  ended: {
    label: "ENDED",
    badgeClass:
      "border-[var(--status-warn)]/40 bg-[var(--status-warn)]/10 text-[var(--status-warn)]",
  },
};

export const PARTICIPANT_STATUS_META: Record<
  ParticipantStatus,
  { label: string; badgeClass: string }
> = {
  not_joined: {
    label: "Not Joined",
    badgeClass:
      "border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-muted)]",
  },
  lobby: {
    label: "Lobby",
    badgeClass:
      "border-[var(--accent-focus)]/40 bg-[var(--accent-focus)]/10 text-[var(--accent-focus)]",
  },
  in_progress: {
    label: "In Progress",
    badgeClass:
      "border-[var(--status-clean)]/40 bg-[var(--status-clean)]/10 text-[var(--status-clean)]",
  },
  submitted: {
    label: "Submitted",
    badgeClass:
      "border-[#38BDF8]/30 bg-[#38BDF8]/10 text-[#BAE6FD]",
  },
  frozen: {
    label: "Frozen",
    badgeClass:
      "border-[var(--status-danger)]/40 bg-[var(--status-danger)]/15 text-[var(--status-danger)]",
  },
};

export const INTEGRITY_TIER_META: Record<
  IntegrityTier,
  { badgeClass: string; textClass: string }
> = {
  Clean: {
    badgeClass:
      "border-[var(--status-clean)]/40 bg-[var(--status-clean)]/10 text-[var(--status-clean)]",
    textClass: "text-[var(--status-clean)]",
  },
  Review: {
    badgeClass:
      "border-[var(--status-warn)]/40 bg-[var(--status-warn)]/10 text-[var(--status-warn)]",
    textClass: "text-[var(--status-warn)]",
  },
  Flagged: {
    badgeClass:
      "border-[var(--status-danger)]/40 bg-[var(--status-danger)]/10 text-[var(--status-danger)]",
    textClass: "text-[var(--status-danger)]",
  },
  Disqualified: {
    badgeClass:
      "border-[var(--status-danger)]/60 bg-[var(--status-danger)]/20 text-[#FCA5A5]",
    textClass: "text-[var(--status-danger)]",
  },
};

export const SEVERITY_BADGE_CLASS: Record<IntegritySeverity, string> = {
  low: "border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]",
  medium:
    "border-[var(--status-warn)]/40 bg-[var(--status-warn)]/10 text-[var(--status-warn)]",
  high: "border-[var(--status-danger)]/40 bg-[var(--status-danger)]/15 text-[var(--status-danger)]",
  critical:
    "border-[var(--status-danger)]/70 bg-[var(--status-danger)]/25 text-[#FECACA]",
};

export interface AdminFetchResult<T> {
  unauthorized: boolean;
  ok: boolean;
  status: number;
  data?: T;
  error?: string;
}

/**
 * Performs a JSON fetch against `/api/admin/**` and flags `unauthorized` on HTTP 401.
 */
export async function adminFetchJson<T>(
  url: string,
  init?: RequestInit
): Promise<AdminFetchResult<T>> {
  const response = await fetch(url, {
    ...init,
    cache: "no-store",
    headers: {
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...(init?.headers ?? {}),
    },
  });

  if (response.status === 401) {
    return {
      unauthorized: true,
      ok: false,
      status: 401,
      error: "Authentication required",
    };
  }

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const errMsg =
      payload &&
      typeof payload === "object" &&
      "error" in payload &&
      typeof (payload as { error?: unknown }).error === "string"
        ? (payload as { error: string }).error
        : `Request failed (${response.status})`;
    return {
      unauthorized: false,
      ok: false,
      status: response.status,
      error: errMsg,
    };
  }

  return {
    unauthorized: false,
    ok: true,
    status: response.status,
    data: payload as T,
  };
}

/**
 * Formats seconds as `MM:SS` for timers and completion durations.
 */
export function formatSecondsClock(seconds: number | null | undefined): string {
  if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds < 0) {
    return "—";
  }
  const whole = Math.floor(seconds);
  const mins = Math.floor(whole / 60);
  const secs = whole % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

/**
 * Formats millisecond durations concisely (e.g. `650ms` or `4.2s`).
 */
export function formatDurationMs(ms: number | null | undefined): string {
  if (typeof ms !== "number" || !Number.isFinite(ms) || ms <= 0) return "0ms";
  if (ms < 1000) return `${Math.round(ms)}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

/**
 * Formats an ISO timestamp string to local `HH:mm:ss` for live logs and verification timestamps.
 */
export function formatTimeShort(iso: string | Date | null | undefined): string {
  if (!iso) return "—";
  const date = iso instanceof Date ? iso : new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

export type VariantParamDraft = Record<string, string>;

export type ParseVariantParamsResult =
  | { ok: true; paramsList: Array<Record<string, string | number>> }
  | { ok: false; error: string };

/**
 * Converts typed `variantPool` parameter objects into string drafts for controlled inputs
 * so clearing a numeric field does not immediately coerce `""` to `0`.
 */
export function toVariantParamDrafts(
  variantPool: ReadonlyArray<{ params: Record<string, string | number> }>
): VariantParamDraft[] {
  return variantPool.map((variant) => {
    const draft: VariantParamDraft = {};
    for (const [key, value] of Object.entries(variant.params)) {
      draft[key] = String(value);
    }
    return draft;
  });
}

/**
 * Parses and validates string `variantParam` drafts against the original parameter types
 * before saving to the backend.
 */
export function parseVariantParamDrafts(
  drafts: readonly VariantParamDraft[],
  originalPool: ReadonlyArray<{ params: Record<string, string | number> }>
): ParseVariantParamsResult {
  const paramsList: Array<Record<string, string | number>> = [];

  for (let vIdx = 0; vIdx < drafts.length; vIdx += 1) {
    const draftRow = drafts[vIdx];
    const originalRow = originalPool[vIdx]?.params ?? {};
    const parsedRow: Record<string, string | number> = {};

    for (const [key, rawValue] of Object.entries(draftRow)) {
      const originalValue = originalRow[key];
      if (typeof originalValue === "number") {
        const trimmed = rawValue.trim();
        if (trimmed === "") {
          return {
            ok: false,
            error: `Variant V${vIdx + 1} parameter "${key}" cannot be empty.`,
          };
        }
        const parsed = Number(trimmed);
        if (!Number.isFinite(parsed)) {
          return {
            ok: false,
            error: `Variant V${vIdx + 1} parameter "${key}" must be a valid finite number.`,
          };
        }
        parsedRow[key] = parsed;
      } else {
        if (rawValue.trim() === "") {
          return {
            ok: false,
            error: `Variant V${vIdx + 1} parameter "${key}" cannot be empty.`,
          };
        }
        parsedRow[key] = rawValue;
      }
    }

    paramsList.push(parsedRow);
  }

  return { ok: true, paramsList };
}
