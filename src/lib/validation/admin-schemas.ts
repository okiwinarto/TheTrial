import crypto from "node:crypto";
import { z } from "zod";
import type { BatchStatus } from "@/lib/cache/batch-status";
import type {
  ChoiceId,
  QuestionConfig,
  Stage0QuestionConfig,
  Stage1QuestionConfig,
  Stage3QuestionConfig,
} from "@/lib/seed/default-questions";

export const adminLoginSchema = z.object({
  password: z.string().min(1, "Password is required").max(256),
});

export const createBatchSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(200),
  subtitle: z.string().trim().max(300).optional().default(""),
  slug: z
    .string()
    .trim()
    .min(2, "Slug must be at least 2 characters")
    .max(120)
    .regex(/^[a-z0-9-]+$/i, "Slug must contain only letters, numbers, and hyphens")
    .optional(),
  durationSeconds: z.number().int().min(60).max(7200).optional().default(1500),
  knowledgeDurationSeconds: z.number().int().min(0).max(3600).optional(),
  questionBankPreset: z
    .enum(["intern_4stage_rs_v3", "intern_fullstack_ai_v2", "legacy_clinic_v1"])
    .optional()
    .default("intern_4stage_rs_v3"),
  cloneFromBatchId: z.number().int().positive().optional(),
});

export const batchActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("open_lobby") }),
  z.object({ action: z.literal("start") }),
  z.object({
    action: z.literal("extend"),
    minutes: z.number().int().min(1, "Extension must be 1-15 minutes").max(15, "Extension must be 1-15 minutes"),
  }),
  z.object({ action: z.literal("end") }),
  z.object({
    action: z.literal("update"),
    title: z.string().trim().min(1).max(200).optional(),
    subtitle: z.string().trim().max(300).optional(),
    durationSeconds: z.number().int().min(60).max(7200).optional(),
    knowledgeDurationSeconds: z.number().int().min(0).max(3600).optional(),
  }),
]);

export type BatchActionInput = z.infer<typeof batchActionSchema>;

export const bulkParticipantItemSchema = z.object({
  name: z.string().trim().min(1).max(160),
  email: z.string().trim().email().max(200),
  affiliation: z.string().trim().max(200).optional().default(""),
});

export const bulkParticipantsSchema = z
  .object({
    csvText: z.string().max(250_000).optional(),
    participants: z.array(bulkParticipantItemSchema).min(1).max(500).optional(),
  })
  .refine(
    (data) => Boolean(data.csvText?.trim()) || (data.participants && data.participants.length > 0),
    { message: "Provide csvText or a non-empty participants list" }
  );

const paramValueSchema = z.union([z.string().max(120), z.number().finite()]);
const paramsRecordSchema = z.record(z.string().min(1).max(64), paramValueSchema);

const choiceIdSchema = z.enum(["A", "B", "C", "D", "E", "F"]);

const stage1OptionSchema = z.object({
  id: choiceIdSchema,
  labelTemplate: z.string().trim().min(1).max(500),
});

const stage1VariantSchema = z.object({
  params: paramsRecordSchema,
  answerOption: choiceIdSchema,
});

function hasValidChoiceSet(options: ReadonlyArray<{ id: ChoiceId }>): boolean {
  const ids = new Set(options.map((o) => o.id));
  if (options.length === 4 && ids.size === 4) {
    return ids.has("A") && ids.has("B") && ids.has("C") && ids.has("D");
  }
  if (options.length === 6 && ids.size === 6) {
    return (
      ids.has("A") &&
      ids.has("B") &&
      ids.has("C") &&
      ids.has("D") &&
      ids.has("E") &&
      ids.has("F")
    );
  }
  return false;
}

export const questionUpdateSchema = z
  .object({
    id: z.number().int().positive(),
    title: z.string().trim().min(1).max(240).optional(),
    promptTemplate: z.string().trim().min(1).max(8000).optional(),
    points: z.number().finite().gt(0, "Points must be greater than 0").max(100).optional(),
    isActive: z.boolean().optional(),
    variantParams: z.array(paramsRecordSchema).min(1).max(20).optional(),
    // Stage 0 & Stage 1 MC fields:
    codeTemplate: z.string().max(12_000).optional(),
    language: z.enum(["javascript", "php", "html-css", "general"]).optional(),
    pillar: z.string().trim().min(1).max(64).optional(),
    options: z
      .array(stage1OptionSchema)
      .min(4)
      .max(6)
      .refine(hasValidChoiceSet, {
        message: "Options must include unique IDs A–D (4) or A–F (6)",
      })
      .optional(),
    variantPool: z.array(stage1VariantSchema).min(1).max(20).optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.options && data.variantPool) {
      const validIds = new Set(data.options.map((o) => o.id));
      for (const [idx, v] of data.variantPool.entries()) {
        if (!validIds.has(v.answerOption)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["variantPool", idx, "answerOption"],
            message: `Answer option "${v.answerOption}" is not present in options`,
          });
        }
      }
    }
  });

