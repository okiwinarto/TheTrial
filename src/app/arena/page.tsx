"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Expand,
  Loader2,
  Lock,
  ShieldAlert,
  Wifi,
} from "lucide-react";
import { Stage0KnowledgeView } from "@/components/arena/Stage0KnowledgeView";
import { Stage1View } from "@/components/arena/Stage1View";
import { Stage2SqlView } from "@/components/arena/Stage2SqlView";
import { Stage3DebugView } from "@/components/arena/Stage3DebugView";
import { LanguageToggle } from "@/components/i18n/LanguageToggle";
import { useLocale } from "@/components/i18n/LocaleProvider";
import { pickText } from "@/lib/i18n";
import {
  AntiCheatMonitor,
  type AntiCheatBannerNotice,
} from "@/lib/client/anticheat";
import {
  ReplayRecorder,
  buildSafeSyncBatches,
} from "@/lib/client/replay-recorder";
import { preloadSqlWasm } from "@/lib/client/sql-browser";
import { isChoiceId, type ChoiceId } from "@/lib/seed/default-questions";
import type {
  ClientQuestionPayload,
  ClientStage0QuestionPayload,
  ClientStage1QuestionPayload,
  ClientStage2QuestionPayload,
  ClientStage3QuestionPayload,
} from "@/lib/trial/variants";
import type { CandidateAnswerInput } from "@/lib/validation/arena-schemas";

interface ArenaStatusPayload {
  batchStatus: "draft" | "lobby" | "running" | "ended";
  title: string;
  subtitle: string;
  durationSeconds: number;
  knowledgeDurationSeconds?: number;
  hasKnowledgeStage?: boolean;
  timerScope?: "knowledge" | "technical";
  endsAt: string | null;
  serverNow: string;
  frozen: boolean;
  participant: {
    id: number;
    name: string;
    status: string;
    currentStage: number;
    trustScore: number;
    disqualifiedReason: string | null;
  };
}

interface StageDraftPayload {
  questionId: number;
  answerPayload: Record<string, unknown> | null;
  defenseAnswer: Record<string, unknown> | null;
}

interface ArenaStagePayload {
  stage: 0 | 1 | 2 | 3;
  hasKnowledgeStage?: boolean;
  timerScope?: "knowledge" | "technical";
  endsAt: string | null;
  serverNow: string;
  questions: ClientQuestionPayload[];
  drafts: StageDraftPayload[];
}

const MAX_SAFE_SYNC_BYTES = 48_000;

