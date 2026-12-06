import { getPool } from "./index";

const DDL_STATEMENTS: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS batches (
    id INT AUTO_INCREMENT PRIMARY KEY,
    slug VARCHAR(120) NOT NULL,
    title VARCHAR(200) NOT NULL,
    subtitle VARCHAR(300) NOT NULL DEFAULT '',
    duration_seconds INT NOT NULL DEFAULT 900,
    knowledge_duration_seconds INT NOT NULL DEFAULT 0,
    status ENUM('draft', 'lobby', 'running', 'ended') NOT NULL DEFAULT 'draft',
    started_at DATETIME(3) NULL,
    ends_at DATETIME(3) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    UNIQUE KEY batches_slug_uq (slug)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS participants (
    id INT AUTO_INCREMENT PRIMARY KEY,
    batch_id INT NOT NULL,
    name VARCHAR(160) NOT NULL,
    email VARCHAR(200) NOT NULL,
    affiliation VARCHAR(200) NOT NULL DEFAULT '',
    token_hash VARCHAR(64) NOT NULL,
    token_code VARCHAR(32) NOT NULL,
    variant_seed INT NOT NULL,
    active_session_hash VARCHAR(128) NULL,
    status ENUM('not_joined', 'lobby', 'in_progress', 'submitted', 'frozen') NOT NULL DEFAULT 'not_joined',
    current_stage INT NOT NULL DEFAULT 1,
    started_at DATETIME(3) NULL,
    tech_started_at DATETIME(3) NULL,
    tech_ends_at DATETIME(3) NULL,
    submitted_at DATETIME(3) NULL,
    technical_score DOUBLE NOT NULL DEFAULT 0,
    knowledge_score DOUBLE NOT NULL DEFAULT 0,
    stage1_score DOUBLE NOT NULL DEFAULT 0,
    stage2_score DOUBLE NOT NULL DEFAULT 0,
    stage3_score DOUBLE NOT NULL DEFAULT 0,
    trust_score INT NOT NULL DEFAULT 100,
    disqualified_reason VARCHAR(500) NULL,
    last_seen_at DATETIME(3) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    UNIQUE KEY participants_token_hash_uq (token_hash),
    UNIQUE KEY participants_batch_email_uq (batch_id, email),
    KEY participants_batch_status_idx (batch_id, status),
    CONSTRAINT fk_participants_batch FOREIGN KEY (batch_id) REFERENCES batches(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS questions (
    id INT AUTO_INCREMENT PRIMARY KEY,
    batch_id INT NOT NULL,
    stage INT NOT NULL,
    order_index INT NOT NULL,
    type VARCHAR(64) NOT NULL,
    title VARCHAR(240) NOT NULL,
    prompt_template TEXT NOT NULL,
    code_template TEXT NOT NULL,
    config_json JSON NOT NULL,
    points DOUBLE NOT NULL,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY questions_batch_stage_idx (batch_id, stage, order_index),
    CONSTRAINT fk_questions_batch FOREIGN KEY (batch_id) REFERENCES batches(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS submissions (
    id INT AUTO_INCREMENT PRIMARY KEY,
    participant_id INT NOT NULL,
    question_id INT NOT NULL,
    stage INT NOT NULL,
    answer_payload_json JSON NOT NULL,
    defense_answer_json JSON NULL,
    is_correct TINYINT(1) NOT NULL DEFAULT 0,
    score_awarded DOUBLE NOT NULL DEFAULT 0,
    server_verified_at DATETIME(3) NULL,
    submitted_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    UNIQUE KEY submissions_participant_question_uq (participant_id, question_id),
    KEY submissions_participant_stage_idx (participant_id, stage),
    CONSTRAINT fk_submissions_participant FOREIGN KEY (participant_id) REFERENCES participants(id) ON DELETE CASCADE,
    CONSTRAINT fk_submissions_question FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS integrity_events (
    id INT AUTO_INCREMENT PRIMARY KEY,
    participant_id INT NOT NULL,
    batch_id INT NOT NULL,
    event_type VARCHAR(64) NOT NULL,
    severity ENUM('low', 'medium', 'high', 'critical') NOT NULL DEFAULT 'low',
    duration_ms INT NOT NULL DEFAULT 0,
    deduction INT NOT NULL DEFAULT 0,
    metadata_json JSON NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY integrity_events_batch_created_idx (batch_id, created_at),
    KEY integrity_events_participant_idx (participant_id),
    CONSTRAINT fk_integrity_participant FOREIGN KEY (participant_id) REFERENCES participants(id) ON DELETE CASCADE,
    CONSTRAINT fk_integrity_batch FOREIGN KEY (batch_id) REFERENCES batches(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS code_replay_chunks (
    id INT AUTO_INCREMENT PRIMARY KEY,
    participant_id INT NOT NULL,
    question_id INT NOT NULL,
    seq_index INT NOT NULL,
    events_json JSON NOT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    UNIQUE KEY replay_participant_question_seq_uq (participant_id, question_id, seq_index),
    CONSTRAINT fk_replay_participant FOREIGN KEY (participant_id) REFERENCES participants(id) ON DELETE CASCADE,
    CONSTRAINT fk_replay_question FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS rate_limits (
    rate_key VARCHAR(190) PRIMARY KEY,
    hits INT NOT NULL DEFAULT 1,
    window_reset_at DATETIME(3) NOT NULL,
    KEY rate_limits_reset_idx (window_reset_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
];

interface AdditiveColumnSpec {
  tableName: string;
  columnName: string;
  columnDdl: string;
}

const ADDITIVE_COLUMNS: readonly AdditiveColumnSpec[] = [
  {
    tableName: "batches",
    columnName: "knowledge_duration_seconds",
    columnDdl: "INT NOT NULL DEFAULT 0 AFTER duration_seconds",
  },
  {
    tableName: "participants",
    columnName: "knowledge_score",
    columnDdl: "DOUBLE NOT NULL DEFAULT 0 AFTER technical_score",
  },
  {
    tableName: "participants",
    columnName: "tech_started_at",
    columnDdl: "DATETIME(3) NULL AFTER started_at",
  },
  {
    tableName: "participants",
    columnName: "tech_ends_at",
    columnDdl: "DATETIME(3) NULL AFTER tech_started_at",
  },
];

async function ensureColumnExists(
  pool: ReturnType<typeof getPool>,
  spec: AdditiveColumnSpec
): Promise<void> {
  const [rows] = await pool.query(
    `SELECT COUNT(*) AS cnt
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = ?
       AND COLUMN_NAME = ?`,
    [spec.tableName, spec.columnName]
  );
  const firstRow = Array.isArray(rows) ? (rows[0] as { cnt?: number | string }) : undefined;
  const count = Number(firstRow?.cnt ?? 0);
  if (count === 0) {
    await pool.query(
      `ALTER TABLE \`${spec.tableName}\` ADD COLUMN \`${spec.columnName}\` ${spec.columnDdl}`
    );
  }
}

let readyPromise: Promise<void> | null = null;

/**
 * Idempotently creates all required MySQL tables and indexes if they do not exist,
 * and applies non-destructive additive column migrations for existing databases.
 */
export async function ensureDatabaseReady(): Promise<void> {
  if (!readyPromise) {
    readyPromise = (async () => {
      const pool = getPool();
      for (const ddl of DDL_STATEMENTS) {
        await pool.query(ddl);
      }
      for (const spec of ADDITIVE_COLUMNS) {
        await ensureColumnExists(pool, spec);
      }
    })().catch((err) => {
      readyPromise = null;
      throw err;
    });
  }
  return readyPromise;
}

const isCliEntry =
  typeof process !== "undefined" &&
  !process.env.VITEST &&
  Array.isArray(process.argv) &&
  typeof process.argv[1] === "string" &&
  /[\\/]migrate\.(ts|js|mjs|cjs)$/.test(process.argv[1]);

if (isCliEntry) {
  ensureDatabaseReady()
    .then(async () => {
      console.log("Database schema verified/migrated successfully.");
      await getPool().end();
    })
    .catch((err) => {
      console.error("Database migration failed:", err instanceof Error ? err.message : err);
      process.exit(1);
    });
}
