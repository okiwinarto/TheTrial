import { parentPort } from "node:worker_threads";
import vm from "node:vm";

if (!parentPort) {
  throw new Error("stage3-worker-script.mjs must run inside a worker thread");
}

const VALID_IDENTIFIER_RE = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

function deepEqual(a, b) {
  if (Object.is(a, b)) return true;
  if (a === null || b === null || typeof a !== "object" || typeof b !== "object") {
    return false;
  }
  if (Array.isArray(a) !== Array.isArray(b)) {
    return false;
  }
  if (Array.isArray(a)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!deepEqual(a[i], b[i])) return false;
    }
    return true;
  }

  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  for (const key of keysA) {
    if (!Object.prototype.hasOwnProperty.call(b, key)) return false;
    if (!deepEqual(a[key], b[key])) return false;
  }
  return true;
}

function isVmTimeoutError(err) {
  try {
    if (!err || typeof err !== "object") return false;
    if (err.code === "ERR_SCRIPT_EXECUTION_TIMEOUT") return true;
    return typeof err.message === "string" && /timed out/i.test(err.message);
  } catch {
    return false;
  }
}

function safeExtractErrorMessage(err) {
  try {
    if (err instanceof Error) {
      return typeof err.message === "string" ? err.message : "Runtime error";
    }
    if (typeof err === "string") {
      return err;
    }
    if (err && typeof err === "object" && "message" in err) {
      const msg = err.message;
      if (typeof msg === "string") return msg;
    }
    return String(err);
  } catch {
    return "Unserializable error thrown by candidate code";
  }
}

function isSyntaxErrorSafe(err) {
  try {
    return err instanceof SyntaxError;
  } catch {
    return false;
  }
}

parentPort.on("message", (payload) => {
  const { jobId, candidateCode, entryFunctionName, tests, timeoutMs } = payload;
  const totalTests = Array.isArray(tests) ? tests.length : 0;
  const budgetMs =
    typeof timeoutMs === "number" && timeoutMs > 0 ? timeoutMs : 450;

  if (
    typeof entryFunctionName !== "string" ||
    !VALID_IDENTIFIER_RE.test(entryFunctionName)
  ) {
    parentPort.postMessage({
      jobId,
      timedOut: false,
      passedTests: 0,
      totalTests,
      error: "Invalid entry function name",
    });
    return;
  }

  const startedAt = Date.now();
  let passedTests = 0;
  let firstError;

  for (const testCase of tests) {
    const remainingCompileMs = budgetMs - (Date.now() - startedAt);
    if (remainingCompileMs <= 0) {
      parentPort.postMessage({
        jobId,
        timedOut: true,
        passedTests: 0,
        totalTests,
        error: "VM execution timed out",
      });
      return;
    }

    const context = vm.createContext(Object.create(null), {
      codeGeneration: { strings: false, wasm: false },
      microtaskMode: "afterEvaluate",
    });

    try {
      vm.runInNewContext(candidateCode, context, {
        timeout: remainingCompileMs,
      });

      const remainingExecMs = budgetMs - (Date.now() - startedAt);
      if (remainingExecMs <= 0) {
        parentPort.postMessage({
          jobId,
          timedOut: true,
          passedTests: 0,
          totalTests,
          error: "VM execution timed out",
        });
        return;
      }

      const serializedArgs = JSON.stringify(JSON.stringify(testCase.args ?? []));
      const runnerSource = `
        (function() {
          if (typeof ${entryFunctionName} !== "function") {
            throw new Error("Entry function '${entryFunctionName}' is not defined");
          }
          const __args = JSON.parse(${serializedArgs});
          const __result = ${entryFunctionName}(...__args);
          return JSON.stringify({ hasValue: __result !== undefined, value: __result });
        })()
      `;

      const serializedResult = vm.runInNewContext(runnerSource, context, {
        timeout: remainingExecMs,
      });
      if (typeof serializedResult !== "string") {
        if (!firstError) {
          firstError = "Candidate result could not be serialized to JSON";
        }
        continue;
      }
      const parsed = JSON.parse(serializedResult);
      const actual = parsed && parsed.hasValue ? parsed.value : undefined;
      if (deepEqual(actual, testCase.expected)) {
        passedTests++;
      }
    } catch (err) {
      if (isVmTimeoutError(err)) {
        parentPort.postMessage({
          jobId,
          timedOut: true,
          passedTests: 0,
          totalTests,
          error: "VM execution timed out",
        });
        return;
      }
      if (!firstError) {
        firstError = safeExtractErrorMessage(err);
      }
      if (isSyntaxErrorSafe(err)) {
        break;
      }
    }
  }

  parentPort.postMessage({
    jobId,
    timedOut: false,
    passedTests,
    totalTests,
    error: firstError,
  });
});
