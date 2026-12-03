import { and, asc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db/index";
import { participants, questions, submissions } from "@/db/schema";
import { jsonNoStore, safeServerError } from "@/lib/api/http";
import {
  canAccessStage,
  fetchBatchSnapshotCached,
  isWithinSubmitGraceWindow,
  requireActiveParticipant,
  toDateOrNull,
  toIsoOrNull,
} from "@/lib/arena/participant-guard";
import { materializeQuestionForClient } from "@/lib/trial/variants";

export const dynamic = "force-dynamic";

/**
 * Returns ONLY active questions for the candidate's current stage materialized via
 * `materializeQuestionForClient` (zero answer keys) plus any saved draft answers for crash recovery.
 */
export async function GET(request: Request) {
  try {
    const auth = await requireActiveParticipant(request);
    if (!auth.ok) {
      return auth.response;
    }

    const { participant } = auth;
    if (participant.status === "frozen") {
      return jsonNoStore(
        { error: "Participant is frozen", frozen: true },
        { status: 403 }
      );
    }

    if (participant.status === "submitted") {
      return jsonNoStore(
        { error: "Examination already submitted", submitted: true },
        { status: 403 }
      );
    }

    const batchSnapshot = await fetchBatchSnapshotCached(participant.batchId);
    if (!batchSnapshot) {
      return jsonNoStore({ error: "Batch not found" }, { status: 404 });
    }

    if (batchSnapshot.status !== "running") {
      return jsonNoStore(
        {
          error: "Examination is not currently running",
          batchStatus: batchSnapshot.status,
        },
        { status: 403 }
      );
    }

    const now = new Date();
    const endsAt = toDateOrNull(batchSnapshot.endsAt);
    if (endsAt && !isWithinSubmitGraceWindow(endsAt, now)) {
      return jsonNoStore(
        { error: "Examination time has expired" },
        { status: 403 }
      );
    }

    const requestedStageParam = new URL(request.url).searchParams.get("stage");
    if (requestedStageParam !== null) {
      const requestedStage = Number(requestedStageParam);
      if (
        !Number.isInteger(requestedStage) ||
        !canAccessStage(participant.currentStage, requestedStage)
      ) {
        return jsonNoStore(
          {
            error: "Stage is locked",
            currentStage: participant.currentStage,
          },
          { status: 403 }
        );
      }
    }

    const db = getDb();
    if (
      participant.status === "lobby" ||
      participant.status === "not_joined"
    ) {
      await db
        .update(participants)
        .set({
          status: "in_progress",
          startedAt: participant.startedAt ?? now,
          lastSeenAt: now,
        })
        .where(
          and(
            eq(participants.id, participant.id),
            inArray(participants.status, ["lobby", "not_joined"])
          )
        );
    }

    const stageQuestions = await db
      .select()
      .from(questions)
      .where(
        and(
          eq(questions.batchId, participant.batchId),
          eq(questions.stage, participant.currentStage),
          eq(questions.isActive, true)
        )
      )
      .orderBy(asc(questions.orderIndex), asc(questions.id));

    const clientQuestions = stageQuestions
      .filter((q) => q.stage === participant.currentStage && q.isActive)
      .map((q) => materializeQuestionForClient(q, participant.variantSeed));

    const savedDrafts = await db
      .select({
        questionId: submissions.questionId,
        stage: submissions.stage,
        answerPayloadJson: submissions.answerPayloadJson,
        defenseAnswerJson: submissions.defenseAnswerJson,
      })
      .from(submissions)
      .where(
        and(
          eq(submissions.participantId, participant.id),
          eq(submissions.stage, participant.currentStage)
        )
      );

    return jsonNoStore({
      stage: participant.currentStage,
      endsAt: toIsoOrNull(batchSnapshot.endsAt),
      serverNow: now.toISOString(),
      questions: clientQuestions,
      drafts: savedDrafts
        .filter((draft) => draft.stage === participant.currentStage)
        .map((draft) => ({
          questionId: draft.questionId,
          answerPayload: draft.answerPayloadJson,
          defenseAnswer: draft.defenseAnswerJson,
        })),
    });
  } catch {
    return safeServerError("Failed to load stage questions");
  }
}
