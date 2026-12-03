"use client";

import type { SqlJsStatic, SqlValue } from "sql.js";

const MAX_BROWSER_SQL_ROWS = 500;
const FORBIDDEN_SQL_KEYWORD_RE =
  /\b(PRAGMA|ATTACH|DETACH|DROP|DELETE|INSERT|UPDATE|ALTER|CREATE|REPLACE|VACUUM)\b/i;

export type BrowserSqlCell = string | number | null;

export interface BrowserSqlResult {
  ok: boolean;
  columns: string[];
  rows: BrowserSqlCell[][];
  rowCount: number;
  truncated: boolean;
  elapsedMs: number;
  error?: string;
}

let sqlJsPromise: Promise<SqlJsStatic> | null = null;

async function getBrowserSqlJs(): Promise<SqlJsStatic> {
  if (typeof window === "undefined") {
    throw new Error("sql.js browser runner can only execute in the browser");
  }
  if (!sqlJsPromise) {
    sqlJsPromise = (async () => {
      const mod = await import("sql.js");
      const initSqlJs = mod.default;
      return initSqlJs({
        locateFile: () => "/wasm/sql-wasm.wasm",
      });
    })().catch((err) => {
      sqlJsPromise = null;
      throw err;
    });
  }
  return sqlJsPromise;
}

/**
 * Silently warms the browser cache for `/wasm/sql-wasm.wasm` and initializes
 * the SQLite WASM runtime during Lobby readiness checks.
 */
export async function preloadSqlWasm(): Promise<{ ok: boolean; error?: string }> {
  if (typeof window === "undefined") {
    return { ok: false, error: "Not in browser environment" };
  }
  try {
    await fetch("/wasm/sql-wasm.wasm", { cache: "force-cache" }).catch(() => undefined);
    await getBrowserSqlJs();
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to load SQLite WASM",
    };
  }
}

function stripCommentsAndMaskStrings(sql: string):
  | { ok: true; cleanSql: string; syntaxOnlySql: string }
  | { ok: false; reason: string } {
  const cleanChars: string[] = [];
  const syntaxChars: string[] = [];

  let i = 0;
  while (i < sql.length) {
    const ch = sql[i]!;
    const next = sql[i + 1];

    if (ch === "-" && next === "-") {
      i += 2;
      while (i < sql.length && sql[i] !== "\n") {
        i++;
      }
      cleanChars.push(" ");
      syntaxChars.push(" ");
      continue;
    }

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

function validateClientReadOnlySql(
  sql: string
): { ok: true; cleanSql: string } | { ok: false; reason: string } {
  const stripped = stripCommentsAndMaskStrings(sql);
  if (!stripped.ok) return stripped;

  let { cleanSql, syntaxOnlySql } = stripped;
  if (cleanSql.endsWith(";")) {
    cleanSql = cleanSql.slice(0, -1).trim();
    syntaxOnlySql = syntaxOnlySql.slice(0, -1).trim();
  }

  if (cleanSql.length === 0) {
    return { ok: false, reason: "Enter a SELECT or WITH SQL query to run." };
  }

  if (syntaxOnlySql.includes(";")) {
    return {
      ok: false,
      reason: "Multiple or stacked SQL statements are not allowed.",
    };
  }

  if (!/^(SELECT|WITH)\b/i.test(cleanSql)) {
    return {
      ok: false,
      reason: "Only a single read-only SELECT or WITH query is permitted.",
    };
  }

  if (FORBIDDEN_SQL_KEYWORD_RE.test(syntaxOnlySql)) {
    return {
      ok: false,
      reason: "Forbidden SQL keyword detected in read-only query.",
    };
  }

  return { ok: true, cleanSql };
}

function normalizeSqlCell(value: SqlValue): BrowserSqlCell {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") return Object.is(value, -0) ? 0 : value;
  if (value instanceof Uint8Array) {
    return Array.from(value, (b) => b.toString(16).padStart(2, "0")).join("");
  }
  return String(value);
}

/**
 * Executes a candidate's read-only SELECT/WITH SQL query against a fresh ephemeral
 * in-memory SQLite WASM database seeded with `datasetSchemaSql`.
 */
export async function runBrowserSqlQuery(
  datasetSchemaSql: string,
  querySql: string
): Promise<BrowserSqlResult> {
  const startedAt = performance.now();
  const validation = validateClientReadOnlySql(querySql);
  if (!validation.ok) {
    return {
      ok: false,
      columns: [],
      rows: [],
      rowCount: 0,
      truncated: false,
      elapsedMs: Math.round(performance.now() - startedAt),
      error: validation.reason,
    };
  }

  try {
    const SQL = await getBrowserSqlJs();
    const db = new SQL.Database();
    try {
      db.exec(datasetSchemaSql);
      const stmt = db.prepare(validation.cleanSql);
      try {
        const columns = stmt.getColumnNames();
        const rows: BrowserSqlCell[][] = [];
        let truncated = false;
        while (stmt.step()) {
          if (rows.length >= MAX_BROWSER_SQL_ROWS) {
            truncated = true;
            break;
          }
          rows.push(stmt.get().map(normalizeSqlCell));
        }
        return {
          ok: true,
          columns,
          rows,
          rowCount: rows.length,
          truncated,
          elapsedMs: Math.round(performance.now() - startedAt),
        };
      } finally {
        stmt.free();
      }
    } finally {
      db.close();
    }
  } catch (err) {
    return {
      ok: false,
      columns: [],
      rows: [],
      rowCount: 0,
      truncated: false,
      elapsedMs: Math.round(performance.now() - startedAt),
      error: err instanceof Error ? err.message : "SQLite query execution failed",
    };
  }
}
