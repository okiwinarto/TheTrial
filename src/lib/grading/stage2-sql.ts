import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import initSqlJs, { type SqlJsStatic, type SqlValue } from "sql.js";
import type { ServerQuestionSpec } from "@/lib/trial/variants";

const MAX_SQL_ROWS = 500;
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

type NormalizedCell = string | number | null;

let sqlJsPromise: Promise<SqlJsStatic> | null = null;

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

async function getSqlJs(): Promise<SqlJsStatic> {
  if (!sqlJsPromise) {
    const wasmPath = resolveSqlWasmPath();
    sqlJsPromise = initSqlJs({
      locateFile: () => wasmPath,
    }).catch((err) => {
      sqlJsPromise = null;
      throw err;
    });
  }
  return sqlJsPromise;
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

function normalizeSqlCell(value: SqlValue): NormalizedCell {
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

function executeSelectOnFreshDb(
  SQL: SqlJsStatic,
  datasetSql: string,
  querySql: string
): { columns: string[]; rows: NormalizedCell[][]; truncated: boolean } {
  const db = new SQL.Database();
  try {
    db.exec(datasetSql);
    const stmt = db.prepare(querySql);
    try {
      const columns = stmt.getColumnNames().map((col) => col.trim().toLowerCase());
      const rows: NormalizedCell[][] = [];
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

function arraysEqual(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

/**
 * Grades a Stage 2 candidate SQL query against the server reference SQL on
 * fresh ephemeral in-memory sql.js databases seeded with spec.datasetSql.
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

  const SQL = await getSqlJs();
  const referenceResult = executeSelectOnFreshDb(
    SQL,
    spec.datasetSql,
    refValidation.cleanSql
  );

  let candidateResult: {
    columns: string[];
    rows: NormalizedCell[][];
    truncated: boolean;
  };
  try {
    candidateResult = executeSelectOnFreshDb(
      SQL,
      spec.datasetSql,
      validation.cleanSql
    );
  } catch (err) {
    return {
      isCorrect: false,
      scoreAwarded: 0,
      error: err instanceof Error ? err.message : "SQL execution failed",
    };
  }

  if (candidateResult.truncated) {
    return {
      isCorrect: false,
      scoreAwarded: 0,
      rowCount: MAX_SQL_ROWS,
      error: `Query output exceeded maximum limit of ${MAX_SQL_ROWS} rows`,
    };
  }

  const expectedCols =
    spec.expectedColumns && spec.expectedColumns.length > 0
      ? spec.expectedColumns.map((col) => col.trim().toLowerCase())
      : referenceResult.columns;

  if (
    !arraysEqual(candidateResult.columns, expectedCols) ||
    !arraysEqual(candidateResult.columns, referenceResult.columns)
  ) {
    return {
      isCorrect: false,
      scoreAwarded: 0,
      rowCount: candidateResult.rows.length,
    };
  }

  const refSerialized = referenceResult.rows.map((row) => JSON.stringify(row));
  const candSerialized = candidateResult.rows.map((row) => JSON.stringify(row));

  const isCorrect = Boolean(spec.orderMatters)
    ? arraysEqual(candSerialized, refSerialized)
    : arraysEqual([...candSerialized].sort(), [...refSerialized].sort());

  return {
    isCorrect,
    scoreAwarded: isCorrect ? spec.points : 0,
    rowCount: candidateResult.rows.length,
  };
}
