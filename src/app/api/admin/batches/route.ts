import { asc, desc, eq, sql } from "drizzle-orm";
import { getDb } from "@/db/index";
import { ensureDatabaseReady } from "@/db/migrate";
import { batches, participants, questions } from "@/db/schema";
import {
  QUESTION_BANK_PRESETS,
  getQuestionBankByPreset,
} from "@/lib/seed/default-questions";
import {
  jsonNoStore,
  parseJsonBody,
  requireAdminOrUnauthorized,
  safeServerError,
} from "@/lib/api/http";
import {
  createBatchSchema,
  deriveBatchSlug,
} from "@/lib/validation/admin-schemas";

export const dynamic = "force-dynamic";

class CloneSourceNotFoundError extends Error {}
class DuplicateSlugError extends Error {}

/**
 * Lists all examination batches with aggregate participant and question counts.
 */
export async function GET() {
  const authError = await requireAdminOrUnauthorized();
  if (authError) return authError;

  try {
    await ensureDatabaseReady();
    const db = getDb();

    const batchRows = await db
      .select()
      .from(batches)
      .orderBy(desc(batches.createdAt), desc(batches.id));

    const participantAggs = await db
      .select({
        batchId: participants.batchId,
        total: sql<number>`COUNT(*)`,
        joined: sql<number>`SUM(CASE WHEN ${participants.status} <> 'not_joined' THEN 1 ELSE 0 END)`,
        submitted: sql<number>`SUM(CASE WHEN ${participants.status} = 'submitted' THEN 1 ELSE 0 END)`,
        frozen: sql<number>`SUM(CASE WHEN ${participants.status} = 'frozen' THEN 1 ELSE 0 END)`,
      })
      .from(participants)
      .groupBy(participants.batchId);

    const questionAggs = await db
      .select({
        batchId: questions.batchId,
        total: sql<number>`COUNT(*)`,
        active: sql<number>`SUM(CASE WHEN ${questions.isActive} = 1 THEN 1 ELSE 0 END)`,
      })
      .from(questions)
      .groupBy(questions.batchId);

    const participantMap = new Map(participantAggs.map((row) => [row.batchId, row]));
    const questionMap = new Map(questionAggs.map((row) => [row.batchId, row]));

    const enriched = batchRows.map((b) => {
      const pStats = participantMap.get(b.id);
      const qStats = questionMap.get(b.id);
      return {
        ...b,
        participantCount: Number(pStats?.total ?? 0),
        joinedCount: Number(pStats?.joined ?? 0),
        submittedCount: Number(pStats?.submitted ?? 0),
        frozenCount: Number(pStats?.frozen ?? 0),
        questionCount: Number(qStats?.total ?? 0),
        activeQuestionCount: Number(qStats?.active ?? 0),
      };
    });

    return jsonNoStore({ batches: enriched });
  } catch {
    return safeServerError("Failed to load batches");
  }
}

/**
 * Creates a new batch and seeds the canonical 9-question bank (or clones questions from an existing batch).
 */
export async function POST(request: Request) {
  const authError = await requireAdminOrUnauthorized();
  if (authError) return authError;

  const parsed = await parseJsonBody(request, createBatchSchema);
  if (!parsed.ok) return parsed.response;

  try {
    await ensureDatabaseReady();
    const db = getDb();
    const {
      title,
      subtitle,
      slug,
      durationSeconds,
      knowledgeDurationSeconds,
      questionBankPreset,
      cloneFromBatchId,
    } = parsed.data;
    const resolvedSlug = (slug?.toLowerCase() || deriveBatchSlug(title)).slice(0, 120);

    const result = await db.transaction(async (tx) => {
      const existingSlug = await tx
        .select({ id: batches.id })
        .from(batches)
        .where(eq(batches.slug, resolvedSlug))
        .limit(1);

      if (existingSlug.length > 0) {
        throw new DuplicateSlugError();
      }

      let sourceQuestions: Array<{
        stage: number;
        orderIndex: number;
        type: string;
        title: string;
        promptTemplate: string;
        codeTemplate: string;
        configJson: (typeof questions.$inferInsert)["configJson"];
        points: number;
        isActive: boolean;
      }> = [];

      let resolvedKnowledgeDuration = knowledgeDurationSeconds;

      if (cloneFromBatchId !== undefined) {
        const [sourceBatch] = await tx
          .select({
            id: batches.id,
            knowledgeDurationSeconds: batches.knowledgeDurationSeconds,
          })
          .from(batches)
          .where(eq(batches.id, cloneFromBatchId))
          .limit(1);

        if (!sourceBatch) {
          throw new CloneSourceNotFoundError();
        }

        if (resolvedKnowledgeDuration === undefined) {
          resolvedKnowledgeDuration = sourceBatch.knowledgeDurationSeconds ?? 0;
        }

        const cloned = await tx
          .select()
          .from(questions)
          .where(eq(questions.batchId, cloneFromBatchId))
          .orderBy(asc(questions.stage), asc(questions.orderIndex), asc(questions.id));

        sourceQuestions = cloned.map((q) => ({
          stage: q.stage,
          orderIndex: q.orderIndex,
          type: q.type,
          title: q.title,
          promptTemplate: q.promptTemplate,
          codeTemplate: q.codeTemplate,
          configJson: q.configJson,
          points: q.points,
          isActive: q.isActive,
        }));
      } else {
        const presetMeta = QUESTION_BANK_PRESETS.find(
          (p) => p.id === questionBankPreset
        );
        if (resolvedKnowledgeDuration === undefined) {
          resolvedKnowledgeDuration =
            presetMeta?.defaultKnowledgeDurationSeconds ?? 0;
        }
        sourceQuestions = getQuestionBankByPreset(questionBankPreset).map((q) => ({
          stage: q.stage,
          orderIndex: q.orderIndex,
          type: q.type,
          title: q.title,
          promptTemplate: q.promptTemplate,
          codeTemplate: q.codeTemplate,
          configJson: q.config,
          points: q.points,
          isActive: q.isActive,
        }));
      }

      const [insertRes] = await tx.insert(batches).values({
        slug: resolvedSlug,
        title,
        subtitle,
        durationSeconds,
        knowledgeDurationSeconds: resolvedKnowledgeDuration ?? 0,
        status: "draft",
      });

      const batchId = Number(insertRes.insertId);

      if (sourceQuestions.length > 0) {
        await tx.insert(questions).values(
          sourceQuestions.map((q) => ({
            batchId,
            stage: q.stage,
            orderIndex: q.orderIndex,
            type: q.type,
            title: q.title,
            promptTemplate: q.promptTemplate,
            codeTemplate: q.codeTemplate,
            configJson: q.configJson,
            points: q.points,
            isActive: q.isActive,
          }))
        );
      }

      const [created] = await tx
        .select()
        .from(batches)
        .where(eq(batches.id, batchId))
        .limit(1);

      return { batch: created, questionsSeeded: sourceQuestions.length };
    });

    return jsonNoStore(result, { status: 201 });
  } catch (err) {
    if (err instanceof DuplicateSlugError) {
      return jsonNoStore({ error: "A batch with this slug already exists" }, { status: 409 });
    }
    if (err instanceof CloneSourceNotFoundError) {
      return jsonNoStore({ error: "Source batch to clone was not found" }, { status: 404 });
    }
    return safeServerError("Failed to create batch");
  }
}
