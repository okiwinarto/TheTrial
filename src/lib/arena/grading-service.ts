import { sql } from "drizzle-orm";
import { getDb } from "@/db/index";
import {
  submissions,
  type ParticipantRow,
  type QuestionRow,
  type SubmissionRow,
} from "@/db/schema";
import { gradeStage1Answer } from "@/lib/grading/stage1";
import { gradeStage2Sql } from "@/lib/grading/stage2-sql";
import { gradeStage3Debugging } from "@/lib/grading/stage3-pool";
import { materializeQuestionForServer } from "@/lib/trial/variants";
import type { CandidateAnswerInput } from "@/lib/validation/arena-schemas";

export interface StageScoreBreakdown {
  knowledgeScore: number;
  stage1Score: number;
  stage2Score: number;
  stage3Score: number;
  technicalScore: number;
}

function roundScore(value: number): number {
  return Number(value.toFixed(2));
}

function extractStringField(
  record: Record<string, unknown> | null | undefined,
  key: string
): string {
  const value = record?.[key];
  return typeof value === "string" ? value : "";
}

async function gradeSingleQuestion(
  question: QuestionRow,
  variantSeed: number,
  answerPayload: Record<string, unknown>,
  defenseAnswer: Record<string, unknown> | null
): Promise<{ isCorrect: boolean; scoreAwarded: number }> {
  const spec = materializeQuestionForServer(question, variantSeed);

  if (question.stage === 0 || question.stage === 1) {
    return gradeStage1Answer(
      spec,
      extractStringField(answerPayload, "selectedOption")
    );
  }

  if (question.stage === 2) {
    const res = await gradeStage2Sql(
      spec,
      extractStringField(answerPayload, "sql")
    );
    return {
      isCorrect: res.isCorrect,
      scoreAwarded: res.scoreAwarded,
    };
  }

  const candidateCode = extractStringField(answerPayload, "code");
  const defenseSelected =
    extractStringField(defenseAnswer, "selectedOption") ||
    extractStringField(answerPayload, "defenseSelectedOption");

  const res = await gradeStage3Debugging(
    spec,
    candidateCode,
    defenseSelected || undefined
  );

  const scoreAwarded = roundScore(res.debuggingScore + res.defenseScore);
  const isCorrect =
    !res.timedOut &&
    res.totalTests > 0 &&
    res.passedTests === res.totalTests &&
    res.defenseScore > 0;

  return { isCorrect, scoreAwarded };
}

/**
 * Server-grades any unverified questions in `targetQuestions`, merging incoming answers
 * with saved draft submissions and persisting verified scores idempotently.
 */
export async function gradeAndPersistQuestions(params: {
  participant: ParticipantRow;
  targetQuestions: readonly QuestionRow[];
  existingSubmissions: readonly SubmissionRow[];
  incomingAnswers: readonly CandidateAnswerInput[];
  effectiveSubmittedAt: Date;
  now: Date;
}): Promise<StageScoreBreakdown> {
  const {
    participant,
    targetQuestions,
    existingSubmissions,
    incomingAnswers,
    effectiveSubmittedAt,
    now,
  } = params;

  const db = getDb();
  const existingByQuestionId = new Map(
    existingSubmissions.map((sub) => [sub.questionId, sub])
  );
  const incomingByQuestionId = new Map(
    incomingAnswers.map((ans) => [ans.questionId, ans])
  );

  let knowledgeTotal = 0;
  let stage1Total = 0;
  let stage2Total = 0;
  let stage3Total = 0;

  for (const question of targetQuestions) {
    const existing = existingByQuestionId.get(question.id);
    let scoreAwarded: number;

    if (existing && existing.serverVerifiedAt !== null) {
      // Preserve already-verified stage submissions (one-way lock)
      scoreAwarded = existing.scoreAwarded;
    } else {
      const incoming = incomingByQuestionId.get(question.id);
      const answerPayloadJson =
        incoming?.answerPayload !== undefined
          ? incoming.answerPayload
          : (existing?.answerPayloadJson ?? {});
      const defenseAnswerJson =
        incoming?.defenseAnswer !== undefined
          ? (incoming.defenseAnswer ?? null)
          : (existing?.defenseAnswerJson ?? null);

      const graded = await gradeSingleQuestion(
        question,
        participant.variantSeed,
        answerPayloadJson,
        defenseAnswerJson
      );
      scoreAwarded = graded.scoreAwarded;

      await db
        .insert(submissions)
        .values({
          participantId: participant.id,
          questionId: question.id,
          stage: question.stage,
          answerPayloadJson,
          defenseAnswerJson,
          isCorrect: graded.isCorrect,
          scoreAwarded: graded.scoreAwarded,
          serverVerifiedAt: now,
          submittedAt: effectiveSubmittedAt,
        })
        .onDuplicateKeyUpdate({
          set: {
            answerPayloadJson: sql`IF(server_verified_at IS NULL, VALUES(answer_payload_json), answer_payload_json)`,
            defenseAnswerJson: sql`IF(server_verified_at IS NULL, VALUES(defense_answer_json), defense_answer_json)`,
            isCorrect: sql`IF(server_verified_at IS NULL, VALUES(is_correct), is_correct)`,
            scoreAwarded: sql`IF(server_verified_at IS NULL, VALUES(score_awarded), score_awarded)`,
            submittedAt: sql`IF(server_verified_at IS NULL, VALUES(submitted_at), submitted_at)`,
            serverVerifiedAt: sql`IF(server_verified_at IS NULL, VALUES(server_verified_at), server_verified_at)`,
          },
        });
    }

    if (question.stage === 0) knowledgeTotal += scoreAwarded;
    else if (question.stage === 1) stage1Total += scoreAwarded;
    else if (question.stage === 2) stage2Total += scoreAwarded;
    else if (question.stage === 3) stage3Total += scoreAwarded;
  }

  const knowledgeScore = roundScore(knowledgeTotal);
  const stage1Score = roundScore(stage1Total);
  const stage2Score = roundScore(stage2Total);
  const stage3Score = roundScore(stage3Total);
  const technicalScore = roundScore(stage1Score + stage2Score + stage3Score);

  return {
    knowledgeScore,
    stage1Score,
    stage2Score,
    stage3Score,
    technicalScore,
  };
}
