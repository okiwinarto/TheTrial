import { eq } from "drizzle-orm";
import { getDb } from "@/db/index";
import { ensureDatabaseReady } from "@/db/migrate";
import { participants } from "@/db/schema";
import {
  jsonNoStore,
  parseJsonBody,
  parsePositiveIntId,
  requireAdminOrUnauthorized,
  safeServerError,
} from "@/lib/api/http";
import { participantActionSchema } from "@/lib/validation/admin-schemas";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * Executes a Proctor intervention on a participant:
 * `reset_device_lock`, `freeze` (disqualify), or `unfreeze`.
 */
export async function POST(request: Request, context: RouteContext) {
  const authError = await requireAdminOrUnauthorized();
  if (authError) return authError;

  const { id } = await context.params;
  const participantId = parsePositiveIntId(id);
  if (!participantId) {
    return jsonNoStore({ error: "Invalid participant ID" }, { status: 400 });
  }

  const parsed = await parseJsonBody(request, participantActionSchema);
  if (!parsed.ok) return parsed.response;

  try {
    await ensureDatabaseReady();
    const db = getDb();

    const [participant] = await db
      .select()
      .from(participants)
      .where(eq(participants.id, participantId))
      .limit(1);

    if (!participant) {
      return jsonNoStore({ error: "Participant not found" }, { status: 404 });
    }

    let updateValues: Partial<typeof participants.$inferInsert> = {};

    switch (parsed.data.action) {
      case "reset_device_lock": {
        updateValues = { activeSessionHash: null };
        break;
      }
      case "freeze": {
        updateValues = {
          status: "frozen",
          disqualifiedReason:
            parsed.data.reason?.trim() || "Disqualified / frozen by Proctor",
        };
        break;
      }
      case "unfreeze": {
        const restoredStatus = participant.submittedAt
          ? "submitted"
          : participant.startedAt
            ? "in_progress"
            : participant.activeSessionHash
              ? "lobby"
              : "not_joined";
        updateValues = {
          status: restoredStatus,
          disqualifiedReason: null,
        };
        break;
      }
    }

    await db
      .update(participants)
      .set(updateValues)
      .where(eq(participants.id, participantId));

    const [updated] = await db
      .select({
        id: participants.id,
        batchId: participants.batchId,
        name: participants.name,
        email: participants.email,
        affiliation: participants.affiliation,
        status: participants.status,
        currentStage: participants.currentStage,
        trustScore: participants.trustScore,
        technicalScore: participants.technicalScore,
        disqualifiedReason: participants.disqualifiedReason,
        activeSessionHash: participants.activeSessionHash,
      })
      .from(participants)
      .where(eq(participants.id, participantId))
      .limit(1);

    const { activeSessionHash, ...safeParticipant } = updated;
    return jsonNoStore({
      participant: {
        ...safeParticipant,
        hasActiveSession: Boolean(activeSessionHash),
      },
    });
  } catch {
    return safeServerError("Failed to execute participant action");
  }
}
