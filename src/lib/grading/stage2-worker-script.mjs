import { parentPort } from "node:worker_threads";
import initSqlJs from "sql.js";

if (!parentPort) {
  throw new Error("stage2-worker-script.mjs must run inside a worker thread");
}

const MAX_SQL_ROWS = 500;
let cachedWasmPath = null;
let sqlJsPromise = null;

async function getSqlJs(wasmPath) {
  if (!sqlJsPromise || cachedWasmPath !== wasmPath) {
    cachedWasmPath = wasmPath;
    sqlJsPromise = initSqlJs({
      locateFile: () => wasmPath,
    }).catch((err) => {
      sqlJsPromise = null;
      throw err;
    });
  }
  return sqlJsPromise;
}

function normalizeSqlCell(value) {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === "number") {
    return Object.is(value, -0) ? 0 : value;
  }
  if (value instanceof Uint8Array) {
    return Buffer.from(value).toString("hex");
  }
  return String(value);
}

function executeSelectOnFreshDb(SQL, datasetSql, querySql) {
  const db = new SQL.Database();
  try {
    db.exec(datasetSql);
    const stmt = db.prepare(querySql);
    try {
      const columns = stmt.getColumnNames().map((col) => col.trim().toLowerCase());
      const rows = [];
      let truncated = false;

      while (stmt.step()) {
        if (rows.length >= MAX_SQL_ROWS) {
          truncated = true;
          break;
        }
        rows.push(stmt.get().map(normalizeSqlCell));
      }

      return { columns, rows, truncated };
    } finally {
      stmt.free();
    }
  } finally {
    db.close();
  }
}

function arraysEqual(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

parentPort.on("message", async (payload) => {
  const {
    jobId,
    wasmPath,
    datasetSql,
    referenceSql,
    candidateSql,
    expectedColumns,
    orderMatters,
    points,
  } = payload;

  try {
    const SQL = await getSqlJs(wasmPath);
    const referenceResult = executeSelectOnFreshDb(SQL, datasetSql, referenceSql);
    if (referenceResult.truncated) {
      parentPort.postMessage({
        jobId,
        result: {
          isCorrect: false,
          scoreAwarded: 0,
          error: "Reference SQL output exceeded maximum row limit",
        },
      });
      return;
    }

    let candidateResult;
    try {
      candidateResult = executeSelectOnFreshDb(SQL, datasetSql, candidateSql);
    } catch (err) {
      parentPort.postMessage({
        jobId,
        result: {
          isCorrect: false,
          scoreAwarded: 0,
          error: err instanceof Error ? err.message : "SQL execution failed",
        },
      });
      return;
    }

    if (candidateResult.truncated) {
      parentPort.postMessage({
        jobId,
        result: {
          isCorrect: false,
          scoreAwarded: 0,
          rowCount: MAX_SQL_ROWS,
          error: `Query output exceeded maximum limit of ${MAX_SQL_ROWS} rows`,
        },
      });
      return;
    }

    const expectedCols =
      Array.isArray(expectedColumns) && expectedColumns.length > 0
        ? expectedColumns.map((col) => col.trim().toLowerCase())
        : referenceResult.columns;

    if (
      !arraysEqual(candidateResult.columns, expectedCols) ||
      !arraysEqual(candidateResult.columns, referenceResult.columns)
    ) {
      parentPort.postMessage({
        jobId,
        result: {
          isCorrect: false,
          scoreAwarded: 0,
          rowCount: candidateResult.rows.length,
        },
      });
      return;
    }

    const refSerialized = referenceResult.rows.map((row) => JSON.stringify(row));
    const candSerialized = candidateResult.rows.map((row) => JSON.stringify(row));

    const isCorrect =
      !referenceResult.truncated &&
      (Boolean(orderMatters)
        ? arraysEqual(candSerialized, refSerialized)
        : arraysEqual([...candSerialized].sort(), [...refSerialized].sort()));

    parentPort.postMessage({
      jobId,
      result: {
        isCorrect,
        scoreAwarded: isCorrect ? points : 0,
        rowCount: candidateResult.rows.length,
      },
    });
  } catch (err) {
    parentPort.postMessage({
      jobId,
      result: {
        isCorrect: false,
        scoreAwarded: 0,
        error: err instanceof Error ? err.message : "SQL grading worker error",
      },
    });
  }
});
