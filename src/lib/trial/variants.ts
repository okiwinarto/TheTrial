import type {
  ChoiceId,
  ClinicSchemaColumnSummary,
  QuestionConfig,
  QuestionOptionTemplate,
  Stage0QuestionConfig,
  Stage1QuestionConfig,
  Stage2QuestionConfig,
  Stage3QuestionConfig,
  Stage3TestCase,
} from "@/lib/seed/default-questions";

export interface StoredQuestion {
  id: number;
  stage: 0 | 1 | 2 | 3 | number;
  orderIndex: number;
  type: string;
  title: string;
  promptTemplate: string;
  codeTemplate: string;
  points: number;
  isActive?: boolean;
  config?: QuestionConfig;
  configJson?: QuestionConfig;
}

export interface ClientQuestionOption {
  id: ChoiceId;
  label: string;
}

export interface ClientStage0QuestionPayload {
  id: number;
  stage: 0;
  orderIndex: number;
  type: string;
  language: "general";
  pillar?: string;
  title: string;
  prompt: string;
  code: string;
  points: number;
  options: ClientQuestionOption[];
}

export interface ClientStage1QuestionPayload {
  id: number;
  stage: 1;
  orderIndex: number;
  type: string;
  language: "javascript" | "php" | "html-css";
  title: string;
  prompt: string;
  code: string;
  points: number;
  options: ClientQuestionOption[];
}

export interface ClientStage2QuestionPayload {
  id: number;
  stage: 2;
  orderIndex: number;
  type: string;
  language: "sql";
  title: string;
  prompt: string;
  code: string;
  points: number;
  datasetSchemaSql: string;
  schemaSummary: ClinicSchemaColumnSummary[];
  expectedColumns: string[];
  orderMatters: boolean;
}

export interface ClientStage3QuestionPayload {
  id: number;
  stage: 3;
  orderIndex: number;
  type: string;
  language: "javascript";
  title: string;
  prompt: string;
  code: string;
  points: number;
  entryFunctionName: string;
  debuggingPoints: number;
  defensePoints: number;
  sampleTests: Stage3TestCase[];
  defenseQuestion: string;
  defenseOptions: ClientQuestionOption[];
}

export type ClientQuestionPayload =
  | ClientStage0QuestionPayload
  | ClientStage1QuestionPayload
  | ClientStage2QuestionPayload
  | ClientStage3QuestionPayload;

export interface ServerQuestionSpec {
  id: number;
  stage: 0 | 1 | 2 | 3;
  orderIndex: number;
  type: string;
  title: string;
  points: number;
  correctAnswer?: ChoiceId;
  referenceSql?: string;
  datasetSql?: string;
  expectedColumns?: string[];
  orderMatters?: boolean;
  entryFunctionName?: string;
  debuggingPoints?: number;
  defensePoints?: number;
  hiddenTests?: Stage3TestCase[];
  sampleTests?: Stage3TestCase[];
  defenseCorrectAnswer?: ChoiceId;
}

const CHOICE_LETTERS: readonly ChoiceId[] = ["A", "B", "C", "D", "E", "F"];

/**
 * Derives a deterministic 32-bit PRNG seed from participant variantSeed and question identity
 * so client and server always select identical variants and option permutations.
 */
function mixSeed(
  variantSeed: number,
  stage: number,
  orderIndex: number,
  questionId: number
): number {
  let h = (variantSeed >>> 0) ^ 0x9e3779b9;
  h = Math.imul(h ^ ((stage & 0xff) + 1), 0x85ebca6b);
  h = Math.imul(h ^ ((orderIndex & 0xffff) + 1), 0xc2b2ae35);
  h = Math.imul(h ^ ((questionId & 0xffff) + 1), 0x27d4eb2f);
  h ^= h >>> 15;
  return h >>> 0;
}

function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function resolveConfig(question: StoredQuestion): QuestionConfig {
  const config = question.config ?? question.configJson;
  if (!config) {
    throw new Error(`Question ${question.id} is missing config/configJson`);
  }
  return config;
}

