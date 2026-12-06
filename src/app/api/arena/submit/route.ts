import { and, asc, eq, ne } from "drizzle-orm";
import { getDb } from "@/db/index";
import { batches, participants, questions, submissions } from "@/db/schema";
import { jsonNoStore, safeServerError } from "@/lib/api/http";
import { gradeAndPersistQuestions } from "@/lib/arena/grading-service";
import {
  capSubmittedAt,
  isWithinSubmitGraceWindow,
  requireActiveParticipant,
} from "@/lib/arena/participant-guard";
import { finalSubmitSchema } from "@/lib/validation/arena-schemas";

export const dynamic = "force-dynamic";

function computeCompletionSeconds(
  baseline: Date | null,
  submittedAt: Date
): number {
  if (!baseline) return 0;
  return Math.max(
    0,
    Math.round((submittedAt.getTime() - baseline.getTime()) / 1000)
  );
}

/**
 * Finalizes the candidate's examination (manual Stage 3 submit or `00:00` auto-submit)
 * within the `+15s` grace window, caps `submittedAt <= endsAt`, grades all ungraded drafts
 * across stages (scoring unanswered Stage 3 Defense as `0`), and never leaks scores.
 */
export async function POST(request: Request) {
  try {
    const auth = await requireActiveParticipant(request);
    if (!auth.ok) {
      return auth.response;
    }

    let rawBody = "";
    try {
      rawBody = await request.text();
    } catch {
      return jsonNoStore(
        { error: "Invalid request body" },
        { status: 400 }
      );
    }

    let parsedJson: unknown = {};
    if (rawBody.trim().length > 0) {
      try {
        parsedJson = JSON.parse(rawBody);
      } catch {
        return jsonNoStore(
          { error: "Invalid JSON request body" },
          { status: 400 }
        );
      }
    }

    const parsed = finalSubmitSchema.safeParse(parsedJson);
    if (!parsed.success) {
      const issues = parsed.error.issues.slice(0, 8).map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      }));
      return jsonNoStore(
        { error: issues[0]?.message ?? "Validation failed", issues },
        { status: 400 }
      );
    }

    const { participant } = auth;
    if (participant.status === "frozen") {
      return jsonNoStore(
        { error: "Participant is frozen", frozen: true },
        { status: 403 }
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

    if (participant.status === "submitted") {
      const recordedSubmittedAt = participant.submittedAt ?? new Date();
      return jsonNoStore({
        ok: true,
        submittedAt: recordedSubmittedAt.toISOString(),
        completionSeconds: computeCompletionSeconds(
          batch.startedAt ?? participant.startedAt,
          recordedSubmittedAt
        ),
      });
    }

    if (batch.status === "draft" || batch.status === "lobby") {
      return jsonNoStore(
        { error: "Examination has not started" },
        { status: 403 }
      );
    }

    const now = new Date();
    const effectiveDeadline =
      participant.techEndsAt && batch.endsAt
        ? participant.techEndsAt.getTime() < batch.endsAt.getTime()
          ? participant.techEndsAt
          : batch.endsAt
        : (participant.techEndsAt ?? batch.endsAt);

    if (
      (batch.status === "ended" && !batch.endsAt) ||
      (effectiveDeadline && !isWithinSubmitGraceWindow(effectiveDeadline, now))
    ) {
      return jsonNoStore(
        { error: "Submission grace window has expired" },
        { status: 403 }
      );
    }

    const effectiveSubmittedAt = effectiveDeadline
      ? capSubmittedAt(effectiveDeadline, now)
      : now;

    const activeQuestions = await db
      .select()
      .from(questions)
      .where(
        and(
          eq(questions.batchId, participant.batchId),
          eq(questions.isActive, true)
        )
      )
      .orderBy(
        asc(questions.stage),
        asc(questions.orderIndex),
        asc(questions.id)
      );

    const existingSubmissions = await db
      .select()
      .from(submissions)
      .where(eq(submissions.participantId, participant.id));

    const breakdown = await gradeAndPersistQuestions({
      participant,
      targetQuestions: activeQuestions.filter((q) => q.isActive),
      existingSubmissions,
      incomingAnswers: parsed.data.answers,
      effectiveSubmittedAt,
      now,
    });

    const [updateResult] = await db
      .update(participants)
      .set({
        status: "submitted",
        startedAt: participant.startedAt ?? now,
        submittedAt: effectiveSubmittedAt,
        knowledgeScore: breakdown.knowledgeScore,
        stage1Score: breakdown.stage1Score,
        stage2Score: breakdown.stage2Score,
        stage3Score: breakdown.stage3Score,
        technicalScore: breakdown.technicalScore,
        lastSeenAt: now,
      })
      .where(
        and(
          eq(participants.id, participant.id),
          ne(participants.status, "frozen"),
          ne(participants.status, "submitted")
        )
      );

    if (!updateResult || updateResult.affectedRows === 0) {
      const [latest] = await db
        .select({
          status: participants.status,
          submittedAt: participants.submittedAt,
        })
        .from(participants)
        .where(eq(participants.id, participant.id))
        .limit(1);

      if (latest?.status === "frozen") {
        return jsonNoStore(
          { error: "Participant is frozen", frozen: true },
          { status: 403 }
        );
      }

      const fallbackSubmittedAt = latest?.submittedAt ?? effectiveSubmittedAt;
      return jsonNoStore({
        ok: true,
        submittedAt: fallbackSubmittedAt.toISOString(),
        completionSeconds: computeCompletionSeconds(
          batch.startedAt ?? participant.startedAt,
          fallbackSubmittedAt
        ),
      });
    }

    return jsonNoStore({
      ok: true,
      submittedAt: effectiveSubmittedAt.toISOString(),
      completionSeconds: computeCompletionSeconds(
        batch.startedAt ?? participant.startedAt,
        effectiveSubmittedAt
      ),
    });
  } catch {
    return safeServerError("Failed to finalize examination submission");
  }
}