export const questionCreateStage1Schema = z
  .object({
    stage: z.union([z.literal(0), z.literal(1)]).optional().default(1),
    orderIndex: z.number().int().positive().optional(),
    title: z.string().trim().min(1).max(240),
    promptTemplate: z.string().trim().min(1).max(8000),
    codeTemplate: z.string().max(12_000).optional().default(""),
    language: z.enum(["javascript", "php", "html-css", "general"]),
    pillar: z.string().trim().min(1).max(64).optional(),
    points: z.number().finite().gt(0, "Points must be greater than 0").max(100).default(5),
    isActive: z.boolean().optional().default(true),
    options: z
      .array(stage1OptionSchema)
      .min(4)
      .max(6)
      .refine(hasValidChoiceSet, {
        message: "Options must include unique IDs A–D (4) or A–F (6)",
      }),
    variantPool: z.array(stage1VariantSchema).min(1).max(20),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.stage === 1 && data.codeTemplate.trim().length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["codeTemplate"],
        message: "Code snippet is required for Stage 1 code questions",
      });
    }
    if (data.stage === 1 && data.language === "general") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["language"],
        message: "Stage 1 requires javascript, php, or html-css",
      });
    }
    const validIds = new Set(data.options.map((o) => o.id));
    for (const [idx, v] of data.variantPool.entries()) {
      if (!validIds.has(v.answerOption)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["variantPool", idx, "answerOption"],
          message: `Answer option "${v.answerOption}" is not present in options`,
        });
      }
    }
  });

export const participantActionSchema = z.object({
  action: z.enum(["reset_device_lock", "freeze", "unfreeze"]),
  reason: z.string().trim().max(500).optional(),
});

export interface BatchLifecycleState {
  status: BatchStatus;
  durationSeconds: number;
  knowledgeDurationSeconds?: number;
  startedAt: Date | null;
  endsAt: Date | null;
  title: string;
  subtitle: string;
}

export interface BatchTransitionPatch {
  status?: BatchStatus;
  durationSeconds?: number;
  knowledgeDurationSeconds?: number;
  startedAt?: Date | null;
  endsAt?: Date | null;
  title?: string;
  subtitle?: string;
}

/**
 * Computes and validates a batch lifecycle state transition (`draft -> lobby -> running -> ended`).
 */