function interpolateTemplate(
  template: string,
  params: Record<string, string | number>
): string {
  return template.replace(/\{\{([A-Za-z0-9_]+)\}\}/g, (match, key: string) => {
    if (Object.prototype.hasOwnProperty.call(params, key)) {
      return String(params[key]);
    }
    return match;
  });
}

function pickVariant<T>(pool: readonly T[], rng: () => number): T | undefined {
  if (pool.length === 0) return undefined;
  const index = Math.floor(rng() * pool.length);
  return pool[index];
}

function shuffleOptions(
  templates: readonly QuestionOptionTemplate[],
  originalCorrectId: ChoiceId,
  params: Record<string, string | number>,
  rng: () => number
): { options: ClientQuestionOption[]; correctAnswer: ChoiceId } {
  const items = templates.map((opt) => ({
    originalId: opt.id,
    label: interpolateTemplate(opt.labelTemplate, params),
  }));

  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }

  let mappedCorrect: ChoiceId = originalCorrectId;
  const options: ClientQuestionOption[] = items.map((item, idx) => {
    const assignedId = CHOICE_LETTERS[idx] ?? item.originalId;
    if (item.originalId === originalCorrectId) {
      mappedCorrect = assignedId;
    }
    return {
      id: assignedId,
      label: item.label,
    };
  });

  return { options, correctAnswer: mappedCorrect };
}

function materializeStage0(
  question: StoredQuestion,
  config: Stage0QuestionConfig,
  rng: () => number
): { client: ClientStage0QuestionPayload; server: ServerQuestionSpec } {
  const variant = pickVariant(config.variantPool, rng);
  const params = variant?.params ?? {};
  const originalAnswer = variant?.answerOption ?? "A";
  const { options, correctAnswer } = shuffleOptions(
    config.options,
    originalAnswer,
    params,
    rng
  );

  return {
    client: {
      id: question.id,
      stage: 0,
      orderIndex: question.orderIndex,
      type: question.type,
      language: config.language,
      pillar: config.pillar,
      title: question.title,
      prompt: interpolateTemplate(question.promptTemplate, params),
      code: "",
      points: question.points,
      options,
    },
    server: {
      id: question.id,
      stage: 0,
      orderIndex: question.orderIndex,
      type: question.type,
      title: question.title,
      points: question.points,
      correctAnswer,
    },
  };
}

function materializeStage1(
  question: StoredQuestion,
  config: Stage1QuestionConfig,
  rng: () => number
): { client: ClientStage1QuestionPayload; server: ServerQuestionSpec } {
  const variant = pickVariant(config.variantPool, rng);
  const params = variant?.params ?? {};
  const originalAnswer = variant?.answerOption ?? "A";
  const { options, correctAnswer } = shuffleOptions(
    config.options,
    originalAnswer,
    params,
    rng
  );

  return {
    client: {
      id: question.id,
      stage: 1,
      orderIndex: question.orderIndex,
      type: question.type,
      language: config.language,
      title: question.title,
      prompt: interpolateTemplate(question.promptTemplate, params),
      code: interpolateTemplate(question.codeTemplate, params),
      points: question.points,
      options,
    },
    server: {
      id: question.id,
      stage: 1,
      orderIndex: question.orderIndex,
      type: question.type,
      title: question.title,
      points: question.points,
      correctAnswer,
    },
  };
}

function materializeStage2(
  question: StoredQuestion,
  config: Stage2QuestionConfig,
  rng: () => number
): { client: ClientStage2QuestionPayload; server: ServerQuestionSpec } {
  const variant = pickVariant(config.variantPool, rng);
  const params = variant?.params ?? {};
  const referenceSql = variant
    ? interpolateTemplate(variant.referenceSqlTemplate, params)
    : "";

  return {
    client: {
      id: question.id,
      stage: 2,
      orderIndex: question.orderIndex,
      type: question.type,
      language: config.language,
      title: question.title,
      prompt: interpolateTemplate(question.promptTemplate, params),
      code: interpolateTemplate(question.codeTemplate, params),
      points: question.points,
      datasetSchemaSql: config.datasetSchemaSql,
      schemaSummary: structuredClone(config.schemaSummary),
      expectedColumns: [...config.expectedColumns],
      orderMatters: config.orderMatters,
    },
    server: {
      id: question.id,
      stage: 2,
      orderIndex: question.orderIndex,
      type: question.type,
      title: question.title,
      points: question.points,
      referenceSql,
      datasetSql: config.datasetSchemaSql,
      expectedColumns: [...config.expectedColumns],
      orderMatters: config.orderMatters,
    },
  };
}

