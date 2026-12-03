import mysql, { type Pool, type PoolOptions } from "mysql2/promise";
import { drizzle, type MySql2Database } from "drizzle-orm/mysql2";
import { schema } from "./schema";

export const POOL_CONFIG = {
  connectionLimit: 5,
  waitForConnections: true,
  queueLimit: 100,
} as const;

type GlobalDbCache = {
  __theTrialMysqlPool?: Pool;
  __theTrialMysqlUri?: string;
  __theTrialDrizzleDb?: MySql2Database<typeof schema>;
};

const globalCache = globalThis as unknown as GlobalDbCache;

export function parseMysqlPoolOptions(databaseUrl: string): PoolOptions {
  let parsed: URL;
  try {
    parsed = new URL(databaseUrl);
  } catch {
    throw new Error(
      "Invalid DATABASE_URL format. Expected mysql://user:pass@127.0.0.1:3306/dbname"
    );
  }

  if (parsed.protocol !== "mysql:" && parsed.protocol !== "mysql2:") {
    throw new Error(
      `Unsupported DATABASE_URL protocol "${parsed.protocol}". Expected mysql://`
    );
  }

  const database = parsed.pathname.replace(/^\/+/, "");
  if (!database) {
    throw new Error(
      "DATABASE_URL must specify a database name (e.g. mysql://user:pass@127.0.0.1:3306/the_trial)."
    );
  }

  const rawHost = parsed.hostname || "127.0.0.1";
  const host = rawHost.toLowerCase() === "localhost" ? "127.0.0.1" : rawHost;

  return {
    host,
    port: parsed.port ? Number(parsed.port) : 3306,
    user: decodeURIComponent(parsed.username),
    password: decodeURIComponent(parsed.password),
    database,
    connectionLimit: POOL_CONFIG.connectionLimit,
    waitForConnections: POOL_CONFIG.waitForConnections,
    queueLimit: POOL_CONFIG.queueLimit,
    enableKeepAlive: true,
    timezone: "Z",
  };
}

/**
 * Lazily creates or returns the Hostinger-safe mysql2 connection pool.
 * Never reads DATABASE_URL at module import time so Next.js builds and unit tests stay isolated.
 */
export function getPool(): Pool {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    throw new Error(
      "DATABASE_URL is not configured. Set DATABASE_URL pointing to 127.0.0.1:3306 before querying MySQL."
    );
  }

  if (
    globalCache.__theTrialMysqlPool &&
    globalCache.__theTrialMysqlUri === databaseUrl
  ) {
    return globalCache.__theTrialMysqlPool;
  }

  const pool = mysql.createPool(parseMysqlPoolOptions(databaseUrl));
  globalCache.__theTrialMysqlPool = pool;
  globalCache.__theTrialMysqlUri = databaseUrl;
  globalCache.__theTrialDrizzleDb = drizzle(pool, {
    schema,
    mode: "default",
  });
  return pool;
}

/**
 * Lazily returns the Drizzle MySQL database instance backed by getPool().
 */
export function getDb(): MySql2Database<typeof schema> {
  const pool = getPool();
  if (!globalCache.__theTrialDrizzleDb) {
    globalCache.__theTrialDrizzleDb = drizzle(pool, {
      schema,
      mode: "default",
    });
  }
  return globalCache.__theTrialDrizzleDb;
}

export { schema };
