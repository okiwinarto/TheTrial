import { getPool } from "@/db/index";
import { jsonNoStore } from "@/lib/api/http";

export const dynamic = "force-dynamic";

/**
 * Health check endpoint verifying MySQL pool reachability without exposing credentials or stack traces.
 */
export async function GET() {
  try {
    const pool = getPool();
    await pool.query("SELECT 1");
    return jsonNoStore({
      ok: true,
      status: "healthy",
      db: "connected",
      timestamp: new Date().toISOString(),
    });
  } catch {
    return jsonNoStore(
      {
        ok: false,
        status: "unhealthy",
        db: "disconnected",
      },
      { status: 503 }
    );
  }
}
