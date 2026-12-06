import { z } from "zod";
import type { IntegrityEventType } from "@/lib/trial/trust-score";

export const INTEGRITY_EVENT_TYPES = [
  "window_blur",
  "tab_switch",
  "fullscreen_exit",
  "paste_attempt",
  "drop_attempt",
  "copy_attempt",
  "context_menu",
  "devtools_or_shortcut",
  "canary_triggered",
  "burst_typing_anomaly",
] as const satisfies readonly IntegrityEventType[];

export const joinRequestSchema = z.object({
  token: z.string().trim().min(4, "Access token is required").max(64),
});

export const syncDraftItemSchema = z.object({
  questionId: z.number().int().positive(),
  answerPayload: z.record(z.string(), z.unknown()).optional(),
  defenseAnswer: z.record(z.string(), z.unknown()).nullable().optional(),
});

export const syncReplayChunkSchema = z.object({
  questionId: z.number().int().positive(),
  seqIndex: z.number().int().min(0).max(100_000),
  events: z.array(z.unknown()).max(500),
});

export const syncIntegrityEventSchema = z.object({
  eventType: z.enum(INTEGRITY_EVENT_TYPES),
  durationMs: z.number().int().min(0).max(3_600_000).optional().default(0),
  metadata: z.record(z.string(), z.unknown()).nullable().optional(),
});

export const arenaSyncSchema = z.object({
  drafts: z.array(syncDraftItemSchema).max(50).optional().default([]),
  replayChunks: z.array(syncReplayChunkSchema).max(20).optional().default([]),
  integrityEvents: z
    .array(syncIntegrityEventSchema)
    .max(50)
    .optional()
    .default([]),
});

export const candidateAnswerInputSchema = z.object({
  questionId: z.number().int().positive(),
  answerPayload: z.record(z.string(), z.unknown()).optional(),
  defenseAnswer: z.record(z.string(), z.unknown()).nullable().optional(),
});

export const submitStageSchema = z.object({
  stage: z.union([z.literal(0), z.literal(1), z.literal(2)]),
  answers: z.array(candidateAnswerInputSchema).max(50).optional().default([]),
});

export const finalSubmitSchema = z.object({
  answers: z.array(candidateAnswerInputSchema).max(50).optional().default([]),
});

export type CandidateAnswerInput = z.infer<typeof candidateAnswerInputSchema>;
export type ArenaSyncInput = z.infer<typeof arenaSyncSchema>;
