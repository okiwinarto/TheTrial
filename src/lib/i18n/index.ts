import type {
  BatchStatus,
  IntegrityTier,
  ParticipantStatus,
} from "@/components/admin/admin-utils";

export type Locale = "id" | "en";

export const DEFAULT_LOCALE: Locale = "id";
export const LOCALE_STORAGE_KEY = "thetrial_locale";

/**
 * Normalizes any persisted or untrusted locale value to `"id"` or `"en"`.
 */
export function normalizeLocale(raw: unknown): Locale {
  return raw === "en" ? "en" : "id";
}

/**
 * Returns the string matching the active locale (`id` by default).
 */
export function pickText(locale: Locale, id: string, en: string): string {
  return locale === "en" ? en : id;
}

const BATCH_STATUS_LABELS: Record<BatchStatus, { id: string; en: string }> = {
  draft: { id: "DRAF", en: "DRAFT" },
  lobby: { id: "LOBBY TERBUKA", en: "LOBBY OPEN" },
  running: { id: "UJIAN BERJALAN", en: "LIVE RUNNING" },
  ended: { id: "SELESAI", en: "ENDED" },
};

export function getBatchStatusLabel(
  status: BatchStatus,
  locale: Locale
): string {
  const entry = BATCH_STATUS_LABELS[status];
  return entry ? entry[locale] : String(status).toUpperCase();
}

const PARTICIPANT_STATUS_LABELS: Record<
  ParticipantStatus,
  { id: string; en: string }
> = {
  not_joined: { id: "Belum Masuk", en: "Not Joined" },
  lobby: { id: "Lobby", en: "Lobby" },
  in_progress: { id: "Sedang Mengerjakan", en: "In Progress" },
  submitted: { id: "Terkirim", en: "Submitted" },
  frozen: { id: "Dibekukan", en: "Frozen" },
};

export function getParticipantStatusLabel(
  status: ParticipantStatus,
  locale: Locale
): string {
  const entry = PARTICIPANT_STATUS_LABELS[status];
  return entry ? entry[locale] : status;
}

const INTEGRITY_TIER_LABELS: Record<
  IntegrityTier,
  { id: string; en: string }
> = {
  Clean: { id: "Bersih", en: "Clean" },
  Review: { id: "Tinjau", en: "Review" },
  Flagged: { id: "Ditandai", en: "Flagged" },
  Disqualified: { id: "Diskualifikasi", en: "Disqualified" },
};

export function getIntegrityTierLabel(
  tier: IntegrityTier,
  locale: Locale
): string {
  const entry = INTEGRITY_TIER_LABELS[tier];
  return entry ? entry[locale] : tier;
}

const INTEGRITY_EVENT_LABELS: Record<string, { id: string; en: string }> = {
  window_blur: { id: "Fokus Jendela Hilang", en: "Window Blur" },
  tab_switch: { id: "Pindah Tab", en: "Tab Switch" },
  fullscreen_exit: { id: "Keluar Fullscreen", en: "Fullscreen Exit" },
  paste_attempt: { id: "Upaya Tempel (Paste)", en: "Paste Attempt" },
  drop_attempt: { id: "Upaya Seret-Lepas Teks", en: "Text Drop Attempt" },
  copy_attempt: { id: "Upaya Salin (Copy)", en: "Copy Attempt" },
  context_menu: { id: "Klik Kanan Diblokir", en: "Context Menu Blocked" },
  devtools_or_shortcut: {
    id: "Pintasan DevTools Diblokir",
    en: "DevTools Shortcut Blocked",
  },
  canary_triggered: {
    id: "Jebakan Salin DOM Terpicu",
    en: "DOM Canary Triggered",
  },
  burst_typing_anomaly: {
    id: "Anomali Ketikan Mendadak",
    en: "Burst Typing Anomaly",
  },
};

export function getIntegrityEventLabel(
  eventType: string,
  locale: Locale
): string {
  const entry = INTEGRITY_EVENT_LABELS[eventType];
  return entry ? entry[locale] : eventType;
}

export function getAntiCheatNoticeMessage(
  eventType: string,
  locale: Locale,
  durationSec?: number
): string {
  const secLabel =
    typeof durationSec === "number" && Number.isFinite(durationSec)
      ? durationSec.toFixed(1)
      : "0.0";

  switch (eventType) {
    case "tab_switch":
      return (durationSec ?? 0) < 3
        ? pickText(
            locale,
            "Pindah tab singkat tercatat (notifikasi Zoom/OS di bawah 3 detik ditoleransi).",
            "Brief tab switch logged (Zoom/OS notifications under 3s are tolerated)."
          )
        : pickText(
            locale,
            `Pindah tab (${secLabel} dtk) tercatat untuk tinjauan Proctor.`,
            `Tab switch (${secLabel}s) logged for Proctor review.`
          );
    case "window_blur":
      return (durationSec ?? 0) < 3
        ? pickText(
            locale,
            `Fokus jendela hilang sebentar (${secLabel} dtk) — aman bila berasal dari notifikasi Zoom.`,
            `Brief window focus loss (${secLabel}s) logged (Zoom notifications tolerated).`
          )
        : pickText(
            locale,
            `Fokus jendela hilang (${secLabel} dtk) tercatat di log integritas.`,
            `Window focus loss (${secLabel}s) logged for Proctor review.`
          );
    case "fullscreen_exit":
      return pickText(
        locale,
        "Mode Fullscreen keluar. Kembali ke Fullscreen agar ujian berjalan lancar.",
        "Fullscreen exited. Re-enter Fullscreen to continue uninterrupted."
      );
    case "paste_attempt":
      return pickText(
        locale,
        "Menempel teks (paste) diblokir dan dicatat di log integritas.",
        "Paste is blocked and logged."
      );
    case "drop_attempt":
      return pickText(
        locale,
        "Menyeret teks dari luar ke editor diblokir dan dicatat.",
        "Drag-and-drop into the editor is blocked and logged."
      );
    case "copy_attempt":
      return pickText(
        locale,
        "Menyalin atau memotong konten ujian diblokir.",
        "Copying or cutting exam content is disabled."
      );
    case "devtools_or_shortcut":
      return pickText(
        locale,
        "Pintasan DevTools/inspect diblokir dan dilaporkan ke Proctor.",
        "DevTools/inspect shortcuts are blocked and logged."
      );
    case "canary_triggered":
      return pickText(
        locale,
        "Penyalinan elemen halaman terdeteksi dan dikirim sebagai peringatan ke Proctor.",
        "Unexpected content copy detected and reported to Proctor."
      );
    case "burst_typing_anomaly":
      return pickText(
        locale,
        "Lonjakan ketikan mendadak setelah jeda diam tercatat untuk pengecekan Code Replay.",
        "Sudden large input burst after idle logged for Code Replay verification."
      );
    default:
      return pickText(
        locale,
        "Aktivitas integritas tercatat.",
        "Integrity activity logged."
      );
  }
}
