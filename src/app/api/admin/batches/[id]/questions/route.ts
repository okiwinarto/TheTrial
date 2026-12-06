import { and, asc, eq, sql } from "drizzle-orm";
import { getDb } from "@/db/index";
import { ensureDatabaseReady } from "@/db/migrate";
import { batches, questions } from "@/db/schema";
import type { QuestionConfig } from "@/lib/seed/default-questions";
import {
  jsonNoStore,
  parseJsonBody,
  parsePositiveIntId,
  requireAdminOrUnauthorized,
  safeServerError,
} from "@/lib/api/http";
import {
  applySafeVariantParams,
  buildStage0Config,
  buildStage1Config,
  questionCreateStage1Schema,
  questionUpdateSchema,
  rescaleStage3Points,
} from "@/lib/validation/admin-schemas";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * Lists all seeded or customized questions across Stages 1-3 for a batch.
 */
export async function GET(_request: Request, context: RouteContext) {
  const authError = await requireAdminOrUnauthorized();
  if (authError) return authError;

  const { id } = await context.params;
  const batchId = parsePositiveIntId(id);
  if (!batchId) {
    return jsonNoStore({ error: "Invalid batch ID" }, { status: 400 });
  }

  try {
    await ensureDatabaseReady();
    const db = getDb();

    const [batch] = await db
      .select({
        id: batches.id,
        title: batches.title,
        subtitle: batches.subtitle,
        status: batches.status,
        knowledgeDurationSeconds: batches.knowledgeDurationSeconds,
      })
      .from(batches)
      .where(eq(batches.id, batchId))
      .limit(1);

    if (!batch) {
      return jsonNoStore({ error: "Batch not found" }, { status: 404 });
    }

    const questionRows = await db
      .select()
      .from(questions)
      .where(eq(questions.batchId, batchId))
      .orderBy(asc(questions.stage), asc(questions.orderIndex), asc(questions.id));

    return jsonNoStore({ batch, questions: questionRows });
  } catch {
    return safeServerError("Failed to load batch questions");
  }
}

/**
 * Parameterized Question Editor:
 * - Stages 1-3: updates `title`, `promptTemplate`, `points`, `isActive`, and safe `variantParams` overrides.
 * - Stage 1 only: also permits editing `codeTemplate`, `language`, `options`, and `variantPool`.
 * Rejects arbitrary Stage 2 SQL dataset / Stage 3 JS test-harness mutations.
 */