function materializeStage3(
  question: StoredQuestion,
  config: Stage3QuestionConfig,
  rng: () => number
): { client: ClientStage3QuestionPayload; server: ServerQuestionSpec } {
  const variant = pickVariant(config.variantPool, rng);
  const params = variant?.params ?? {};
  const originalDefenseAnswer = variant?.defenseAnswerOption ?? "A";
  const { options: defenseOptions, correctAnswer: defenseCorrectAnswer } =
    shuffleOptions(config.defenseOptions, originalDefenseAnswer, params, rng);

  const sampleTests = structuredClone(config.sampleTests);
  const hiddenTests = structuredClone(variant?.hiddenTests ?? []);

  return {
    client: {
      id: question.id,
      stage: 3,
      orderIndex: question.orderIndex,
      type: question.type,
      language: config.language,
      title: question.title,
      prompt: interpolateTemplate(question.promptTemplate, params),
      code: interpolateTemplate(question.codeTemplate, params),
      points: question.points,
      entryFunctionName: config.entryFunctionName,
      debuggingPoints: config.debuggingPoints,
      defensePoints: config.defensePoints,
      sampleTests,
      defenseQuestion: interpolateTemplate(config.defenseQuestion, params),
      defenseOptions,
    },
    server: {
      id: question.id,
      stage: 3,
      orderIndex: question.orderIndex,
      type: question.type,
      title: question.title,
      points: question.points,
      entryFunctionName: config.entryFunctionName,
      debuggingPoints: config.debuggingPoints,
      defensePoints: config.defensePoints,
      hiddenTests,
      sampleTests,
      defenseCorrectAnswer,
    },
  };
}

function materializeCore(
  question: StoredQuestion,
  variantSeed: number
): { client: ClientQuestionPayload; server: ServerQuestionSpec } {
  const config = resolveConfig(question);
  const rng = createRng(
    mixSeed(variantSeed, config.stage, question.orderIndex, question.id)
  );

  switch (config.stage) {
    case 0:
      return materializeStage0(question, config, rng);
    case 1:
      return materializeStage1(question, config, rng);
    case 2:
      return materializeStage2(question, config, rng);
    case 3:
      return materializeStage3(question, config, rng);
  }
}

/**
 * Deterministically orders questions within a stage per candidate.
 * Stage 0 (Knowledge Sprint) shuffles question order per `variantSeed` to deter neighbor peeking,
 * while technical stages keep canonical `orderIndex` order.
 */
export function orderStageQuestionsForCandidate<
  T extends { id: number; stage: number; orderIndex: number },
>(stageQuestions: readonly T[], variantSeed: number): T[] {
  const copy = [...stageQuestions];
  if (copy.length <= 1 || copy[0]?.stage !== 0) {
    return copy;
  }

  const rng = createRng(mixSeed(variantSeed, 0, 999, 0));
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Materializes a deterministic candidate-specific question payload safe for browser delivery.
 * Strictly strips all answer keys, reference SQL, and hidden test cases.
 */
export function materializeQuestionForClient(
  question: StoredQuestion,
  variantSeed: number
): ClientQuestionPayload {
  return materializeCore(question, variantSeed).client;
}

/**
 * Materializes the authoritative server-side specification (including shuffled answer keys,
 * reference SQL, and hidden tests) matching the candidate's deterministic variantSeed.
 */
export function materializeQuestionForServer(
  question: StoredQuestion,
  variantSeed: number
): ServerQuestionSpec {
  return materializeCore(question, variantSeed).server;
}
