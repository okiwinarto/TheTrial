"use strict";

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

function safeClone(value) {
  try {
    return JSON.parse(JSON.stringify(value));
  } catch {
    return value;
  }
}

function compileEntryFunction(candidateCode, entryFunctionName) {
  const wrappedSource = `
    "use strict";
    const fetch = undefined;
    const XMLHttpRequest = undefined;
    const WebSocket = undefined;
    const EventSource = undefined;
    const importScripts = undefined;
    const postMessage = undefined;
    const self = undefined;
    const globalThis = undefined;
    ${candidateCode}
    return typeof ${entryFunctionName} === "function" ? ${entryFunctionName} : null;
  `;
  const factory = new Function(wrappedSource);
  return factory();
}

self.onmessage = function (event) {
  const payload = event.data || {};
  const { jobId, candidateCode, entryFunctionName, tests } = payload;
  const testList = Array.isArray(tests) ? tests : [];

  if (
    typeof entryFunctionName !== "string" ||
    !VALID_IDENTIFIER_RE.test(entryFunctionName)
  ) {
    self.postMessage({
      jobId,
      timedOut: false,
      passedTests: 0,
      totalTests: testList.length,
      results: [],
      error: "Invalid entry function name.",
    });
    return;
  }

  if (typeof candidateCode !== "string" || candidateCode.trim().length === 0) {
    self.postMessage({
      jobId,
      timedOut: false,
      passedTests: 0,
      totalTests: testList.length,
      results: [],
      error: "Code editor is empty.",
    });
    return;
  }

  let fn;
  try {
    fn = compileEntryFunction(candidateCode, entryFunctionName);
  } catch (err) {
    self.postMessage({
      jobId,
      timedOut: false,
      passedTests: 0,
      totalTests: testList.length,
      results: [],
      error: err instanceof Error ? err.message : String(err),
    });
    return;
  }

  if (typeof fn !== "function") {
    self.postMessage({
      jobId,
      timedOut: false,
      passedTests: 0,
      totalTests: testList.length,
      results: [],
      error: `Function "${entryFunctionName}" was not found or is not a function.`,
    });
    return;
  }

  const results = [];
  let passedTests = 0;

  for (let i = 0; i < testList.length; i++) {
    const testCase = testList[i] || {};
    const label =
      typeof testCase.label === "string" ? testCase.label : `Sample ${i + 1}`;
    const args = safeClone(Array.isArray(testCase.args) ? testCase.args : []);

    try {
      const actual = fn(...args);
      const passed = deepEqual(actual, testCase.expected);
      if (passed) {
        passedTests++;
      }
      results.push({
        label,
        passed,
        actual: actual === undefined ? null : safeClone(actual),
        expected: testCase.expected,
      });
    } catch (err) {
      results.push({
        label,
        passed: false,
        actual: null,
        expected: testCase.expected,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  self.postMessage({
    jobId,
    timedOut: false,
    passedTests,
    totalTests: testList.length,
    results,
  });
};
