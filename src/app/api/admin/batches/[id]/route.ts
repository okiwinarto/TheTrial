import { and, eq, isNotNull, sql } from "drizzle-orm";
import { getDb } from "@/db/index";
import { ensureDatabaseReady } from "@/db/migrate";
import { batches, participants } from "@/db/schema";
import { invalidateBatchStatusCache } from "@/lib/cache/batch-status";
import {
  jsonNoStore,
  parseJsonBody,
  parsePositiveIntId,
  requireAdminOrUnauthorized,
  safeServerError,
} from "@/lib/api/http";
import {
  batchActionSchema,
  resolveBatchTransition,
} from "@/lib/validation/admin-schemas";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * Fetches metadata and lifecycle timestamps for a single examination batch.
 */
export async function GET(_request: Request, context: RouteContext) {
  const authError = await requireAdminOrUnauthorized();
  if (authError) return authError;

  const { id } = await context.params;
  const batchId = parsePositiveIntId(id);
  if (!batchId) {
    return jsonNoStore({ error: "Invalid batch ID" }, { status: 400 });
  }

  try {
    await ensureDatabaseReady();
    const db = getDb();
    const [batch] = await db
      .select()
      .from(batches)
      .where(eq(batches.id, batchId))
      .limit(1);

    if (!batch) {
      return jsonNoStore({ error: "Batch not found" }, { status: 404 });
    }

    return jsonNoStore({ batch });
  } catch {
    return safeServerError("Failed to fetch batch");
  }
}

/**
 * Transitions batch lifecycle (`draft -> lobby -> running -> ended`), extends active timer,
 * or updates batch metadata, immediately invalidating the 2-second status cache.
 */
export async function PATCH(request: Request, context: RouteContext) {
  const authError = await requireAdminOrUnauthorized();
  if (authError) return authError;

  const { id } = await context.params;
  const batchId = parsePositiveIntId(id);
  if (!batchId) {
    return jsonNoStore({ error: "Invalid batch ID" }, { status: 400 });
  }

  const parsed = await parseJsonBody(request, batchActionSchema);
  if (!parsed.ok) return parsed.response;

  try {
    await ensureDatabaseReady();
    const db = getDb();

    const [batch] = await db
      .select()
      .from(batches)
      .where(eq(batches.id, batchId))
      .limit(1);

    if (!batch) {
      return jsonNoStore({ error: "Batch not found" }, { status: 404 });
    }

    const transition = resolveBatchTransition(batch, parsed.data, new Date());
    if (!transition.ok) {
      return jsonNoStore({ error: transition.error }, { status: 409 });
    }

    if (Object.keys(transition.patch).length > 0) {
      await db
        .update(batches)
        .set(transition.patch)
        .where(eq(batches.id, batchId));
    }

    if (parsed.data.action === "extend") {
      const addMs = parsed.data.minutes * 60_000;
      await db
        .update(participants)
        .set({
          techEndsAt: sql`DATE_ADD(${participants.techEndsAt}, INTERVAL ${Math.round(addMs / 1000)} SECOND)`,
        })
        .where(
          and(
            eq(participants.batchId, batchId),
            isNotNull(participants.techEndsAt),
            eq(participants.status, "in_progress")
          )
        );
    }

    invalidateBatchStatusCache(batchId);

    const [updated] = await db
      .select()
      .from(batches)
      .where(eq(batches.id, batchId))
      .limit(1);

    return jsonNoStore({ batch: updated });
  } catch {
    return safeServerError("Failed to update batch");
  }
}
