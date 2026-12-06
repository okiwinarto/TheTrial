"use client";

import { useEffect, useRef, useState } from "react";
import { AlertCircle, Loader2, PlayCircle, RefreshCw, ShieldAlert } from "lucide-react";
import { useLocale } from "@/components/i18n/LocaleProvider";
import {
  BRIEFING_VIDEO_ID,
  BRIEFING_VIDEO_URL,
  computeBriefingProgressPercent,
  evaluateSeekGuard,
  formatVideoClock,
  isBriefingFinished,
  isPlaybackRateAllowed,
  markBriefingCompleted,
} from "@/lib/briefing";

interface YTPlayer {
  destroy: () => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlaybackRate: () => number;
  setPlaybackRate: (rate: number) => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  playVideo: () => void;
}

interface YTPlayerEvent {
  target: YTPlayer;
  data: number;
}

interface YTNamespace {
  Player: new (
    element: HTMLElement | string,
    options: {
      videoId: string;
      width?: string | number;
      height?: string | number;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (event: YTPlayerEvent) => void;
        onStateChange?: (event: YTPlayerEvent) => void;
        onPlaybackRateChange?: (event: YTPlayerEvent) => void;
        onError?: (event: YTPlayerEvent) => void;
      };
    }
  ) => YTPlayer;
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<YTNamespace> | null = null;

function loadYouTubeIframeApi(): Promise<YTNamespace> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("YouTube IFrame API requires a browser"));
  }
  if (window.YT?.Player) {
    return Promise.resolve(window.YT);
  }
  if (ytApiPromise) {
    return ytApiPromise;
  }

  ytApiPromise = new Promise<YTNamespace>((resolve, reject) => {
    const previousReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof previousReady === "function") {
        previousReady();
      }
      if (window.YT?.Player) {
        resolve(window.YT);
      } else {
        ytApiPromise = null;
        reject(new Error("YouTube IFrame API initialized without YT.Player"));
      }
    };

    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src="https://www.youtube.com/iframe_api"]'
    );
    if (!existingScript) {
      const script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      script.async = true;
      script.onerror = () => {
        ytApiPromise = null;
        reject(new Error("Failed to load YouTube IFrame API script"));
      };
      document.head.appendChild(script);
    }
  });

  return ytApiPromise;
}

export interface BriefingVideoGateProps {
  onCompleted: () => void;
}

/**
 * Embeds the mandatory YouTube briefing video via YouTube IFrame Player API,
 * preventing forward seeking and fast-forwarding until full completion.
 */
