import type { ServerQuestionSpec } from "@/lib/trial/variants";

export interface Stage1GradeResult {
  isCorrect: boolean;
  scoreAwarded: number;
}

/**
 * Deterministically grades a Stage 1 multiple-choice submission against the
 * candidate's server-materialized question specification.
 */
export function gradeStage1Answer(
  spec: ServerQuestionSpec,
  selectedOption: string
): Stage1GradeResult {
  if (
    (spec.stage !== 0 && spec.stage !== 1) ||
    !spec.correctAnswer ||
    typeof selectedOption !== "string"
  ) {
    return { isCorrect: false, scoreAwarded: 0 };
  }

  const normalizedSelected = selectedOption.trim().toUpperCase();
  const normalizedExpected = spec.correctAnswer.trim().toUpperCase();
  const isCorrect =
    normalizedSelected.length > 0 && normalizedSelected === normalizedExpected;

  return {
    isCorrect,
    scoreAwarded: isCorrect ? spec.points : 0,
  };
}
