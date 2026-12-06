import { and, asc, eq, ne } from "drizzle-orm";
import { getDb } from "@/db/index";
import { batches, participants, questions, submissions } from "@/db/schema";
import { jsonNoStore, parseJsonBody, safeServerError } from "@/lib/api/http";
import { gradeAndPersistQuestions } from "@/lib/arena/grading-service";
import {
  capSubmittedAt,
  computeKnowledgeEndsAt,
  computeTechnicalWindow,
  getNextStage,
  hasKnowledgeStage,
  isWithinSubmitGraceWindow,
  requireActiveParticipant,
} from "@/lib/arena/participant-guard";
import { submitStageSchema } from "@/lib/validation/arena-schemas";

export const dynamic = "force-dynamic";

/**
 * Grades Stages 0, 1, or 2 immediately on the server, locks the completed stage,
 * and advances `currentStage` monotonically (`0 -> 1 -> 2 -> 3`) without revealing scores.
 * Completing Stage 0 starts the participant's dedicated Stage 1-3 technical window.
 */
export async function POST(request: Request) {
  try {
    const auth = await requireActiveParticipant(request);
    if (!auth.ok) {
      return auth.response;
    }

    const parsed = await parseJsonBody(request, submitStageSchema);
    if (!parsed.ok) {
      return parsed.response;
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

    const requestedStage = parsed.data.stage;
    const nextStage = getNextStage(participant.currentStage);
    if (participant.currentStage !== requestedStage || nextStage === null) {
      return jsonNoStore(
        {
          error: "Stage is locked or already completed",
          currentStage: participant.currentStage,
        },
        { status: 409 }
      );
    }

    const db = getDb();
    const [batch] = await db
      .select()
      .from(batches)
      .where(eq(batches.id, participant.batchId))
      .limit(1);

    if (!batch) {
      return jsonNoStore({ error: "Batch not found" }, { status: 404 });
    }

    const now = new Date();
    const techDeadline = participant.techEndsAt ?? batch.endsAt;
    if (
      batch.status !== "running" ||
      (requestedStage === 0
        ? batch.endsAt && !isWithinSubmitGraceWindow(batch.endsAt, now)
        : techDeadline && !isWithinSubmitGraceWindow(techDeadline, now))
    ) {
      return jsonNoStore(
        { error: "Examination is not accepting stage submissions" },
        { status: 403 }
      );
    }

    const knowledgeEndsAt =
      requestedStage === 0 && hasKnowledgeStage(batch)
        ? computeKnowledgeEndsAt(batch)
        : null;
    const isWithinKnowledgeGrace =
      requestedStage !== 0 ||
      !knowledgeEndsAt ||
      isWithinSubmitGraceWindow(knowledgeEndsAt, now);

    const effectiveSubmittedAt =
      requestedStage === 0
        ? knowledgeEndsAt
          ? capSubmittedAt(knowledgeEndsAt, now)
          : batch.endsAt
            ? capSubmittedAt(batch.endsAt, now)
            : now
        : techDeadline
          ? capSubmittedAt(techDeadline, now)
          : now;

    const stageQuestions = await db
      .select()
      .from(questions)
      .where(
        and(
          eq(questions.batchId, participant.batchId),
          eq(questions.stage, requestedStage),
          eq(questions.isActive, true)
        )
      )
      .orderBy(asc(questions.orderIndex), asc(questions.id));

    const existingSubmissions = await db
      .select()
      .from(submissions)
      .where(
        and(
          eq(submissions.participantId, participant.id),
          eq(submissions.stage, requestedStage)
        )
      );

    const breakdown = await gradeAndPersistQuestions({
      participant,
      targetQuestions: stageQuestions.filter(
        (q) => q.stage === requestedStage && q.isActive
      ),
      existingSubmissions: existingSubmissions.filter(
        (s) => s.stage === requestedStage
      ),
      incomingAnswers: isWithinKnowledgeGrace ? parsed.data.answers : [],
      effectiveSubmittedAt,
      now,
    });

    const knowledgeScore =
      requestedStage === 0 ? breakdown.knowledgeScore : participant.knowledgeScore;
    const stage1Score =
      requestedStage === 1 ? breakdown.stage1Score : participant.stage1Score;
    const stage2Score =
      requestedStage === 2 ? breakdown.stage2Score : participant.stage2Score;
    const technicalScore = Number(
      (stage1Score + stage2Score + participant.stage3Score).toFixed(2)
    );

    const techWindow =
      requestedStage === 0 ? computeTechnicalWindow(now, batch) : null;

    const [updateResult] = await db
      .update(participants)
      .set({
        currentStage: nextStage,
        knowledgeScore,
        stage1Score,
        stage2Score,
        technicalScore,
        ...(techWindow
          ? {
              techStartedAt: techWindow.techStartedAt,
              techEndsAt: techWindow.techEndsAt,
            }
          : {}),
        status: "in_progress",
        startedAt: participant.startedAt ?? now,
        lastSeenAt: now,
      })
      .where(
        and(
          eq(participants.id, participant.id),
          eq(participants.currentStage, requestedStage),
          ne(participants.status, "frozen"),
          ne(participants.status, "submitted")
        )
      );

    if (!updateResult || updateResult.affectedRows === 0) {
      return jsonNoStore(
        {
          error: "Stage transition conflict",
          currentStage: participant.currentStage,
        },
        { status: 409 }
      );
    }

    return jsonNoStore({
      ok: true,
      completedStage: requestedStage,
      currentStage: nextStage,
      submittedAt: effectiveSubmittedAt.toISOString(),
      ...(techWindow ? { techEndsAt: techWindow.techEndsAt.toISOString() } : {}),
    });
  } catch {
    return safeServerError("Failed to submit stage");
  }
}
