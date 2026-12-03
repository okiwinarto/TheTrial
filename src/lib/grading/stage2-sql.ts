import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Worker } from "node:worker_threads";
import type { ServerQuestionSpec } from "@/lib/trial/variants";

const MAX_WORKERS = 2;
const HARD_SQL_TIMEOUT_MS = 800;
const WORKER_RESOURCE_LIMITS = {
  maxOldGenerationSizeMb: 64,
  maxYoungGenerationSizeMb: 16,
} as const;
const FORBIDDEN_KEYWORD_RE =
  /\b(PRAGMA|ATTACH|DETACH|DROP|DELETE|INSERT|UPDATE|ALTER|CREATE|REPLACE|VACUUM)\b/i;

export type SqlValidationResult =
  | { ok: true; cleanSql: string }
  | { ok: false; reason: string };

export interface Stage2GradeResult {
  isCorrect: boolean;
  scoreAwarded: number;
  error?: string;
  rowCount?: number;
}

interface Stage2WorkerResponse {
  jobId: number;
  result: Stage2GradeResult;
}

const idleWorkers: Worker[] = [];
const waitQueue: Array<() => void> = [];
let activeSlots = 0;
let nextJobId = 1;

function resolveWorkerScriptPath(): string {
  const candidates = [
    path.join(
      process.cwd(),
      "src",
      "lib",
      "grading",
      "stage2-worker-script.mjs"
    ),
    path.join(
      path.dirname(fileURLToPath(import.meta.url)),
      "stage2-worker-script.mjs"
    ),
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  throw new Error(
    `Missing Stage 2 worker script; checked: ${candidates.join(", ")}`
  );
}

async function acquirePoolSlot(): Promise<void> {
  if (activeSlots < MAX_WORKERS) {
    activeSlots++;
    return;
  }
  await new Promise<void>((resolve) => {
    waitQueue.push(resolve);
  });
}

function releasePoolSlot(): void {
  const nextWaiter = waitQueue.shift();
  if (nextWaiter) {
    nextWaiter();
    return;
  }
  activeSlots = Math.max(0, activeSlots - 1);
}

function checkoutWorker(): Worker {
  const existing = idleWorkers.pop();
  if (existing) {
    existing.ref();
    return existing;
  }
  return new Worker(resolveWorkerScriptPath(), {
    resourceLimits: WORKER_RESOURCE_LIMITS,
  });
}

function returnHealthyWorker(worker: Worker): void {
  worker.unref();
  if (idleWorkers.length < MAX_WORKERS) {
    idleWorkers.push(worker);
    return;
  }
  void worker.terminate();
}

export function resolveSqlWasmPath(): string {
  const publicWasm = path.join(process.cwd(), "public", "wasm", "sql-wasm.wasm");
  if (fs.existsSync(publicWasm)) {
    return publicWasm;
  }

  try {
    const req = createRequire(import.meta.url);
    const resolved = path.join(path.dirname(req.resolve("sql.js")), "sql-wasm.wasm");
    if (fs.existsSync(resolved)) {
      return resolved;
    }
  } catch {
    // Fall through to process.cwd()/node_modules lookup
  }

  return path.join(
    process.cwd(),
    "node_modules",
    "sql.js",
    "dist",
    "sql-wasm.wasm"
  );
}

/**
 * Terminates all idle pooled Stage 2 SQL workers (useful for clean shutdown in tests or CLI scripts).
 */
export async function shutdownStage2WorkerPool(): Promise<void> {
  const workersToClose = idleWorkers.splice(0, idleWorkers.length);
  await Promise.all(workersToClose.map((worker) => worker.terminate()));
}

/**
 * Strips SQL comments outside quoted literals/identifiers and tracks whether
 * unquoted syntax remains valid, single-statement, and strictly read-only.
 */
function stripCommentsAndMaskStrings(sql: string):
  | { ok: true; cleanSql: string; syntaxOnlySql: string }
  | { ok: false; reason: string } {
  const cleanChars: string[] = [];
  const syntaxChars: string[] = [];

  let i = 0;
  while (i < sql.length) {
    const ch = sql[i]!;
    const next = sql[i + 1];

    // Single-line comment --
    if (ch === "-" && next === "-") {
      i += 2;
      while (i < sql.length && sql[i] !== "\n") {
        i++;
      }
      cleanChars.push(" ");
      syntaxChars.push(" ");
      continue;
    }

    // Block comment /* ... */
    if (ch === "/" && next === "*") {
      i += 2;
      let closed = false;
      while (i < sql.length) {
        if (sql[i] === "*" && sql[i + 1] === "/") {
          i += 2;
          closed = true;
          break;
        }
        i++;
      }
      if (!closed) {
        return { ok: false, reason: "Unclosed SQL block comment" };
      }
      cleanChars.push(" ");
      syntaxChars.push(" ");
      continue;
    }

    // Single-quoted string literal ('...' with '' escape)
    if (ch === "'") {
      cleanChars.push(ch);
      syntaxChars.push("'");
      i++;
      let closed = false;
      while (i < sql.length) {
        const inner = sql[i]!;
        cleanChars.push(inner);
        if (inner === "'") {
          if (sql[i + 1] === "'") {
            cleanChars.push("'");
            i += 2;
            continue;
          }
          syntaxChars.push("'");
          i++;
          closed = true;
          break;
        }
        syntaxChars.push(" ");
        i++;
      }
      if (!closed) {
        return { ok: false, reason: "Unclosed SQL string literal" };
      }
      continue;
    }

    // Double-quoted or backtick identifier
    if (ch === '"' || ch === "`") {
      const quote = ch;
      cleanChars.push(ch);
      syntaxChars.push(ch);
      i++;
      let closed = false;
      while (i < sql.length) {
        const inner = sql[i]!;
        cleanChars.push(inner);
        syntaxChars.push(inner);
        if (inner === quote) {
          if (sql[i + 1] === quote) {
            cleanChars.push(quote);
            syntaxChars.push(quote);
            i += 2;
            continue;
          }
          i++;
          closed = true;
          break;
        }
        i++;
      }
      if (!closed) {
        return { ok: false, reason: "Unclosed SQL quoted identifier" };
      }
      continue;
    }

    cleanChars.push(ch);
    syntaxChars.push(ch);
    i++;
  }

  return {
    ok: true,
    cleanSql: cleanChars.join("").trim(),
    syntaxOnlySql: syntaxChars.join("").trim(),
  };
}

/**
 * Validates that candidate SQL is a single read-only SELECT/WITH statement
 * with no stacked statements or destructive/configuration keywords.
 */
export function validateReadOnlySql(sql: string): SqlValidationResult {
  if (typeof sql !== "string") {
    return { ok: false, reason: "SQL query must be a string" };
  }

  const stripped = stripCommentsAndMaskStrings(sql);
  if (!stripped.ok) {
    return stripped;
  }

  let { cleanSql, syntaxOnlySql } = stripped;
  if (cleanSql.endsWith(";")) {
    cleanSql = cleanSql.slice(0, -1).trim();
    syntaxOnlySql = syntaxOnlySql.slice(0, -1).trim();
  }

  if (cleanSql.length === 0) {
    return { ok: false, reason: "SQL query cannot be empty" };
  }

  if (syntaxOnlySql.includes(";")) {
    return {
      ok: false,
      reason: "Multiple or stacked SQL statements are not allowed",
    };
  }

  if (!/^(SELECT|WITH)\b/i.test(cleanSql)) {
    return {
      ok: false,
      reason: "Only a single SELECT or WITH query is permitted",
    };
  }

  if (FORBIDDEN_KEYWORD_RE.test(syntaxOnlySql)) {
    return {
      ok: false,
      reason: "Forbidden SQL keyword detected in read-only query",
    };
  }

  return { ok: true, cleanSql };
}

async function runSqlInPooledWorker(params: {
  wasmPath: string;
  datasetSql: string;
  referenceSql: string;
  candidateSql: string;
  expectedColumns: readonly string[];
  orderMatters: boolean;
  points: number;
}): Promise<Stage2GradeResult> {
  await acquirePoolSlot();
  let slotReleased = false;
  const releaseOnce = () => {
    if (!slotReleased) {
      slotReleased = true;
      releasePoolSlot();
    }
  };

  let worker: Worker;
  try {
    worker = checkoutWorker();
  } catch (err) {
    releaseOnce();
    return {
      isCorrect: false,
      scoreAwarded: 0,
      error:
        err instanceof Error
          ? err.message
          : "Failed to initialize Stage 2 SQL worker",
    };
  }

  const jobId = nextJobId++;

  return new Promise((resolve) => {
    let settled = false;
    let hardTimer: ReturnType<typeof setTimeout> | undefined;

    const cleanup = () => {
      if (hardTimer !== undefined) {
        clearTimeout(hardTimer);
      }
      worker.off("message", onMessage);
      worker.off("error", onError);
      worker.off("exit", onExit);
    };

    const finish = (result: Stage2GradeResult, keepWorker: boolean) => {
      if (settled) return;
      settled = true;
      cleanup();
      try {
        if (keepWorker) {
          returnHealthyWorker(worker);
        } else {
          void worker.terminate();
        }
      } finally {
        releaseOnce();
        resolve(result);
      }
    };

    const onMessage = (msg: Stage2WorkerResponse) => {
      if (!msg || msg.jobId !== jobId) return;
      finish(msg.result, true);
    };

    const onError = (err: Error) => {
      finish(
        {
          isCorrect: false,
          scoreAwarded: 0,
          error: err.message,
        },
        false
      );
    };

    const onExit = (code: number) => {
      finish(
        {
          isCorrect: false,
          scoreAwarded: 0,
          error: `Stage 2 SQL worker exited unexpectedly with code ${code}`,
        },
        false
      );
    };

    try {
      worker.on("message", onMessage);
      worker.on("error", onError);
      worker.on("exit", onExit);

      hardTimer = setTimeout(() => {
        finish(
          {
            isCorrect: false,
            scoreAwarded: 0,
            error: "SQL query timed out.",
          },
          false
        );
      }, HARD_SQL_TIMEOUT_MS);

      worker.postMessage({
        jobId,
        ...params,
      });
    } catch (err) {
      finish(
        {
          isCorrect: false,
          scoreAwarded: 0,
          error:
            err instanceof Error
              ? err.message
              : "Failed to dispatch Stage 2 SQL worker job",
        },
        false
      );
    }
  });
}

/**
 * Grades a Stage 2 candidate SQL query against the server reference SQL inside a
 * bounded worker_threads pool with an 800ms execution timeout and resource limits.
 */
export async function gradeStage2Sql(
  spec: ServerQuestionSpec,
  candidateSql: string
): Promise<Stage2GradeResult> {
  if (spec.stage !== 2 || !spec.referenceSql || !spec.datasetSql) {
    return {
      isCorrect: false,
      scoreAwarded: 0,
      error: "Invalid Stage 2 question specification",
    };
  }

  const validation = validateReadOnlySql(candidateSql);
  if (!validation.ok) {
    return {
      isCorrect: false,
      scoreAwarded: 0,
      error: validation.reason,
    };
  }

  const refValidation = validateReadOnlySql(spec.referenceSql);
  if (!refValidation.ok) {
    return {
      isCorrect: false,
      scoreAwarded: 0,
      error: "Invalid reference SQL configuration",
    };
  }

  return runSqlInPooledWorker({
    wasmPath: resolveSqlWasmPath(),
    datasetSql: spec.datasetSql,
    referenceSql: refValidation.cleanSql,
    candidateSql: validation.cleanSql,
    expectedColumns: spec.expectedColumns ?? [],
    orderMatters: Boolean(spec.orderMatters),
    points: spec.points,
  });
}
