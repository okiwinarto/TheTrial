import crypto from "node:crypto";
import { and, asc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db/index";
import { ensureDatabaseReady } from "@/db/migrate";
import { batches, participants } from "@/db/schema";
import { generateTrialToken, hashToken } from "@/lib/auth/tokens";
import { parseParticipantCsv, serializeSafeCsv } from "@/lib/csv";
import {
  jsonNoStore,
  parseJsonBody,
  parsePositiveIntId,
  requireAdminOrUnauthorized,
  safeServerError,
  textNoStore,
} from "@/lib/api/http";
import { bulkParticipantsSchema } from "@/lib/validation/admin-schemas";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * Lists batch participants with issued tokens (or exports formula-safe CSV when `?format=csv`).
 */
export async function GET(request: Request, context: RouteContext) {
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
      .select({
        id: batches.id,
        title: batches.title,
        subtitle: batches.subtitle,
        status: batches.status,
        knowledgeDurationSeconds: batches.knowledgeDurationSeconds,
      })
      .from(batches)
      .where(eq(batches.id, batchId))
      .limit(1);

    if (!batch) {
      return jsonNoStore({ error: "Batch not found" }, { status: 404 });
    }

    const rows = await db
      .select({
        id: participants.id,
        name: participants.name,
        email: participants.email,
        affiliation: participants.affiliation,
        tokenCode: participants.tokenCode,
        status: participants.status,
        currentStage: participants.currentStage,
        technicalScore: participants.technicalScore,
        knowledgeScore: participants.knowledgeScore,
        trustScore: participants.trustScore,
        disqualifiedReason: participants.disqualifiedReason,
        startedAt: participants.startedAt,
        submittedAt: participants.submittedAt,
        lastSeenAt: participants.lastSeenAt,
        activeSessionHash: participants.activeSessionHash,
      })
      .from(participants)
      .where(eq(participants.batchId, batchId))
      .orderBy(asc(participants.id));

    const format = new URL(request.url).searchParams.get("format");
    if (format === "csv") {
      const hasKnowledge = (batch.knowledgeDurationSeconds ?? 0) > 0;
      const csv = serializeSafeCsv(
        hasKnowledge
          ? [
              "Name",
              "Email",
              "Affiliation",
              "Token",
              "Status",
              "TrustScore",
              "KnowledgeScore",
              "TechnicalScore",
            ]
          : ["Name", "Email", "Affiliation", "Token", "Status", "TrustScore", "TechnicalScore"],
        rows.map((p) =>
          hasKnowledge
            ? [
                p.name,
                p.email,
                p.affiliation,
                p.tokenCode,
                p.status,
                p.trustScore,
                p.knowledgeScore,
                p.technicalScore,
              ]
            : [
                p.name,
                p.email,
                p.affiliation,
                p.tokenCode,
                p.status,
                p.trustScore,
                p.technicalScore,
              ]
        )
      );
      return textNoStore(csv, "text/csv; charset=utf-8", {
        "Content-Disposition": `attachment; filename="batch-${batchId}-participants.csv"`,
      });
    }

    const sanitized = rows.map(({ activeSessionHash, ...rest }) => ({
      ...rest,
      hasActiveSession: Boolean(activeSessionHash),
    }));

    return jsonNoStore({ batch, participants: sanitized });
  } catch {
    return safeServerError("Failed to load participants");
  }
}

/**
 * Bulk-imports participants from CSV text or structured JSON rows, generating unique TRIAL-XXXX-XXXX tokens.
 */
