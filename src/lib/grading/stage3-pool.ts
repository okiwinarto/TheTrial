import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Worker } from "node:worker_threads";
import type { Stage3TestCase } from "@/lib/seed/default-questions";
import type { ServerQuestionSpec } from "@/lib/trial/variants";

const MAX_WORKERS = 2;
const VM_TIMEOUT_MS = 450;
const HARD_WORKER_TIMEOUT_MS = 500;
const MAX_CODE_BYTES = 65_536;
const VALID_IDENTIFIER_RE = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

export interface Stage3GradeResult {
  debuggingScore: number;
  defenseScore: number;
  passedTests: number;
  totalTests: number;
  timedOut: boolean;
  error?: string;
}

interface WorkerRunResult {
  jobId: number;
  timedOut: boolean;
  passedTests: number;
  totalTests: number;
  error?: string;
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
      "stage3-worker-script.mjs"
    ),
    path.join(
      path.dirname(fileURLToPath(import.meta.url)),
      "stage3-worker-script.mjs"
    ),
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  throw new Error(
    `Missing Stage 3 worker script; checked: ${candidates.join(", ")}`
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
    resourceLimits: {
      maxOldGenerationSizeMb: 64,
      maxYoungGenerationSizeMb: 16,
    },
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

async function runInPooledWorker(
  candidateCode: string,
  entryFunctionName: string,
  tests: Stage3TestCase[]
): Promise<Omit<WorkerRunResult, "jobId">> {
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
      timedOut: false,
      passedTests: 0,
      totalTests: tests.length,
      error:
        err instanceof Error
          ? err.message
          : "Failed to initialize Stage 3 worker",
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

    const finish = (
      result: Omit<WorkerRunResult, "jobId">,
      keepWorker: boolean
    ) => {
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

    const onMessage = (msg: WorkerRunResult) => {
      if (!msg || msg.jobId !== jobId) return;
      finish(
        {
          timedOut: Boolean(msg.timedOut),
          passedTests: msg.timedOut ? 0 : msg.passedTests,
          totalTests: msg.totalTests,
          error: msg.error,
        },
        !msg.timedOut
      );
    };

    const onError = (err: Error) => {
      finish(
        {
          timedOut: false,
          passedTests: 0,
          totalTests: tests.length,
          error: err.message,
        },
        false
      );
    };

    const onExit = (code: number) => {
      finish(
        {
          timedOut: false,
          passedTests: 0,
          totalTests: tests.length,
          error: `Worker exited unexpectedly with code ${code}`,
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
            timedOut: true,
            passedTests: 0,
            totalTests: tests.length,
            error: `Worker execution timed out after ${HARD_WORKER_TIMEOUT_MS}ms`,
          },
          false
        );
      }, HARD_WORKER_TIMEOUT_MS);

      worker.postMessage({
        jobId,
        candidateCode,
        entryFunctionName,
        tests,
        timeoutMs: VM_TIMEOUT_MS,
      });
    } catch (err) {
      finish(
        {
          timedOut: false,
          passedTests: 0,
          totalTests: tests.length,
          error:
            err instanceof Error
              ? err.message
              : "Failed to dispatch Stage 3 worker job",
        },
        false
      );
    }
  });
}

/**
 * Terminates all idle pooled workers (useful for clean shutdown in tests or CLI scripts).
 */
export async function shutdownStage3WorkerPool(): Promise<void> {
  const workersToClose = idleWorkers.splice(0, idleWorkers.length);
  await Promise.all(workersToClose.map((worker) => worker.terminate()));
}

/**
 * Grades Stage 3 JS debugging in a bounded worker_threads + frozen vm.runInNewContext
 * sandbox pool, awarding proportional partial credit and gating Rapid Code Defense
 * on >= 1 passing hidden test.
 */
export async function gradeStage3Debugging(
  spec: ServerQuestionSpec,
  candidateCode: string,
  defenseAnswer?: string
): Promise<Stage3GradeResult> {
  const hiddenTests = spec.hiddenTests ?? [];
  const totalTests = hiddenTests.length;
  const defenseMaxPoints = spec.defensePoints ?? 4;
  const debugMaxPoints =
    spec.debuggingPoints ?? Math.max(0, spec.points - defenseMaxPoints);

  if (
    spec.stage !== 3 ||
    !spec.entryFunctionName ||
    !VALID_IDENTIFIER_RE.test(spec.entryFunctionName)
  ) {
    return {
      debuggingScore: 0,
      defenseScore: 0,
      passedTests: 0,
      totalTests,
      timedOut: false,
      error: "Invalid Stage 3 question specification",
    };
  }

  if (totalTests === 0) {
    return {
      debuggingScore: 0,
      defenseScore: 0,
      passedTests: 0,
      totalTests: 0,
      timedOut: false,
      error: "No hidden tests configured for Stage 3 question",
    };
  }

  if (typeof candidateCode !== "string" || candidateCode.trim().length === 0) {
    return {
      debuggingScore: 0,
      defenseScore: 0,
      passedTests: 0,
      totalTests,
      timedOut: false,
      error: "Candidate code cannot be empty",
    };
  }

  if (Buffer.byteLength(candidateCode, "utf8") > MAX_CODE_BYTES) {
    return {
      debuggingScore: 0,
      defenseScore: 0,
      passedTests: 0,
      totalTests,
      timedOut: false,
      error: "Candidate code exceeds maximum allowed size",
    };
  }

  const runResult = await runInPooledWorker(
    candidateCode,
    spec.entryFunctionName,
    hiddenTests
  );

  const passedTests = runResult.timedOut ? 0 : runResult.passedTests;
  const debuggingScore =
    passedTests > 0
      ? Number(((passedTests / totalTests) * debugMaxPoints).toFixed(2))
      : 0;

  const normalizedDefense =
    typeof defenseAnswer === "string" ? defenseAnswer.trim().toUpperCase() : "";
  const expectedDefense =
    typeof spec.defenseCorrectAnswer === "string"
      ? spec.defenseCorrectAnswer.trim().toUpperCase()
      : "";
  const defenseScore =
    !runResult.timedOut &&
    passedTests >= 1 &&
    expectedDefense.length > 0 &&
    normalizedDefense === expectedDefense
      ? defenseMaxPoints
      : 0;

  return {
    debuggingScore,
    defenseScore,
    passedTests,
    totalTests,
    timedOut: runResult.timedOut,
    ...(runResult.error ? { error: runResult.error } : {}),
  };
}
