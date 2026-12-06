import { sql } from "drizzle-orm";
import {
  boolean,
  datetime,
  double,
  index,
  int,
  json,
  mysqlEnum,
  mysqlTable,
  text,
  uniqueIndex,
  varchar,
} from "drizzle-orm/mysql-core";
import type { QuestionConfig } from "@/lib/seed/default-questions";

export const batches = mysqlTable(
  "batches",
  {
    id: int("id").autoincrement().primaryKey(),
    slug: varchar("slug", { length: 120 }).notNull(),
    title: varchar("title", { length: 200 }).notNull(),
    subtitle: varchar("subtitle", { length: 300 }).notNull().default(""),
    durationSeconds: int("duration_seconds").notNull().default(900),
    knowledgeDurationSeconds: int("knowledge_duration_seconds")
      .notNull()
      .default(0),
    status: mysqlEnum("status", ["draft", "lobby", "running", "ended"])
      .notNull()
      .default("draft"),
    startedAt: datetime("started_at", { mode: "date", fsp: 3 }),
    endsAt: datetime("ends_at", { mode: "date", fsp: 3 }),
    createdAt: datetime("created_at", { mode: "date", fsp: 3 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
  },
  (table) => [uniqueIndex("batches_slug_uq").on(table.slug)]
);

export const participants = mysqlTable(
  "participants",
  {
    id: int("id").autoincrement().primaryKey(),
    batchId: int("batch_id")
      .notNull()
      .references(() => batches.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 160 }).notNull(),
    email: varchar("email", { length: 200 }).notNull(),
    affiliation: varchar("affiliation", { length: 200 }).notNull().default(""),
    tokenHash: varchar("token_hash", { length: 64 }).notNull(),
    tokenCode: varchar("token_code", { length: 32 }).notNull(),
    variantSeed: int("variant_seed").notNull(),
    activeSessionHash: varchar("active_session_hash", { length: 128 }),
    status: mysqlEnum("status", [
      "not_joined",
      "lobby",
      "in_progress",
      "submitted",
      "frozen",
    ])
      .notNull()
      .default("not_joined"),
    currentStage: int("current_stage").notNull().default(1),
    startedAt: datetime("started_at", { mode: "date", fsp: 3 }),
    techStartedAt: datetime("tech_started_at", { mode: "date", fsp: 3 }),
    techEndsAt: datetime("tech_ends_at", { mode: "date", fsp: 3 }),
    submittedAt: datetime("submitted_at", { mode: "date", fsp: 3 }),
    technicalScore: double("technical_score").notNull().default(0),
    knowledgeScore: double("knowledge_score").notNull().default(0),
    stage1Score: double("stage1_score").notNull().default(0),
    stage2Score: double("stage2_score").notNull().default(0),
    stage3Score: double("stage3_score").notNull().default(0),
    trustScore: int("trust_score").notNull().default(100),
    disqualifiedReason: varchar("disqualified_reason", { length: 500 }),
    lastSeenAt: datetime("last_seen_at", { mode: "date", fsp: 3 }),
    createdAt: datetime("created_at", { mode: "date", fsp: 3 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
  },
  (table) => [
    uniqueIndex("participants_token_hash_uq").on(table.tokenHash),
    uniqueIndex("participants_batch_email_uq").on(table.batchId, table.email),
    index("participants_batch_status_idx").on(table.batchId, table.status),
  ]
);

export const questions = mysqlTable(
  "questions",
  {
    id: int("id").autoincrement().primaryKey(),
    batchId: int("batch_id")
      .notNull()
      .references(() => batches.id, { onDelete: "cascade" }),
    stage: int("stage").notNull(),
    orderIndex: int("order_index").notNull(),
    type: varchar("type", { length: 64 }).notNull(),
    title: varchar("title", { length: 240 }).notNull(),
    promptTemplate: text("prompt_template").notNull(),
    codeTemplate: text("code_template").notNull(),
    configJson: json("config_json").$type<QuestionConfig>().notNull(),
    points: double("points").notNull(),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: datetime("created_at", { mode: "date", fsp: 3 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
  },
  (table) => [
    index("questions_batch_stage_idx").on(
      table.batchId,
      table.stage,
      table.orderIndex
    ),
  ]
);

export const submissions = mysqlTable(
  "submissions",
  {
    id: int("id").autoincrement().primaryKey(),
    participantId: int("participant_id")
      .notNull()
      .references(() => participants.id, { onDelete: "cascade" }),
    questionId: int("question_id")
      .notNull()
      .references(() => questions.id, { onDelete: "cascade" }),
    stage: int("stage").notNull(),
    answerPayloadJson: json("answer_payload_json")
      .$type<Record<string, unknown>>()
      .notNull(),
    defenseAnswerJson: json("defense_answer_json").$type<Record<
      string,
      unknown
    > | null>(),
    isCorrect: boolean("is_correct").notNull().default(false),
    scoreAwarded: double("score_awarded").notNull().default(0),
    serverVerifiedAt: datetime("server_verified_at", { mode: "date", fsp: 3 }),
    submittedAt: datetime("submitted_at", { mode: "date", fsp: 3 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
  },
  (table) => [
    uniqueIndex("submissions_participant_question_uq").on(
      table.participantId,
      table.questionId
    ),
    index("submissions_participant_stage_idx").on(
      table.participantId,
      table.stage
    ),
  ]
);

export const integrityEvents = mysqlTable(
  "integrity_events",
  {
    id: int("id").autoincrement().primaryKey(),
    participantId: int("participant_id")
      .notNull()
      .references(() => participants.id, { onDelete: "cascade" }),
    batchId: int("batch_id")
      .notNull()
      .references(() => batches.id, { onDelete: "cascade" }),
    eventType: varchar("event_type", { length: 64 }).notNull(),
    severity: mysqlEnum("severity", ["low", "medium", "high", "critical"])
      .notNull()
      .default("low"),
    durationMs: int("duration_ms").notNull().default(0),
    deduction: int("deduction").notNull().default(0),
    metadataJson: json("metadata_json").$type<Record<string, unknown> | null>(),
    createdAt: datetime("created_at", { mode: "date", fsp: 3 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
  },
  (table) => [
    index("integrity_events_batch_created_idx").on(
      table.batchId,
      table.createdAt
    ),
    index("integrity_events_participant_idx").on(table.participantId),
  ]
);

export const codeReplayChunks = mysqlTable(
  "code_replay_chunks",
  {
    id: int("id").autoincrement().primaryKey(),
    participantId: int("participant_id")
      .notNull()
      .references(() => participants.id, { onDelete: "cascade" }),
    questionId: int("question_id")
      .notNull()
      .references(() => questions.id, { onDelete: "cascade" }),
    seqIndex: int("seq_index").notNull(),
    eventsJson: json("events_json").$type<unknown[]>().notNull(),
    createdAt: datetime("created_at", { mode: "date", fsp: 3 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
  },
  (table) => [
    uniqueIndex("replay_participant_question_seq_uq").on(
      table.participantId,
      table.questionId,
      table.seqIndex
    ),
  ]
);

export const rateLimits = mysqlTable(
  "rate_limits",
  {
    rateKey: varchar("rate_key", { length: 190 }).primaryKey(),
    hits: int("hits").notNull().default(1),
    windowResetAt: datetime("window_reset_at", { mode: "date", fsp: 3 }).notNull(),
  },
  (table) => [index("rate_limits_reset_idx").on(table.windowResetAt)]
);

export const schema = {
  batches,
  participants,
  questions,
  submissions,
  integrityEvents,
  codeReplayChunks,
  rateLimits,
};

export type BatchRow = typeof batches.$inferSelect;
export type ParticipantRow = typeof participants.$inferSelect;
export type QuestionRow = typeof questions.$inferSelect;
export type SubmissionRow = typeof submissions.$inferSelect;
export type IntegrityEventRow = typeof integrityEvents.$inferSelect;
export type CodeReplayChunkRow = typeof codeReplayChunks.$inferSelect;