function formatClock(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function getInitialReplaySeqIndex(
  participantId: number,
  questionId: number,
  hasSavedDraft: boolean
): number {
  const key = `trial_replay_seq_${participantId}_${questionId}`;
  try {
    const stored = sessionStorage.getItem(key);
    if (stored !== null) {
      const parsed = Number(stored);
      if (Number.isInteger(parsed) && parsed >= 0) return parsed;
    }
  } catch {
    // Ignore storage unavailability
  }
  // Avoid seqIndex collisions on cross-device crash recovery
  if (hasSavedDraft) {
    return 1000 + (Math.floor(Date.now() / 1000) % 50_000);
  }
  return 0;
}

function saveReplaySeqIndex(
  participantId: number,
  questionId: number,
  seqIndex: number
): void {
  const key = `trial_replay_seq_${participantId}_${questionId}`;
  try {
    sessionStorage.setItem(key, String(seqIndex));
  } catch {
    // Ignore storage unavailability
  }
}

export default function ArenaPage() {
  const router = useRouter();
  const { locale, t } = useLocale();
  const localeRef = useRef(locale);

  useEffect(() => {
    localeRef.current = locale;
  }, [locale]);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [batchTitle, setBatchTitle] = useState("The Trial");
  const [batchSubtitle, setBatchSubtitle] = useState("");
  const [participantId, setParticipantId] = useState<number>(0);
  const [participantName, setParticipantName] = useState("");
  const [currentStage, setCurrentStage] = useState<0 | 1 | 2 | 3>(1);
  const [hasKnowledgeStage, setHasKnowledgeStage] = useState(false);
  const [timerScope, setTimerScope] = useState<"knowledge" | "technical">(
    "technical"
  );
  const [questions, setQuestions] = useState<ClientQuestionPayload[]>([]);
  const [frozenReason, setFrozenReason] = useState<string | null>(null);

  const [remainingMs, setRemainingMs] = useState<number | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(true);
  const [notice, setNotice] = useState<AntiCheatBannerNotice | null>(null);
  const [syncStatus, setSyncStatus] = useState<"idle" | "syncing" | "error">("idle");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [autoSubmitting, setAutoSubmitting] = useState(false);
  const [stage0AutoAdvancing, setStage0AutoAdvancing] = useState(false);

  // Stage 0 / 1 / 2 / 3 candidate answer states
  const [stage0Answers, setStage0Answers] = useState<
    Record<number, ChoiceId | undefined>
  >({});
  const [stage1Answers, setStage1Answers] = useState<
    Record<number, ChoiceId | undefined>
  >({});
  const [stage2Sql, setStage2Sql] = useState<Record<number, string>>({});
  const [stage3Code, setStage3Code] = useState<Record<number, string>>({});
  const [stage3CodeLocked, setStage3CodeLocked] = useState<
    Record<number, boolean>
  >({});
  const [stage3Defense, setStage3Defense] = useState<
    Record<number, ChoiceId | undefined>
  >({});
  const [stage3DefenseLocked, setStage3DefenseLocked] = useState<
    Record<number, boolean>
  >({});

  // Mutable refs for timers, sync closures, and recorders
  const endsAtMsRef = useRef<number | null>(null);
  const clockOffsetMsRef = useRef<number>(0);
  const currentStageRef = useRef<0 | 1 | 2 | 3>(1);
  const participantIdRef = useRef<number>(0);
  const questionsRef = useRef<ClientQuestionPayload[]>([]);
  const stage0Ref = useRef(stage0Answers);
  const stage1Ref = useRef(stage1Answers);
  const stage2Ref = useRef(stage2Sql);
  const stage3CodeRef = useRef(stage3Code);
  const stage3CodeLockedRef = useRef(stage3CodeLocked);
  const stage3DefenseRef = useRef(stage3Defense);
  const dirtyQuestionsRef = useRef<Set<number>>(new Set());
  const draftVersionRef = useRef<Map<number, number>>(new Map());
  const replayRecordersRef = useRef<Map<number, ReplayRecorder>>(new Map());
  const replaySeqRef = useRef<Map<number, number>>(new Map());
  const antiCheatRef = useRef<AntiCheatMonitor | null>(null);
  const syncInFlightRef = useRef<boolean>(false);
  const syncPromiseRef = useRef<Promise<void> | null>(null);
  const syncQueuedRef = useRef<{ forceAllDrafts: boolean } | null>(null);
  const stageSubmitPromiseRef = useRef<Promise<void> | null>(null);
  const stage0ExpiryTriggeredRef = useRef<boolean>(false);
  const finalSubmitTriggeredRef = useRef<boolean>(false);
  const frozenRef = useRef<boolean>(false);

  const markQuestionDirty = useCallback((questionId: number) => {
    dirtyQuestionsRef.current.add(questionId);
    draftVersionRef.current.set(
      questionId,
      (draftVersionRef.current.get(questionId) ?? 0) + 1
    );
  }, []);

  useEffect(() => {
    stage0Ref.current = stage0Answers;
    stage1Ref.current = stage1Answers;
    stage2Ref.current = stage2Sql;
    stage3CodeRef.current = stage3Code;
    stage3CodeLockedRef.current = stage3CodeLocked;
    stage3DefenseRef.current = stage3Defense;
    currentStageRef.current = currentStage;
    participantIdRef.current = participantId;
    questionsRef.current = questions;
  }, [
    stage0Answers,
    stage1Answers,
    stage2Sql,
    stage3Code,
    stage3CodeLocked,
    stage3Defense,
    currentStage,
    participantId,
    questions,
  ]);

  const buildAnswersForStage = useCallback(
    (stage: 0 | 1 | 2 | 3, onlyDirty: boolean): CandidateAnswerInput[] => {
      const qs = questionsRef.current;
      const items: CandidateAnswerInput[] = [];

      for (const q of qs) {
        if (onlyDirty && !dirtyQuestionsRef.current.has(q.id)) {
          continue;
        }
        if (stage === 0 && q.stage === 0) {
          const selected = stage0Ref.current[q.id];
          if (selected) {
            items.push({
              questionId: q.id,
              answerPayload: { selectedOption: selected },
            });
          }
        } else if (stage === 1 && q.stage === 1) {
          const selected = stage1Ref.current[q.id];
          if (selected) {
            items.push({
              questionId: q.id,
              answerPayload: { selectedOption: selected },
            });
          }
        } else if (stage === 2 && q.stage === 2) {
          const sqlText = stage2Ref.current[q.id] ?? q.code ?? "";
          items.push({
            questionId: q.id,
            answerPayload: { sql: sqlText },
          });
        } else if (stage === 3 && q.stage === 3) {
          const codeText = stage3CodeRef.current[q.id] ?? q.code ?? "";
          const locked = Boolean(stage3CodeLockedRef.current[q.id]);
          const defenseChoice = stage3DefenseRef.current[q.id];
          items.push({
            questionId: q.id,
            answerPayload: locked
              ? { code: codeText, codeLocked: true }
              : { code: codeText },
            defenseAnswer: defenseChoice
              ? { selectedOption: defenseChoice }
              : null,
          });
        }
      }

      return items;
    },
    []
  );

  const hydrateStagePayload = useCallback(
    (payload: ArenaStagePayload, pid: number) => {
      currentStageRef.current = payload.stage;
      setCurrentStage(payload.stage);
      if (payload.hasKnowledgeStage !== undefined) {
        setHasKnowledgeStage(payload.hasKnowledgeStage);
      }
      if (payload.timerScope) {
        setTimerScope(payload.timerScope);
      } else {
        setTimerScope(payload.stage === 0 ? "knowledge" : "technical");
      }
      if (payload.stage > 0) {
        stage0ExpiryTriggeredRef.current = false;
        setStage0AutoAdvancing(false);
      }
      setQuestions(payload.questions);
      questionsRef.current = payload.questions;
      dirtyQuestionsRef.current.clear();
      draftVersionRef.current.clear();

      if (payload.endsAt) {
        endsAtMsRef.current = Date.parse(payload.endsAt);
      }
      clockOffsetMsRef.current = Date.parse(payload.serverNow) - Date.now();

      const draftMap = new Map(
        payload.drafts.map((d) => [d.questionId, d] as const)
      );

      if (payload.stage === 0) {
        const nextS0: Record<number, ChoiceId | undefined> = {};
        for (const q of payload.questions) {
          const draft = draftMap.get(q.id);
          const opt = draft?.answerPayload?.selectedOption;
          if (isChoiceId(opt)) {
            nextS0[q.id] = opt;
          }
        }
        setStage0Answers(nextS0);
      } else if (payload.stage === 1) {
        const nextS1: Record<number, ChoiceId | undefined> = {};
        for (const q of payload.questions) {
          const draft = draftMap.get(q.id);
          const opt = draft?.answerPayload?.selectedOption;
          if (isChoiceId(opt)) {
            nextS1[q.id] = opt;
          }
        }
        setStage1Answers(nextS1);
      } else if (payload.stage === 2) {
        void preloadSqlWasm();
        const nextS2: Record<number, string> = {};
        const nowMs = Date.now();
        for (const q of payload.questions) {
          const draft = draftMap.get(q.id);
          const savedSql =
            typeof draft?.answerPayload?.sql === "string"
              ? draft.answerPayload.sql
              : q.code;
          nextS2[q.id] = savedSql;
          replayRecordersRef.current.set(q.id, new ReplayRecorder(nowMs, savedSql));
          replaySeqRef.current.set(
            q.id,
            getInitialReplaySeqIndex(pid, q.id, Boolean(draft))
          );
        }
        setStage2Sql(nextS2);
      } else {
        const nextCode: Record<number, string> = {};
        const nextLocked: Record<number, boolean> = {};
        const nextDef: Record<number, ChoiceId | undefined> = {};
        const nextDefLocked: Record<number, boolean> = {};
        const nowMs = Date.now();

        for (const q of payload.questions) {
          const draft = draftMap.get(q.id);
          const savedCode =
            typeof draft?.answerPayload?.code === "string"
              ? draft.answerPayload.code
              : q.code;
          const isCodeLocked = Boolean(draft?.answerPayload?.codeLocked);
          const defOpt = draft?.defenseAnswer?.selectedOption;
          const validDef = isChoiceId(defOpt) ? defOpt : undefined;

          nextCode[q.id] = savedCode;
          nextLocked[q.id] = isCodeLocked;
          nextDef[q.id] = validDef;
          nextDefLocked[q.id] = Boolean(validDef);

          replayRecordersRef.current.set(q.id, new ReplayRecorder(nowMs, savedCode));
          replaySeqRef.current.set(
            q.id,
            getInitialReplaySeqIndex(pid, q.id, Boolean(draft))
          );
        }

        setStage3Code(nextCode);
        setStage3CodeLocked(nextLocked);
        setStage3Defense(nextDef);
        setStage3DefenseLocked(nextDefLocked);
      }
    },
    []
  );

  const lockFrozenScreen = useCallback((reason?: string | null) => {
    frozenRef.current = true;
    setFrozenReason(reason || "__DEFAULT_FROZEN__");
    antiCheatRef.current?.detach();
  }, []);

  const runSyncPass = useCallback(
    async (options: {
      forceAllDrafts: boolean;
      includeDrafts: boolean;
      allowEmptyHeartbeat: boolean;
    }): Promise<"ok" | "unauthorized" | "frozen" | "error"> => {
      const drafts = options.includeDrafts
        ? buildAnswersForStage(currentStageRef.current, !options.forceAllDrafts)
        : [];
      const sentDraftVersions = new Map<number, number>();
      for (const d of drafts) {
        sentDraftVersions.set(
          d.questionId,
          draftVersionRef.current.get(d.questionId) ?? 0
        );
      }

      const integrityEvents = antiCheatRef.current?.peekQueuedEvents() ?? [];
      const replayStreams: Array<{
        questionId: number;
        startSeqIndex: number;
        events: ReturnType<ReplayRecorder["peekEvents"]>;
      }> = [];
      for (const [questionId, recorder] of replayRecordersRef.current.entries()) {
        const events = recorder.peekEvents();
        if (events.length === 0) continue;
        replayStreams.push({
          questionId,
          startSeqIndex: replaySeqRef.current.get(questionId) ?? 0,
          events,
        });
      }

      const batches = buildSafeSyncBatches({
        drafts,
        integrityEvents,
        replayStreams,
        maxPayloadBytes: MAX_SAFE_SYNC_BYTES,
      });

      if (batches.length === 0) {
        if (!options.allowEmptyHeartbeat) {
          return "ok";
        }
        batches.push({ drafts: [], replayChunks: [], integrityEvents: [] });
      }

      for (const batch of batches) {
        const res = await fetch("/api/arena/sync", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(batch),
        });

        if (res.status === 401) {
          router.replace("/join");
          return "unauthorized";
        }

        const data = (await res.json().catch(() => ({}))) as {
          frozen?: boolean;
          endsAt?: string | null;
          error?: string;
        };

        if (data.frozen) {
          lockFrozenScreen(data.error);
          return "frozen";
        }

        if (!res.ok) {
          setSyncStatus("error");
          return "error";
        }

        if (data.endsAt) {
          endsAtMsRef.current = Date.parse(data.endsAt);
        }

        // Acknowledge only the drafts, integrity events, and replay chunks confirmed by this HTTP 200
        for (const draft of batch.drafts) {
          const currentVer = draftVersionRef.current.get(draft.questionId) ?? 0;
          if (currentVer === sentDraftVersions.get(draft.questionId)) {
            dirtyQuestionsRef.current.delete(draft.questionId);
          }
        }
        if (batch.integrityEvents.length > 0) {
          antiCheatRef.current?.acknowledgeQueuedEvents(
            batch.integrityEvents.length
          );
        }
        for (const chunk of batch.replayChunks) {
          replayRecordersRef.current
            .get(chunk.questionId)
            ?.acknowledgeEvents(chunk.events.length);
          const nextSeq = chunk.seqIndex + 1;
          replaySeqRef.current.set(chunk.questionId, nextSeq);
          saveReplaySeqIndex(participantIdRef.current, chunk.questionId, nextSeq);
        }
      }

      setSyncStatus("idle");
      return "ok";
    },
    [buildAnswersForStage, lockFrozenScreen, router]
  );

  const syncNow = useCallback(
    async (forceAllDrafts = false) => {
      if (frozenRef.current || finalSubmitTriggeredRef.current) return;
      if (syncInFlightRef.current) {
        syncQueuedRef.current = {
          forceAllDrafts:
            (syncQueuedRef.current?.forceAllDrafts ?? false) || forceAllDrafts,
        };
        if (syncPromiseRef.current) {
          await syncPromiseRef.current;
        }
        return;
      }

      const execute = async () => {
        syncInFlightRef.current = true;
        setSyncStatus("syncing");
        try {
          let nextForce = forceAllDrafts;
          while (true) {
            const outcome = await runSyncPass({
              forceAllDrafts: nextForce,
              includeDrafts: true,
              allowEmptyHeartbeat: true,
            });
            if (outcome !== "ok") {
              syncQueuedRef.current = null;
              break;
            }
            const queued = syncQueuedRef.current;
            syncQueuedRef.current = null;
            if (!queued || frozenRef.current || finalSubmitTriggeredRef.current) {
              break;
            }
            nextForce = queued.forceAllDrafts;
          }
        } catch {
          syncQueuedRef.current = null;
          setSyncStatus("error");
        } finally {
          syncInFlightRef.current = false;
          syncPromiseRef.current = null;
        }
      };

      const promise = execute();
      syncPromiseRef.current = promise;
      await promise;
    },
    [runSyncPass]
  );

  const finalizeExamination = useCallback(
    async (isAuto: boolean): Promise<{ ok: boolean; error?: string }> => {
      if (finalSubmitTriggeredRef.current || frozenRef.current) {
        return { ok: true };
      }
      finalSubmitTriggeredRef.current = true;
      setIsSubmitting(true);
      if (isAuto) {
        setAutoSubmitting(true);
      }

      try {
        // Wait for any in-flight stage transition (submit-stage + hydration)
        if (stageSubmitPromiseRef.current) {
          await stageSubmitPromiseRef.current.catch(() => undefined);
        }
        // Wait for any in-flight sync so acknowledgements never race
        if (syncPromiseRef.current) {
          await syncPromiseRef.current.catch(() => undefined);
        }
        syncQueuedRef.current = null;

        // Finalize any open away-durations and flush chunked replay/integrity batches
        antiCheatRef.current?.finalizeOngoingDurations();
        let syncResult: "ok" | "unauthorized" | "frozen" | "error" = "ok";
        try {
          syncResult = await runSyncPass({
            forceAllDrafts: false,
            includeDrafts: false,
            allowEmptyHeartbeat: false,
          });
        } catch {
          setSyncStatus("error");
          syncResult = "error";
        }

        if (syncResult === "error") {
          // One quick retry before final submit so transient blips don't drop final telemetry
          await new Promise((resolve) => setTimeout(resolve, 250));
          try {
            syncResult = await runSyncPass({
              forceAllDrafts: false,
              includeDrafts: false,
              allowEmptyHeartbeat: false,
            });
          } catch {
            setSyncStatus("error");
            syncResult = "error";
          }
        }

        if (syncResult === "unauthorized" || syncResult === "frozen") {
          return { ok: true };
        }

        const answers = buildAnswersForStage(currentStageRef.current, false);
        const res = await fetch("/api/arena/submit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ answers }),
        });

        if (res.status === 401) {
          router.replace("/join");
          return { ok: true };
        }

        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          frozen?: boolean;
          error?: string;
        };

        if (data.frozen) {
          lockFrozenScreen(data.error);
          return { ok: true };
        }

        if (res.ok && data.ok) {
          antiCheatRef.current?.detach();
          router.replace("/submitted");
          return { ok: true };
        }

        const errorMsg =
          data.error ||
          pickText(
            localeRef.current,
            "Gagal mengirim ujian. Silakan klik Kirim lagi.",
            "Unable to submit exam. Please click Submit again."
          );
        finalSubmitTriggeredRef.current = false;
        setAutoSubmitting(false);
        setNotice({
          eventType: "window_blur",
          severity: "medium",
          message: errorMsg,
          atMs: Date.now(),
        });
        return { ok: false, error: errorMsg };
      } finally {
        setIsSubmitting(false);
      }
    },
    [buildAnswersForStage, lockFrozenScreen, router, runSyncPass]
  );

  // Initial session + stage load
  useEffect(() => {
    let cancelled = false;

    const init = async () => {
      try {
        const statusRes = await fetch("/api/arena/status", { cache: "no-store" });
        if (cancelled) return;

        if (statusRes.status === 401) {
          router.replace("/join");
          return;
        }

        if (!statusRes.ok) {
          setLoadError(
            pickText(
              localeRef.current,
              "Gagal memuat status ujian.",
              "Failed to load examination status."
            )
          );
          setLoading(false);
          return;
        }

        const statusData = (await statusRes.json()) as ArenaStatusPayload;
        if (cancelled) return;

        setBatchTitle(statusData.title || "The Trial");
        setBatchSubtitle(statusData.subtitle || "");
        setHasKnowledgeStage(Boolean(statusData.hasKnowledgeStage));
        if (statusData.timerScope) {
          setTimerScope(statusData.timerScope);
        }
        setParticipantId(statusData.participant.id);
        setParticipantName(statusData.participant.name);

        if (statusData.frozen || statusData.participant.status === "frozen") {
          lockFrozenScreen(statusData.participant.disqualifiedReason);
          setLoading(false);
          return;
        }

        if (statusData.participant.status === "submitted") {
          router.replace("/submitted");
          return;
        }

        if (
          statusData.batchStatus === "lobby" ||
          statusData.batchStatus === "draft"
        ) {
          router.replace("/lobby");
          return;
        }

        if (statusData.batchStatus === "ended") {
          participantIdRef.current = statusData.participant.id;
          currentStageRef.current =
            statusData.participant.currentStage === 0
              ? 0
              : statusData.participant.currentStage === 2
                ? 2
                : statusData.participant.currentStage === 3
                  ? 3
                  : 1;
          setLoading(false);
          const outcome = await finalizeExamination(true);
          if (!outcome.ok && !cancelled && !frozenRef.current) {
            setLoadError(
              outcome.error ||
                pickText(
                  localeRef.current,
                  "Batch ujian ini telah berakhir dan waktu pengiriman sudah ditutup.",
                  "This examination batch has ended and the submission window has closed."
                )
            );
          }
          return;
        }

        const stageRes = await fetch("/api/arena/stage", { cache: "no-store" });
        if (cancelled) return;

        if (stageRes.status === 401) {
          router.replace("/join");
          return;
        }

        if (!stageRes.ok) {
          const err = (await stageRes.json().catch(() => ({}))) as {
            error?: string;
            frozen?: boolean;
            submitted?: boolean;
          };
          if (err.frozen) {
            lockFrozenScreen(err.error);
            setLoading(false);
            return;
          }
          if (err.submitted) {
            router.replace("/submitted");
            return;
          }
          setLoadError(
            err.error ||
              pickText(
                localeRef.current,
                "Tidak dapat membuka tahap ujian yang aktif.",
                "Unable to open active stage."
              )
          );
          setLoading(false);
          return;
        }

        const stageData = (await stageRes.json()) as ArenaStagePayload;
        if (cancelled) return;
        hydrateStagePayload(stageData, statusData.participant.id);
        setLoading(false);
      } catch {
        if (!cancelled) {
          setLoadError(
            pickText(
              localeRef.current,
              "Gangguan jaringan saat memuat Arena.",
              "Network error while initializing Arena."
            )
          );
          setLoading(false);
        }
      }
    };

    void init();
    return () => {
      cancelled = true;
    };
  }, [finalizeExamination, hydrateStagePayload, lockFrozenScreen, router]);

  // Mount AntiCheatMonitor once loaded and not frozen or errored
  useEffect(() => {
    if (loading || frozenReason || loadError) return;

    const rafId = requestAnimationFrame(() => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    });
    const monitor = new AntiCheatMonitor({
      enabled: true,
      highSeverityDebounceMs: 2000,
      getLocale: () => localeRef.current,
      onHighSeverityFlush: () => {
        void syncNow(false);
      },
      onNotice: (n) => setNotice(n),
      onFullscreenStateChange: (fs) => setIsFullscreen(fs),
    });
    antiCheatRef.current = monitor;
    monitor.attach();

    return () => {
      cancelAnimationFrame(rafId);
      monitor.detach();
      if (antiCheatRef.current === monitor) {
        antiCheatRef.current = null;
      }
    };
  }, [frozenReason, loadError, loading, syncNow]);

  // Jittered 12-18s periodic sync + status check
  useEffect(() => {
    if (loading || frozenReason || loadError) return;

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const loop = async () => {
      await syncNow(false);
      if (cancelled || frozenRef.current || finalSubmitTriggeredRef.current) return;

      // Also check status to catch Proctor manual freeze or early batch end promptly
      try {
        const res = await fetch("/api/arena/status", { cache: "no-store" });
        if (res.status === 401) {
          router.replace("/join");
          return;
        }
        if (res.ok) {
          const status = (await res.json()) as ArenaStatusPayload;
          if (status.frozen || status.participant.status === "frozen") {
            lockFrozenScreen(status.participant.disqualifiedReason);
            return;
          }
          if (status.participant.status === "submitted") {
            router.replace("/submitted");
            return;
          }
          if (status.endsAt) {
            endsAtMsRef.current = Date.parse(status.endsAt);
          }
          if (status.timerScope) {
            setTimerScope(status.timerScope);
          }
          clockOffsetMsRef.current = Date.parse(status.serverNow) - Date.now();

          if (
            status.participant.currentStage > currentStageRef.current &&
            status.batchStatus === "running" &&
            !stageSubmitPromiseRef.current
          ) {
            const stageRes = await fetch("/api/arena/stage", { cache: "no-store" });
            if (stageRes.ok) {
              const stagePayload = (await stageRes.json()) as ArenaStagePayload;
              hydrateStagePayload(stagePayload, participantIdRef.current);
            }
          }

          if (status.batchStatus === "ended" && !finalSubmitTriggeredRef.current) {
            void finalizeExamination(true);
            return;
          }
        }
      } catch {
        // Ignore transient status poll error
      }

      if (!cancelled) {
        const jitterMs = 12_000 + Math.floor(Math.random() * 6000);
        timer = setTimeout(loop, jitterMs);
      }
    };

    const initialJitterMs = 12_000 + Math.floor(Math.random() * 6000);
    timer = setTimeout(loop, initialJitterMs);

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [finalizeExamination, frozenReason, hydrateStagePayload, loadError, loading, lockFrozenScreen, router, syncNow]);

  const handleStageSubmit = useCallback(async (stage: 0 | 1 | 2) => {
    if (isSubmitting || frozenRef.current || stageSubmitPromiseRef.current) return;
    const run = (async () => {
      setIsSubmitting(true);
      try {
        await syncNow(false);
        const answers = buildAnswersForStage(stage, false);
        const res = await fetch("/api/arena/submit-stage", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ stage, answers }),
        });

        if (res.status === 401) {
          router.replace("/join");
          return;
        }

        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          frozen?: boolean;
          error?: string;
        };

        if (data.frozen) {
          lockFrozenScreen(data.error);
          return;
        }

        if (!res.ok || !data.ok) {
          const fallbackStageRes = await fetch("/api/arena/stage", { cache: "no-store" });
          if (fallbackStageRes.ok) {
            const fallbackPayload = (await fallbackStageRes.json()) as ArenaStagePayload;
            if (fallbackPayload.stage > stage) {
              hydrateStagePayload(fallbackPayload, participantIdRef.current);
              return;
            }
          }

          if (stage === 0) {
            stage0ExpiryTriggeredRef.current = false;
            setStage0AutoAdvancing(false);
          }
          setNotice({
            eventType: "window_blur",
            severity: "medium",
            message:
              data.error ||
              pickText(
                localeRef.current,
                "Tidak dapat mengunci tahap. Silakan coba lagi.",
                "Could not lock stage. Please retry."
              ),
            atMs: Date.now(),
          });
          return;
        }

        const nextStageRes = await fetch("/api/arena/stage", { cache: "no-store" });
        if (nextStageRes.ok) {
          const nextPayload = (await nextStageRes.json()) as ArenaStagePayload;
          hydrateStagePayload(nextPayload, participantIdRef.current);
        } else if (stage === 0) {
          stage0ExpiryTriggeredRef.current = false;
          setStage0AutoAdvancing(false);
        }
      } finally {
        setIsSubmitting(false);
      }
    })();

    stageSubmitPromiseRef.current = run;
    try {
      await run;
    } finally {
      if (stageSubmitPromiseRef.current === run) {
        stageSubmitPromiseRef.current = null;
      }
    }
  }, [buildAnswersForStage, hydrateStagePayload, isSubmitting, lockFrozenScreen, router, syncNow]);

  // Authoritative 250ms countdown clock + Stage 0 auto-advance / final auto-submit at 00:00
  useEffect(() => {
    if (loading || frozenReason || loadError) return;

    let autoAdvanceTimer: ReturnType<typeof setTimeout> | null = null;
    let autoSubmitTimer: ReturnType<typeof setTimeout> | null = null;
    const interval = setInterval(() => {
      if (endsAtMsRef.current === null || frozenRef.current) return;

      const serverNowApprox = Date.now() + clockOffsetMsRef.current;
      const rem = Math.max(0, endsAtMsRef.current - serverNowApprox);
      setRemainingMs(rem);

      if (rem === 0) {
        if (
          currentStageRef.current === 0 &&
          !stage0ExpiryTriggeredRef.current &&
          autoAdvanceTimer === null
        ) {
          stage0ExpiryTriggeredRef.current = true;
          setStage0AutoAdvancing(true);
          const jitterMs = Math.floor(Math.random() * 1200);
          autoAdvanceTimer = setTimeout(() => {
            autoAdvanceTimer = null;
            void handleStageSubmit(0);
          }, jitterMs);
        } else if (
          currentStageRef.current >= 1 &&
          !finalSubmitTriggeredRef.current &&
          autoSubmitTimer === null
        ) {
          setAutoSubmitting(true);
          const jitterMs = Math.floor(Math.random() * 2501);
          autoSubmitTimer = setTimeout(() => {
            void finalizeExamination(true);
          }, jitterMs);
        }
      }
    }, 250);

    return () => {
      clearInterval(interval);
      if (autoAdvanceTimer !== null) clearTimeout(autoAdvanceTimer);
      if (autoSubmitTimer !== null) clearTimeout(autoSubmitTimer);
    };
  }, [finalizeExamination, frozenReason, handleStageSubmit, loadError, loading]);

  if (loading) {
    return (
      <main className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex items-center justify-center p-6">
        <div className="flex items-center gap-3 font-mono text-sm text-[var(--text-secondary)]">
          <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-focus)]" />
          <span>{t("Menyiapkan Dark Arena...", "Initializing Dark Arena...")}</span>
        </div>
      </main>
    );
  }

  if (frozenReason) {
    return (
      <main className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex items-center justify-center p-6">
        <div className="w-full max-w-lg rounded-md border border-[var(--status-danger)]/60 bg-[var(--bg-surface)] p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 text-[var(--status-danger)]">
              <ShieldAlert className="h-6 w-6 shrink-0" />
              <h1 className="text-lg font-semibold">
                {t("Ujian Terkunci — Sesi Dibekukan", "Examination Locked — Session Frozen")}
              </h1>
            </div>
            <LanguageToggle />
          </div>
          <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
            {frozenReason === "__DEFAULT_FROZEN__"
              ? t(
                  "Sesi ujian Anda telah dibekukan oleh Proctor. Silakan lapor di ruang Zoom.",
                  "Your examination session has been frozen by the Proctor. Please check in on Zoom."
                )
              : frozenReason}
          </p>
          <div className="rounded border border-[var(--border-hairline)] bg-[#090B0E] p-3 font-mono text-xs text-[var(--text-muted)]">
            {t("Peserta", "Candidate")}: {participantName} · {t("Akses ditangguhkan oleh Proctor.", "Access suspended by Proctor.")}
          </div>
        </div>
      </main>
    );
  }

  if (loadError) {
    return (
      <main className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex items-center justify-center p-6">
        <div className="w-full max-w-md rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h1 className="text-base font-semibold text-[var(--status-danger)]">
              {t("Arena Tidak Tersedia", "Arena Unavailable")}
            </h1>
            <LanguageToggle />
          </div>
          <p className="text-sm text-[var(--text-secondary)]">{loadError}</p>
          <button
            type="button"
            onClick={() => router.replace("/join")}
            className="rounded bg-[var(--bg-elevated)] border border-[var(--border-hairline)] px-4 py-2 text-xs font-medium text-[var(--text-primary)]"
          >
            {t("Kembali ke Halaman Masuk", "Return to Entry")}
          </button>
        </div>
      </main>
    );
  }

  const timerColor =
    remainingMs !== null && remainingMs <= 30_000
      ? "border-[var(--status-danger)]/60 bg-[var(--status-danger)]/15 text-[var(--status-danger)]"
      : remainingMs !== null && remainingMs <= 120_000
        ? "border-[var(--status-warn)]/60 bg-[var(--status-warn)]/15 text-[var(--status-warn)]"
        : "border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-primary)]";

  const stepperItems = hasKnowledgeStage
    ? ([
        { num: 0, label: t("1. Wawasan Kerja & RS", "1. Workplace & RS") },
        { num: 1, label: t("2. Kanvas & Logika", "2. Canvas & Logic") },
        { num: 2, label: t("3. Query SQL Klinik", "3. Clinic SQL") },
        { num: 3, label: t("4. Debug AI & Defense", "4. AI Debug & Defense") },
      ] as const)
    : ([
        { num: 1, label: t("1. Kanvas & Logika", "1. Canvas & Logic") },
        { num: 2, label: t("2. Query SQL Klinik", "2. Clinic SQL") },
        { num: 3, label: t("3. Debug JS & Defense", "3. JS Debug & Defense") },
      ] as const);

  return (
    <main className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col">
      {/* Sticky top bar */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] font-mono text-xs font-semibold text-[var(--accent-focus)]">
              TT
            </span>
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold text-[var(--text-primary)]">
                {batchTitle}
              </div>
              <div className="truncate font-mono text-[11px] text-[var(--text-muted)]">
                {participantName}
                {batchSubtitle ? ` · ${batchSubtitle}` : ""}
              </div>
            </div>
          </div>

          {/* Monotonic Stage Stepper */}
          <nav
            aria-label={t("Tahapan Ujian", "Examination Stages")}
            className="hidden md:flex items-center gap-2 font-mono text-xs"
          >
            {stepperItems.map((s) => {
              const isCurrent = currentStage === s.num;
              const isCompleted = currentStage > s.num;
              return (
                <div
                  key={s.num}
                  className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1 ${
                    isCurrent
                      ? "border-[var(--accent-focus)] bg-[var(--accent-focus)]/15 text-[var(--text-primary)]"
                      : isCompleted
                        ? "border-[var(--status-clean)]/40 bg-[var(--status-clean)]/10 text-[var(--status-clean)]"
                        : "border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-muted)]"
                  }`}
                >
                  {isCompleted ? (
                    <CheckCircle2 className="h-3 w-3" />
                  ) : !isCurrent ? (
                    <Lock className="h-3 w-3" />
                  ) : null}
                  <span>{s.label}</span>
                </div>
              );
            })}
          </nav>

          {/* Sync, Fullscreen, Language, Authoritative Countdown */}
          <div className="flex items-center gap-2.5">
            <span
              className="hidden sm:inline-flex items-center gap-1 font-mono text-[11px] text-[var(--text-muted)]"
              title={t("Sinkronisasi Telemetri & Draf", "Telemetry & Draft Sync")}
            >
              <Wifi
                className={`h-3 w-3 ${
                  syncStatus === "error"
                    ? "text-[var(--status-danger)]"
                    : syncStatus === "syncing"
                      ? "text-[var(--accent-focus)]"
                      : "text-[var(--status-clean)]"
                }`}
              />
              <span>
                {syncStatus === "syncing"
                  ? t("Menyinkronkan", "Syncing")
                  : syncStatus === "error"
                    ? t("Coba Lagi", "Retry Sync")
                    : t("Tersinkron", "Synced")}
              </span>
            </span>

            {!isFullscreen && (
              <button
                type="button"
                onClick={() => {
                  void document.documentElement.requestFullscreen?.().catch(() => undefined);
                }}
                className="inline-flex items-center gap-1 rounded border border-[var(--status-warn)]/50 bg-[var(--status-warn)]/15 px-2.5 py-1 font-mono text-[11px] text-[var(--status-warn)] hover:bg-[var(--status-warn)]/25"
              >
                <Expand className="h-3 w-3" />
                <span className="hidden sm:inline">Fullscreen</span>
              </button>
            )}

            <LanguageToggle />

            <div
              className={`inline-flex items-center gap-1.5 rounded border px-3 py-1 font-mono text-sm font-semibold tabular-nums ${timerColor}`}
            >
              <Clock className="h-3.5 w-3.5" />
              {hasKnowledgeStage && (
                <span className="rounded bg-black/25 px-1.5 py-0.5 text-[10px] uppercase tracking-wider opacity-85">
                  {timerScope === "knowledge"
                    ? t("WAWASAN", "KNOWLEDGE")
                    : t("TEKNIS", "TECH")}
                </span>
              )}
              <span>
                {remainingMs === null ? "--:--" : formatClock(remainingMs)}
              </span>
            </div>
          </div>
        </div>
      </header>

      {/* Non-blocking warning banner */}
      {notice && (
        <div className="border-b border-[var(--status-warn)]/30 bg-[var(--status-warn)]/10 px-4 py-2">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 text-xs text-[var(--status-warn)]">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <span>{notice.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="font-mono text-[11px] underline hover:opacity-80"
            >
              {t("Tutup", "Dismiss")}
            </button>
          </div>
        </div>
      )}

      {/* Stage Workspace */}
      <div className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
        {currentStage === 0 && (
          <Stage0KnowledgeView
            questions={questions as ClientStage0QuestionPayload[]}
            answers={stage0Answers}
            watermarkText={`THE TRIAL · #${participantId} · ${participantName}`}
            onSelectAnswer={(questionId, choice) => {
              markQuestionDirty(questionId);
              setStage0Answers((prev) => ({ ...prev, [questionId]: choice }));
            }}
            onCanaryTriggered={() => {
              antiCheatRef.current?.reportCanaryTriggered({
                stage: currentStageRef.current,
              });
            }}
            onSubmitStage={() => handleStageSubmit(0)}
            isSubmitting={isSubmitting}
          />
        )}

        {currentStage === 1 && (
          <Stage1View
            questions={questions as ClientStage1QuestionPayload[]}
            answers={stage1Answers}
            displayStageNumber={hasKnowledgeStage ? 2 : 1}
            onSelectAnswer={(questionId, choice) => {
              markQuestionDirty(questionId);
              setStage1Answers((prev) => ({ ...prev, [questionId]: choice }));
            }}
            onCanaryTriggered={() => {
              antiCheatRef.current?.reportCanaryTriggered({
                stage: currentStageRef.current,
              });
            }}
            onSubmitStage={() => handleStageSubmit(1)}
            isSubmitting={isSubmitting}
          />
        )}

        {currentStage === 2 && (
          <Stage2SqlView
            questions={questions as ClientStage2QuestionPayload[]}
            sqlByQuestion={stage2Sql}
            displayStageNumber={hasKnowledgeStage ? 3 : 2}
            onChangeSql={(questionId, prevSql, nextSql, options) => {
              markQuestionDirty(questionId);
              setStage2Sql((prev) => ({ ...prev, [questionId]: nextSql }));
              const nowMs = Date.now();
              replayRecordersRef.current.get(questionId)?.recordChange(nextSql, nowMs);
              if (options?.isReset) {
                antiCheatRef.current?.resetTracker(questionId, nowMs);
              } else {
                antiCheatRef.current?.recordEditorInput(
                  questionId,
                  prevSql,
                  nextSql,
                  nowMs
                );
              }
            }}
            onSubmitStage={() => handleStageSubmit(2)}
            isSubmitting={isSubmitting}
          />
        )}

        {currentStage === 3 && (
          <Stage3DebugView
            questions={questions as ClientStage3QuestionPayload[]}
            codeByQuestion={stage3Code}
            codeLockedByQuestion={stage3CodeLocked}
            defenseByQuestion={stage3Defense}
            defenseLockedByQuestion={stage3DefenseLocked}
            displayStageNumber={hasKnowledgeStage ? 4 : 3}
            onChangeCode={(questionId, prevCode, nextCode, options) => {
              markQuestionDirty(questionId);
              setStage3Code((prev) => ({ ...prev, [questionId]: nextCode }));
              const nowMs = Date.now();
              replayRecordersRef.current.get(questionId)?.recordChange(nextCode, nowMs);
              if (options?.isReset) {
                antiCheatRef.current?.resetTracker(questionId, nowMs);
              } else {
                antiCheatRef.current?.recordEditorInput(
                  questionId,
                  prevCode,
                  nextCode,
                  nowMs
                );
              }
            }}
            onLockCode={async (questionId) => {
              markQuestionDirty(questionId);
              stage3CodeLockedRef.current = {
                ...stage3CodeLockedRef.current,
                [questionId]: true,
              };
              setStage3CodeLocked((prev) => ({ ...prev, [questionId]: true }));
              await syncNow(false);
            }}
            onSelectDefense={(questionId, choice) => {
              markQuestionDirty(questionId);
              setStage3Defense((prev) => ({ ...prev, [questionId]: choice }));
            }}
            onCompleteDefense={async (questionId) => {
              markQuestionDirty(questionId);
              setStage3DefenseLocked((prev) => ({ ...prev, [questionId]: true }));
              await syncNow(false);
            }}
            onSubmitExam={async () => {
              await finalizeExamination(false);
            }}
            isSubmitting={isSubmitting}
          />
        )}
      </div>

      {/* Stage 0 -> Technical Transition Overlay */}
      {stage0AutoAdvancing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4">
          <div className="w-full max-w-sm rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 text-center space-y-3">
            <Loader2 className="mx-auto h-6 w-6 animate-spin text-[var(--accent-focus)]" />
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              {t(
                "Waktu Babak 1 Habis — Lanjut ke Babak Teknis",
                "Stage 1 Time Expired — Advancing to Technical Stages"
              )}
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              {t(
                "Mengunci jawaban Babak 1 Wawasan Anda dan memulai timer Babak Teknis...",
                "Locking your Stage 1 answers and starting the Technical Stages timer..."
              )}
            </p>
          </div>
        </div>
      )}

      {/* 00:00 Auto-Submit Lockout Overlay */}
      {autoSubmitting && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4">
          <div className="w-full max-w-sm rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 text-center space-y-3">
            <Loader2 className="mx-auto h-6 w-6 animate-spin text-[var(--accent-focus)]" />
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              {t("Waktu Habis — Mengirim Ujian", "Time Expired — Submitting Examination")}
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              {t(
                "Menyinkronkan jawaban akhir Anda dan menutup sesi ujian...",
                "Synchronizing your final answers and closing the session..."
              )}
            </p>
          </div>
        </div>
      )}
    </main>
  );
}