export async function POST(request: Request, context: RouteContext) {
  const authError = await requireAdminOrUnauthorized();
  if (authError) return authError;

  const { id } = await context.params;
  const batchId = parsePositiveIntId(id);
  if (!batchId) {
    return jsonNoStore({ error: "Invalid batch ID" }, { status: 400 });
  }

  const parsed = await parseJsonBody(request, bulkParticipantsSchema);
  if (!parsed.ok) return parsed.response;

  try {
    await ensureDatabaseReady();
    const db = getDb();

    const [batch] = await db
      .select({
        id: batches.id,
        knowledgeDurationSeconds: batches.knowledgeDurationSeconds,
      })
      .from(batches)
      .where(eq(batches.id, batchId))
      .limit(1);

    if (!batch) {
      return jsonNoStore({ error: "Batch not found" }, { status: 404 });
    }

    const initialStage = (batch.knowledgeDurationSeconds ?? 0) > 0 ? 0 : 1;

    const skipped: Array<{ line: number; reason: string }> = [];
    const candidateMap = new Map<string, { name: string; email: string; affiliation: string; line: number }>();

    if (parsed.data.csvText?.trim()) {
      const csvResult = parseParticipantCsv(parsed.data.csvText);
      skipped.push(...csvResult.skipped);
      csvResult.valid.forEach((row, idx) => {
        candidateMap.set(row.email, { ...row, line: idx + 1 });
      });
    }

    if (parsed.data.participants) {
      parsed.data.participants.forEach((row, idx) => {
        const email = row.email.trim().toLowerCase();
        if (candidateMap.has(email)) {
          skipped.push({ line: idx + 1, reason: `Duplicate email address (${email})` });
          return;
        }
        candidateMap.set(email, {
          name: row.name.trim(),
          email,
          affiliation: (row.affiliation ?? "").trim(),
          line: idx + 1,
        });
      });
    }

    const existingRows = await db
      .select({ email: participants.email })
      .from(participants)
      .where(eq(participants.batchId, batchId));

    const existingEmails = new Set(existingRows.map((r) => r.email.toLowerCase()));
    const toInsert: Array<{ name: string; email: string; affiliation: string }> = [];

    for (const candidate of candidateMap.values()) {
      if (existingEmails.has(candidate.email)) {
        skipped.push({
          line: candidate.line,
          reason: `Email already exists in batch (${candidate.email})`,
        });
        continue;
      }
      toInsert.push({
        name: candidate.name,
        email: candidate.email,
        affiliation: candidate.affiliation,
      });
    }

    if (toInsert.length === 0) {
      return jsonNoStore({
        createdCount: 0,
        skippedCount: skipped.length,
        created: [],
        skipped,
      });
    }

    const issuedTokens = new Set<string>();
    const pendingRows = toInsert.map((row) => {
      let tokenCode = generateTrialToken();
      let tokenHash = hashToken(tokenCode);
      while (issuedTokens.has(tokenHash)) {
        tokenCode = generateTrialToken();
        tokenHash = hashToken(tokenCode);
      }
      issuedTokens.add(tokenHash);
      return {
        batchId,
        name: row.name,
        email: row.email,
        affiliation: row.affiliation,
        tokenCode,
        tokenHash,
        currentStage: initialStage,
        variantSeed: crypto.randomInt(1, 2_147_483_647),
      };
    });

    // Guard against ultra-rare tokenHash collision with existing DB rows
    const candidateHashes = pendingRows.map((r) => r.tokenHash);
    const colliding = await db
      .select({ tokenHash: participants.tokenHash })
      .from(participants)
      .where(inArray(participants.tokenHash, candidateHashes));
    const dbHashes = new Set(colliding.map((c) => c.tokenHash));

    for (const row of pendingRows) {
      while (dbHashes.has(row.tokenHash)) {
        const nextCode = generateTrialToken();
        const nextHash = hashToken(nextCode);
        if (!dbHashes.has(nextHash) && !issuedTokens.has(nextHash)) {
          row.tokenCode = nextCode;
          row.tokenHash = nextHash;
          issuedTokens.add(nextHash);
          break;
        }
      }
    }

    await db.transaction(async (tx) => {
      const chunkSize = 100;
      for (let i = 0; i < pendingRows.length; i += chunkSize) {
        await tx.insert(participants).values(pendingRows.slice(i, i + chunkSize));
      }
    });

    const insertedEmails = pendingRows.map((r) => r.email);
    const created = await db
      .select({
        id: participants.id,
        name: participants.name,
        email: participants.email,
        affiliation: participants.affiliation,
        tokenCode: participants.tokenCode,
        status: participants.status,
      })
      .from(participants)
      .where(and(eq(participants.batchId, batchId), inArray(participants.email, insertedEmails)))
      .orderBy(asc(participants.id));

    return jsonNoStore(
      {
        createdCount: created.length,
        skippedCount: skipped.length,
        created,
        skipped,
      },
      { status: 201 }
    );
  } catch {
    return safeServerError("Failed to import participants");
  }
}