export async function PATCH(request: Request, context: RouteContext) {
  const authError = await requireAdminOrUnauthorized();
  if (authError) return authError;

  const { id } = await context.params;
  const batchId = parsePositiveIntId(id);
  if (!batchId) {
    return jsonNoStore({ error: "Invalid batch ID" }, { status: 400 });
  }

  const parsed = await parseJsonBody(request, questionUpdateSchema);
  if (!parsed.ok) return parsed.response;

  try {
    await ensureDatabaseReady();
    const db = getDb();

    const [existing] = await db
      .select()
      .from(questions)
      .where(and(eq(questions.id, parsed.data.id), eq(questions.batchId, batchId)))
      .limit(1);

    if (!existing) {
      return jsonNoStore({ error: "Question not found in this batch" }, { status: 404 });
    }

    const hasMcOnlyFields =
      parsed.data.codeTemplate !== undefined ||
      parsed.data.language !== undefined ||
      parsed.data.pillar !== undefined ||
      parsed.data.options !== undefined ||
      parsed.data.variantPool !== undefined;

    if (existing.stage !== 0 && existing.stage !== 1 && hasMcOnlyFields) {
      return jsonNoStore(
        {
          error:
            "Stage 2 SQL and Stage 3 JS questions only allow parameterized template overrides (title, promptTemplate, points, isActive, variantParams)",
        },
        { status: 400 }
      );
    }

    let nextConfig: QuestionConfig = structuredClone(existing.configJson);

    if (existing.stage === 0 && nextConfig.stage === 0) {
      if (parsed.data.pillar !== undefined) {
        nextConfig.pillar = parsed.data.pillar;
      }
      if (parsed.data.options !== undefined) {
        nextConfig.options = parsed.data.options.map((o) => ({
          id: o.id,
          labelTemplate: o.labelTemplate,
        }));
      }
      if (parsed.data.variantPool !== undefined) {
        nextConfig.variantPool = parsed.data.variantPool.map((v) => ({
          params: { ...v.params },
          answerOption: v.answerOption,
        }));
      }
    } else if (existing.stage === 1 && nextConfig.stage === 1) {
      if (
        parsed.data.language !== undefined &&
        parsed.data.language !== "general"
      ) {
        nextConfig.language = parsed.data.language;
      }
      if (parsed.data.options !== undefined) {
        nextConfig.options = parsed.data.options.map((o) => ({
          id: o.id,
          labelTemplate: o.labelTemplate,
        }));
      }
      if (parsed.data.variantPool !== undefined) {
        nextConfig.variantPool = parsed.data.variantPool.map((v) => ({
          params: { ...v.params },
          answerOption: v.answerOption,
        }));
      }
    }

    if (parsed.data.variantParams !== undefined) {
      const paramResult = applySafeVariantParams(nextConfig, parsed.data.variantParams);
      if (!paramResult.ok) {
        return jsonNoStore({ error: paramResult.error }, { status: 400 });
      }
      nextConfig = paramResult.config;
    }

    if (
      existing.stage === 3 &&
      nextConfig.stage === 3 &&
      parsed.data.points !== undefined
    ) {
      nextConfig = rescaleStage3Points(nextConfig, parsed.data.points);
    }

    const updateValues: Partial<typeof questions.$inferInsert> = {
      configJson: nextConfig,
    };
    if (parsed.data.title !== undefined) updateValues.title = parsed.data.title;
    if (parsed.data.promptTemplate !== undefined) {
      updateValues.promptTemplate = parsed.data.promptTemplate;
    }
    if (parsed.data.points !== undefined) updateValues.points = parsed.data.points;
    if (parsed.data.isActive !== undefined) updateValues.isActive = parsed.data.isActive;
    if (existing.stage === 1 && parsed.data.codeTemplate !== undefined) {
      updateValues.codeTemplate = parsed.data.codeTemplate;
    }

    await db
      .update(questions)
      .set(updateValues)
      .where(and(eq(questions.id, existing.id), eq(questions.batchId, batchId)));

    const [updated] = await db
      .select()
      .from(questions)
      .where(eq(questions.id, existing.id))
      .limit(1);

    return jsonNoStore({ question: updated });
  } catch {
    return safeServerError("Failed to update question");
  }
}

/**
 * Creates a new Stage 1 MC/Bug-Spot question in the specified batch.
 */
export async function POST(request: Request, context: RouteContext) {
  const authError = await requireAdminOrUnauthorized();
  if (authError) return authError;

  const { id } = await context.params;
  const batchId = parsePositiveIntId(id);
  if (!batchId) {
    return jsonNoStore({ error: "Invalid batch ID" }, { status: 400 });
  }

  const parsed = await parseJsonBody(request, questionCreateStage1Schema);
  if (!parsed.ok) return parsed.response;

  try {
    await ensureDatabaseReady();
    const db = getDb();

    const [batch] = await db
      .select({ id: batches.id })
      .from(batches)
      .where(eq(batches.id, batchId))
      .limit(1);

    if (!batch) {
      return jsonNoStore({ error: "Batch not found" }, { status: 404 });
    }

    const targetStage = parsed.data.stage;

    let orderIndex = parsed.data.orderIndex;
    if (orderIndex === undefined) {
      const [maxRow] = await db
        .select({ maxOrder: sql<number>`COALESCE(MAX(${questions.orderIndex}), 0)` })
        .from(questions)
        .where(and(eq(questions.batchId, batchId), eq(questions.stage, targetStage)));
      orderIndex = Number(maxRow?.maxOrder ?? 0) + 1;
    }

    const configJson =
      targetStage === 0
        ? buildStage0Config(parsed.data)
        : buildStage1Config(parsed.data);

    const [insertRes] = await db.insert(questions).values({
      batchId,
      stage: targetStage,
      orderIndex,
      type: targetStage === 0 ? "knowledge_mc" : "mc_bug_spot",
      title: parsed.data.title,
      promptTemplate: parsed.data.promptTemplate,
      codeTemplate: targetStage === 0 ? "" : parsed.data.codeTemplate,
      configJson,
      points: parsed.data.points,
      isActive: parsed.data.isActive,
    });

    const [created] = await db
      .select()
      .from(questions)
      .where(eq(questions.id, Number(insertRes.insertId)))
      .limit(1);

    return jsonNoStore({ question: created }, { status: 201 });
  } catch {
    return safeServerError("Failed to create Stage 1 question");
  }
}