export function resolveBatchTransition(
  current: BatchLifecycleState,
  input: BatchActionInput,
  now: Date = new Date()
): { ok: true; patch: BatchTransitionPatch } | { ok: false; error: string } {
  switch (input.action) {
    case "open_lobby": {
      if (current.status !== "draft") {
        return {
          ok: false,
          error: `Cannot open lobby from "${current.status}" status`,
        };
      }
      return { ok: true, patch: { status: "lobby" } };
    }

    case "start": {
      if (current.status !== "draft" && current.status !== "lobby") {
        return {
          ok: false,
          error: `Cannot start trial from "${current.status}" status`,
        };
      }
      const totalSeconds =
        (current.knowledgeDurationSeconds ?? 0) + current.durationSeconds;
      const endsAt = new Date(now.getTime() + totalSeconds * 1000);
      return {
        ok: true,
        patch: {
          status: "running",
          startedAt: now,
          endsAt,
        },
      };
    }

    case "extend": {
      if (current.status !== "running") {
        return {
          ok: false,
          error: "Can only extend time while batch is running",
        };
      }
      const addMs = input.minutes * 60_000;
      const baseMs = Math.max(now.getTime(), current.endsAt?.getTime() ?? now.getTime());
      return {
        ok: true,
        patch: {
          endsAt: new Date(baseMs + addMs),
          durationSeconds: current.durationSeconds + input.minutes * 60,
        },
      };
    }

    case "end": {
      if (current.status !== "lobby" && current.status !== "running") {
        return {
          ok: false,
          error: `Cannot end trial from "${current.status}" status`,
        };
      }
      return {
        ok: true,
        patch: {
          status: "ended",
          endsAt: now,
        },
      };
    }

    case "update": {
      const patch: BatchTransitionPatch = {};
      if (input.durationSeconds !== undefined) {
        if (current.status !== "draft" && current.status !== "lobby") {
          return {
            ok: false,
            error: "Duration can only be updated while batch is in draft or lobby",
          };
        }
        patch.durationSeconds = input.durationSeconds;
      }
      if (input.knowledgeDurationSeconds !== undefined) {
        if (current.status !== "draft" && current.status !== "lobby") {
          return {
            ok: false,
            error:
              "Knowledge duration can only be updated while batch is in draft or lobby",
          };
        }
        patch.knowledgeDurationSeconds = input.knowledgeDurationSeconds;
      }
      if (input.title !== undefined) patch.title = input.title;
      if (input.subtitle !== undefined) patch.subtitle = input.subtitle;
      return { ok: true, patch };
    }
  }
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const SAFE_SQL_LABEL_RE = /^[a-zA-Z0-9_-]+$/;

function isValidIsoDate(raw: string): boolean {
  if (!ISO_DATE_RE.test(raw)) return false;
  const parsed = new Date(`${raw}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(raw);
}

/**
 * Safely overrides existing seed parameter values on Stage 1-3 questions without mutating
 * SQL dataset schemas, reference SQL templates, or JS hidden test harnesses.
 */
export function applySafeVariantParams(
  config: QuestionConfig,
  variantParams: ReadonlyArray<Record<string, string | number>>
): { ok: true; config: QuestionConfig } | { ok: false; error: string } {
  const cloned = structuredClone(config);

  if (variantParams.length > cloned.variantPool.length) {
    return {
      ok: false,
      error: `Received ${variantParams.length} variant parameter sets, but question only has ${cloned.variantPool.length} variants`,
    };
  }

  for (let i = 0; i < variantParams.length; i += 1) {
    const existingVariant = cloned.variantPool[i];
    const override = variantParams[i];
    if (!existingVariant || !override) continue;

    for (const [key, value] of Object.entries(override)) {
      if (!Object.prototype.hasOwnProperty.call(existingVariant.params, key)) {
        return {
          ok: false,
          error: `Unknown seed parameter key "${key}" for variant ${i + 1}`,
        };
      }

      if (
        cloned.stage === 2 &&
        "referenceSqlTemplate" in existingVariant &&
        !existingVariant.referenceSqlTemplate.includes(`{{${key}}}`)
      ) {
        return {
          ok: false,
          error: `Seed parameter "${key}" is not parameterized in Stage 2 reference SQL`,
        };
      }

      const existingValue = existingVariant.params[key];
      const expectedType = typeof existingValue;
      if (typeof value !== expectedType) {
        return {
          ok: false,
          error: `Seed parameter "${key}" must be of type ${expectedType}`,
        };
      }

      if (typeof value === "number") {
        if (!Number.isFinite(value) || (cloned.stage === 2 && value < 0)) {
          return {
            ok: false,
            error: `Seed parameter "${key}" must be a valid non-negative finite number`,
          };
        }
      } else if (typeof value === "string") {
        if (value.trim().length === 0) {
          return {
            ok: false,
            error: `Seed parameter "${key}" cannot be empty`,
          };
        }
        if (typeof existingValue === "string" && ISO_DATE_RE.test(existingValue)) {
          if (!isValidIsoDate(value)) {
            return {
              ok: false,
              error: `Seed parameter "${key}" must be a valid YYYY-MM-DD date`,
            };
          }
        } else if (cloned.stage === 2 && !SAFE_SQL_LABEL_RE.test(value)) {
          return {
            ok: false,
            error: `Seed parameter "${key}" may only contain letters, numbers, underscores, and hyphens`,
          };
        }
      }

      existingVariant.params[key] = value;
    }
  }

  return { ok: true, config: cloned };
}

/**
 * Proportionally rescales Stage 3 `debuggingPoints` and `defensePoints` when question `points` changes,
 * keeping `debuggingPoints + defensePoints === newTotalPoints` (rounded to 2 decimals).
 */
export function rescaleStage3Points(
  config: Stage3QuestionConfig,
  newTotalPoints: number
): Stage3QuestionConfig {
  const cloned = structuredClone(config);
  const roundedTotal = Number(newTotalPoints.toFixed(2));
  const oldSum = cloned.debuggingPoints + cloned.defensePoints;
  const debugRatio = oldSum > 0 ? cloned.debuggingPoints / oldSum : 0.8;

  const debuggingPoints = Number((roundedTotal * debugRatio).toFixed(2));
  const defensePoints = Number((roundedTotal - debuggingPoints).toFixed(2));

  cloned.debuggingPoints = debuggingPoints;
  cloned.defensePoints = defensePoints;
  return cloned;
}

/**
 * Builds a Stage 0 Knowledge QuestionConfig from validated payload fields.
 */
export function buildStage0Config(
  input: Pick<z.infer<typeof questionCreateStage1Schema>, "pillar" | "options" | "variantPool">
): Stage0QuestionConfig {
  return {
    stage: 0,
    language: "general",
    ...(input.pillar ? { pillar: input.pillar } : {}),
    options: input.options.map((o) => ({ id: o.id, labelTemplate: o.labelTemplate })),
    variantPool: input.variantPool.map((v) => ({
      params: { ...v.params },
      answerOption: v.answerOption,
    })),
  };
}

/**
 * Builds a Stage 1 QuestionConfig from validated Stage 1 payload fields.
 */
export function buildStage1Config(
  input: Pick<z.infer<typeof questionCreateStage1Schema>, "language" | "options" | "variantPool">
): Stage1QuestionConfig {
  return {
    stage: 1,
    language: input.language === "general" ? "javascript" : input.language,
    options: input.options.map((o) => ({ id: o.id, labelTemplate: o.labelTemplate })),
    variantPool: input.variantPool.map((v) => ({
      params: { ...v.params },
      answerOption: v.answerOption,
    })),
  };
}

/**
 * Generates a URL-safe batch slug from title when no explicit slug is supplied.
 */
export function deriveBatchSlug(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  const suffix = crypto.randomBytes(3).toString("hex");
  return `${base || "batch"}-${suffix}`;
}