export function BriefingVideoGate({ onCompleted }: BriefingVideoGateProps) {
  const { locale, t } = useLocale();
  const localeRef = useRef(locale);
  const onCompletedRef = useRef(onCompleted);

  useEffect(() => {
    localeRef.current = locale;
  }, [locale]);

  useEffect(() => {
    onCompletedRef.current = onCompleted;
  }, [onCompleted]);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const maxWatchedRef = useRef(0);
  const completedRef = useRef(false);

  const [playerReady, setPlayerReady] = useState(false);
  const [watchedSec, setWatchedSec] = useState(0);
  const [durationSec, setDurationSec] = useState(0);
  const [warningMsg, setWarningMsg] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let player: YTPlayer | null = null;
    let pollTimer: ReturnType<typeof setInterval> | null = null;

    const clearPoller = () => {
      if (pollTimer !== null) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
    };

    const startPoller = (instance: YTPlayer) => {
      clearPoller();
      pollTimer = setInterval(() => {
        if (cancelled || completedRef.current) return;
        const duration = Number(instance.getDuration?.() ?? 0);
        if (Number.isFinite(duration) && duration > 0) {
          setDurationSec(duration);
        }

        const rate = Number(instance.getPlaybackRate?.() ?? 1);
        if (!isPlaybackRateAllowed(rate)) {
          instance.setPlaybackRate?.(1);
          setWarningMsg(
            localeRef.current === "id"
              ? "Kecepatan pemutaran dibatasi maksimal 1,25× agar penjelasan briefing dipahami penuh."
              : "Playback speed is capped at 1.25x so you catch the full briefing."
          );
        }

        const currentTime = Number(instance.getCurrentTime?.() ?? 0);
        const guard = evaluateSeekGuard(currentTime, maxWatchedRef.current);
        if (guard.cheatedSeek) {
          instance.seekTo?.(guard.clampToSec, true);
          setWarningMsg(
            localeRef.current === "id"
              ? "Mohon tonton video briefing secara berurutan tanpa melompati bagian video."
              : "Please watch the briefing video sequentially without skipping ahead."
          );
          return;
        }

        maxWatchedRef.current = guard.nextMaxWatchedSec;
        setWatchedSec(guard.nextMaxWatchedSec);
      }, 400);
    };

    void loadYouTubeIframeApi()
      .then((YT) => {
        if (cancelled || !containerRef.current) return;

        containerRef.current.innerHTML = "";
        const playerHost = document.createElement("div");
        playerHost.className = "h-full w-full";
        containerRef.current.appendChild(playerHost);

        player = new YT.Player(playerHost, {
          videoId: BRIEFING_VIDEO_ID,
          width: "100%",
          height: "100%",
          playerVars: {
            rel: 0,
            modestbranding: 1,
            disablekb: 1,
            fs: 1,
            playsinline: 1,
            origin: window.location.origin,
          },
          events: {
            onReady: (event) => {
              if (cancelled) return;
              setPlayerReady(true);
              setLoadError(null);
              const duration = Number(event.target.getDuration?.() ?? 0);
              if (Number.isFinite(duration) && duration > 0) {
                setDurationSec(duration);
              }
            },
            onPlaybackRateChange: (event) => {
              if (cancelled || completedRef.current) return;
              const rate = Number(event.data ?? event.target.getPlaybackRate?.() ?? 1);
              if (!isPlaybackRateAllowed(rate)) {
                event.target.setPlaybackRate?.(1);
                setWarningMsg(
                  localeRef.current === "id"
                    ? "Kecepatan pemutaran dibatasi maksimal 1,25×."
                    : "Playback speed is capped at 1.25x."
                );
              }
            },
            onStateChange: (event) => {
              if (cancelled || completedRef.current) return;
              const state = event.data;
              const duration = Number(event.target.getDuration?.() ?? 0);
              if (Number.isFinite(duration) && duration > 0) {
                setDurationSec(duration);
              }

              if (state === 1) {
                startPoller(event.target);
                return;
              }

              clearPoller();

              if (state === 0) {
                const currentTime = Number(event.target.getCurrentTime?.() ?? 0);
                const effectiveWatched = Math.max(
                  maxWatchedRef.current,
                  Number.isFinite(currentTime) &&
                    currentTime <= maxWatchedRef.current + 4
                    ? currentTime
                    : maxWatchedRef.current
                );
                if (isBriefingFinished(0, effectiveWatched, duration)) {
                  completedRef.current = true;
                  maxWatchedRef.current = duration;
                  setWatchedSec(duration);
                  setWarningMsg(null);
                  markBriefingCompleted();
                  onCompletedRef.current();
                } else {
                  event.target.seekTo?.(maxWatchedRef.current, true);
                  event.target.playVideo?.();
                  setWarningMsg(
                    localeRef.current === "id"
                      ? "Video belum selesai ditonton secara penuh. Pemutaran dikembalikan ke posisi terakhir."
                      : "The briefing has not been watched completely yet. Returning to your last position."
                  );
                }
              }
            },
            onError: () => {
              if (cancelled) return;
              clearPoller();
              setLoadError(
                localeRef.current === "id"
                  ? "Pemutar video YouTube gagal dimuat. Pastikan koneksi mengizinkan youtube.com lalu muat ulang."
                  : "Unable to load the YouTube player. Ensure youtube.com is reachable and reload."
              );
            },
          },
        });
      })
      .catch(() => {
        if (!cancelled) {
          setLoadError(
            localeRef.current === "id"
              ? "Gagal menginisialisasi YouTube IFrame API. Periksa koneksi internet Anda lalu klik Muat Ulang Pemutar."
              : "Failed to initialize YouTube IFrame API. Check your internet connection and reload the player."
          );
        }
      });

    return () => {
      cancelled = true;
      clearPoller();
      try {
        player?.destroy();
      } catch {
        // Ignore teardown errors
      }
    };
  }, [reloadKey]);

  const progressPct = computeBriefingProgressPercent(watchedSec, durationSec);

  return (
    <div className="space-y-3">
      <div className="relative aspect-video w-full overflow-hidden rounded-md border border-[var(--border-hairline)] bg-[#090B0E]">
        {!playerReady && !loadError && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-[#090B0E] px-4 text-center">
            <Loader2 className="h-5 w-5 animate-spin text-[var(--accent-focus)]" />
            <span className="font-mono text-xs text-[var(--text-secondary)]">
              {t("Memuat pemutar video briefing...", "Loading briefing video player...")}
            </span>
          </div>
        )}

        {loadError ? (
          <div className="flex h-full w-full flex-col items-center justify-center gap-3 p-6 text-center">
            <AlertCircle className="h-6 w-6 text-[var(--status-danger)]" />
            <p className="max-w-md text-xs leading-relaxed text-[var(--text-secondary)]">
              {loadError}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setLoadError(null);
                  setPlayerReady(false);
                  setReloadKey((k) => k + 1);
                }}
                className="inline-flex items-center gap-1.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-focus)]/50"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                {t("Muat Ulang Pemutar", "Reload Player")}
              </button>
              <a
                href={BRIEFING_VIDEO_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 font-mono text-[11px] text-[var(--accent-focus)] hover:underline"
              >
                {t("Buka Link YouTube", "Open YouTube Link")}
              </a>
            </div>
          </div>
        ) : (
          <div ref={containerRef} className="h-full w-full" />
        )}
      </div>

      {/* Live sequential watch progress bar */}
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-[var(--text-secondary)]">
          <span className="inline-flex items-center gap-1.5">
            <PlayCircle className="h-3.5 w-3.5 text-[var(--accent-focus)]" />
            {t("Progres Menonton Berurutan:", "Sequential Watch Progress:")}{" "}
            <strong className="text-[var(--text-primary)]">{progressPct}%</strong>
          </span>
          <span className="tabular-nums text-[var(--text-muted)]">
            {formatVideoClock(watchedSec)} /{" "}
            {durationSec > 0 ? formatVideoClock(durationSec) : "--:--"}
          </span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
          <div
            className="h-full bg-[var(--accent-focus)] transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      {warningMsg && (
        <div className="flex items-start gap-2 rounded border border-[var(--status-warn)]/40 bg-[var(--status-warn)]/10 px-3 py-2 text-xs text-[var(--status-warn)]">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{warningMsg}</span>
        </div>
      )}
    </div>
  );
}
