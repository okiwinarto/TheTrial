import { asc, eq } from "drizzle-orm";
import { getDb } from "@/db/index";
import { ensureDatabaseReady } from "@/db/migrate";
import {
  batches,
  codeReplayChunks,
  integrityEvents,
  participants,
  questions,
  submissions,
} from "@/db/schema";
import { getIntegrityTier } from "@/lib/trial/trust-score";
import {
  jsonNoStore,
  parsePositiveIntId,
  requireAdminOrUnauthorized,
  safeServerError,
} from "@/lib/api/http";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * Returns full candidate deep-dive payload: submissions, integrity timeline,
 * and ordered Stage 2/3 code replay chunks grouped by question.
 */
export async function GET(_request: Request, context: RouteContext) {
  const authError = await requireAdminOrUnauthorized();
  if (authError) return authError;

  const { id } = await context.params;
  const participantId = parsePositiveIntId(id);
  if (!participantId) {
    return jsonNoStore({ error: "Invalid participant ID" }, { status: 400 });
  }

  try {
    await ensureDatabaseReady();
    const db = getDb();

    const [participant] = await db
      .select({
        id: participants.id,
        batchId: participants.batchId,
        name: participants.name,
        email: participants.email,
        affiliation: participants.affiliation,
        tokenCode: participants.tokenCode,
        variantSeed: participants.variantSeed,
        status: participants.status,
        currentStage: participants.currentStage,
        startedAt: participants.startedAt,
        submittedAt: participants.submittedAt,
        technicalScore: participants.technicalScore,
        knowledgeScore: participants.knowledgeScore,
        stage1Score: participants.stage1Score,
        stage2Score: participants.stage2Score,
        stage3Score: participants.stage3Score,
        trustScore: participants.trustScore,
        disqualifiedReason: participants.disqualifiedReason,
        lastSeenAt: participants.lastSeenAt,
      })
      .from(participants)
      .where(eq(participants.id, participantId))
      .limit(1);

    if (!participant) {
      return jsonNoStore({ error: "Participant not found" }, { status: 404 });
    }

    const [batch] = await db
      .select()
      .from(batches)
      .where(eq(batches.id, participant.batchId))
      .limit(1);

    const batchQuestions = await db
      .select({
        id: questions.id,
        stage: questions.stage,
        orderIndex: questions.orderIndex,
        type: questions.type,
        title: questions.title,
        codeTemplate: questions.codeTemplate,
        points: questions.points,
      })
      .from(questions)
      .where(eq(questions.batchId, participant.batchId))
      .orderBy(asc(questions.stage), asc(questions.orderIndex), asc(questions.id));

    const participantSubmissions = await db
      .select()
      .from(submissions)
      .where(eq(submissions.participantId, participantId))
      .orderBy(asc(submissions.stage), asc(submissions.id));

    const events = await db
      .select()
      .from(integrityEvents)
      .where(eq(integrityEvents.participantId, participantId))
      .orderBy(asc(integrityEvents.createdAt), asc(integrityEvents.id));

    const chunks = await db
      .select()
      .from(codeReplayChunks)
      .where(eq(codeReplayChunks.participantId, participantId))
      .orderBy(asc(codeReplayChunks.questionId), asc(codeReplayChunks.seqIndex));

    const chunksByQuestion = new Map<
      number,
      Array<{ seqIndex: number; eventsJson: unknown[]; createdAt: Date }>
    >();
    for (const chunk of chunks) {
      const list = chunksByQuestion.get(chunk.questionId) ?? [];
      list.push({
        seqIndex: chunk.seqIndex,
        eventsJson: chunk.eventsJson,
        createdAt: chunk.createdAt,
      });
      chunksByQuestion.set(chunk.questionId, list);
    }

    const replays = batchQuestions
      .filter((q) => q.stage === 2 || q.stage === 3 || chunksByQuestion.has(q.id))
      .map((q) => ({
        questionId: q.id,
        stage: q.stage,
        orderIndex: q.orderIndex,
        type: q.type,
        title: q.title,
        codeTemplate: q.codeTemplate,
        chunks: chunksByQuestion.get(q.id) ?? [],
      }));

    return jsonNoStore({
      participant: {
        ...participant,
        integrityTier: getIntegrityTier(
          participant.trustScore,
          participant.status === "frozen"
        ),
      },
      batch: batch ?? null,
      questions: batchQuestions,
      submissions: participantSubmissions,
      integrityEvents: events,
      replays,
    });
  } catch {
    return safeServerError("Failed to load participant replay data");
  }
}
