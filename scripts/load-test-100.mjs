import { performance } from "node:perf_hooks";

const BASE_URL = (process.env.LOAD_BASE_URL || "http://127.0.0.1:3099").replace(
  /\/+$/,
  ""
);
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
const CONCURRENT_USERS = 100;

const STAGE2_SQL_1 =
  "SELECT d.department, COUNT(*) AS total_visits, SUM(v.fee_idr) AS total_revenue FROM visits v JOIN doctors d ON d.id = v.doctor_id WHERE v.status = 'completed' GROUP BY d.department ORDER BY total_revenue DESC, d.department ASC";

const STAGE2_SQL_2 =
  "SELECT p.full_name AS patient_name, d.full_name AS doctor_name, dg.icd_code, v.fee_idr FROM visits v JOIN patients p ON p.id = v.patient_id JOIN doctors d ON d.id = v.doctor_id JOIN diagnoses dg ON dg.visit_id = v.id WHERE v.status = 'completed' AND dg.is_primary = 1 ORDER BY v.fee_idr DESC, v.id ASC";

const STAGE3_CODE_1 = `function paginateVisits(visits, options = {}) {
  const department = typeof options.department === 'string' ? options.department.trim() : '';
  const minFee = typeof options.minFee === 'number' ? options.minFee : 0;
  const rawPage = typeof options.page === 'number' ? options.page : 1;
  const rawPageSize = typeof options.pageSize === 'number' ? options.pageSize : 10;
  const page = rawPage < 1 ? 1 : Math.floor(rawPage);
  const pageSize = rawPageSize < 1 ? 10 : Math.floor(rawPageSize);
  const filtered = visits.filter((v) => {
    if (v.status !== 'completed') return false;
    if (department && v.department !== department) return false;
    return v.feeIdr >= minFee;
  });
  const sorted = [...filtered].sort((a, b) => (b.feeIdr - a.feeIdr) || (a.id - b.id));
  const offset = (page - 1) * pageSize;
  return {
    items: sorted.slice(offset, offset + pageSize),
    total: filtered.length,
    page,
    totalPages: Math.ceil(filtered.length / pageSize),
  };
}`;

const STAGE3_CODE_2 = `function normalizeTriageQueue(entries) {
  const byPatient = new Map();
  for (const item of entries) {
    if (!item || typeof item.patientId !== 'string' || !item.patientId) continue;
    if (typeof item.severityScore !== 'number' || Number.isNaN(item.severityScore) || item.severityScore < 0) continue;
    const arrivalMinute = typeof item.arrivalMinute === 'number' ? item.arrivalMinute : 0;
    const prev = byPatient.get(item.patientId);
    if (!prev || item.severityScore > prev.severityScore || (item.severityScore === prev.severityScore && arrivalMinute < prev.arrivalMinute)) {
      byPatient.set(item.patientId, { patientId: item.patientId, severityScore: item.severityScore, arrivalMinute });
    }
  }
  const list = Array.from(byPatient.values());
  list.sort((a, b) => (b.severityScore - a.severityScore) || (a.arrivalMinute - b.arrivalMinute) || a.patientId.localeCompare(b.patientId));
  return list.map((item, idx) => ({ ...item, priorityRank: idx + 1 }));
}`;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function jitter(maxMs) {
  return sleep(Math.floor(Math.random() * maxMs));
}

function percentile(sortedValues, p) {
  if (sortedValues.length === 0) return 0;
  const idx = Math.min(
    sortedValues.length - 1,
    Math.max(0, Math.ceil((p / 100) * sortedValues.length) - 1)
  );
  return Math.round(sortedValues[idx] * 100) / 100;
}

class CookieClient {
  constructor(metrics, clientIp) {
    this.metrics = metrics;
    this.clientIp = clientIp;
    this.cookies = new Map();
  }

  storeCookies(headers) {
    const rawCookies =
      typeof headers.getSetCookie === "function"
        ? headers.getSetCookie()
        : headers.get("set-cookie")
          ? [headers.get("set-cookie")]
          : [];

    for (const line of rawCookies) {
      const firstPart = line.split(";")[0]?.trim();
      if (!firstPart) continue;
      const eqIdx = firstPart.indexOf("=");
      if (eqIdx <= 0) continue;
      const name = firstPart.slice(0, eqIdx).trim();
      const val = firstPart.slice(eqIdx + 1).trim();
      if (name) {
        this.cookies.set(name, val);
      }
    }
  }

  cookieHeader() {
    if (this.cookies.size === 0) return undefined;
    return Array.from(this.cookies.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join("; ");
  }

  async request(path, options = {}) {
    const headers = new Headers(options.headers || {});
    headers.set("X-Real-IP", this.clientIp);
    headers.set("X-Forwarded-For", this.clientIp);
    const cookie = this.cookieHeader();
    if (cookie) {
      headers.set("Cookie", cookie);
    }
    if (options.body !== undefined && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }

    const started = performance.now();
    let res;
    try {
      res = await fetch(`${BASE_URL}${path}`, {
        method: options.method || "GET",
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      });
    } catch (err) {
      const elapsed = performance.now() - started;
      this.metrics.totalRequests += 1;
      this.metrics.latenciesMs.push(elapsed);
      this.metrics.statusCounts.NETWORK_ERROR =
        (this.metrics.statusCounts.NETWORK_ERROR || 0) + 1;
      this.metrics.networkErrors.push({
        path,
        message: err instanceof Error ? err.message : String(err),
      });
      throw err;
    }

    const elapsed = performance.now() - started;
    this.metrics.totalRequests += 1;
    this.metrics.latenciesMs.push(elapsed);
    const codeKey = String(res.status);
    this.metrics.statusCounts[codeKey] = (this.metrics.statusCounts[codeKey] || 0) + 1;

    if (res.status >= 500) {
      this.metrics.fiveXxErrors.push({ path, status: res.status });
    }

    this.storeCookies(res.headers);

    const text = await res.text();
    let json = null;
    if (text) {
      try {
        json = JSON.parse(text);
      } catch {
        json = null;
      }
    }

    return { status: res.status, ok: res.ok, json, text };
  }
}

async function runParticipantPhase1Join(participant, index, metrics) {
  await jitter(250);
  const ipOctet3 = Math.floor(index / 250);
  const ipOctet4 = (index % 250) + 1;
  const client = new CookieClient(metrics, `10.77.${ipOctet3}.${ipOctet4}`);

  const joinRes = await client.request("/api/join", {
    method: "POST",
    body: { token: participant.tokenCode },
  });
  if (joinRes.status !== 200) {
    throw new Error(
      `Participant #${participant.id} /api/join failed with ${joinRes.status}: ${joinRes.text}`
    );
  }

  const statusRes = await client.request("/api/arena/status");
  if (statusRes.status !== 200) {
    throw new Error(
      `Participant #${participant.id} lobby /api/arena/status failed with ${statusRes.status}`
    );
  }

  return client;
}

async function runParticipantPhase2Arena(participant, client) {
  await jitter(350);

  // Stage 1: status -> load stage -> sync draft -> submit stage 1
  const s1Status = await client.request("/api/arena/status");
  if (s1Status.status !== 200) {
    throw new Error(`Stage 1 status failed (${s1Status.status})`);
  }

  const s1Stage = await client.request("/api/arena/stage");
  if (s1Stage.status !== 200 || !Array.isArray(s1Stage.json?.questions)) {
    throw new Error(`Stage 1 fetch failed (${s1Stage.status})`);
  }

  const s1Answers = s1Stage.json.questions.map((q) => ({
    questionId: q.id,
    answerPayload: { selectedOption: "B" },
  }));

  await jitter(150);
  const s1Sync = await client.request("/api/arena/sync", {
    method: "POST",
    body: { drafts: s1Answers, replayChunks: [], integrityEvents: [] },
  });
  if (s1Sync.status !== 200) {
    throw new Error(`Stage 1 sync failed (${s1Sync.status})`);
  }

  const s1Submit = await client.request("/api/arena/submit-stage", {
    method: "POST",
    body: { stage: 1, answers: s1Answers },
  });
  if (s1Submit.status !== 200) {
    throw new Error(`Stage 1 submit failed (${s1Submit.status})`);
  }

  // Stage 2: load stage -> jittered status -> sync SQL + replay -> submit stage 2
  const s2Stage = await client.request("/api/arena/stage");
  if (s2Stage.status !== 200 || !Array.isArray(s2Stage.json?.questions)) {
    throw new Error(`Stage 2 fetch failed (${s2Stage.status})`);
  }

  await jitter(200);
  const s2Status = await client.request("/api/arena/status");
  if (s2Status.status !== 200) {
    throw new Error(`Stage 2 status failed (${s2Status.status})`);
  }

  const s2Answers = s2Stage.json.questions.map((q, idx) => ({
    questionId: q.id,
    answerPayload: { sql: idx === 0 ? STAGE2_SQL_1 : STAGE2_SQL_2 },
  }));

  const s2ReplayChunks = s2Stage.json.questions.slice(0, 1).map((q) => ({
    questionId: q.id,
    seqIndex: 0,
    events: [{ t: 120, pos: 0, del: 0, ins: "-- load-test sql\n" }],
  }));

  const s2Sync = await client.request("/api/arena/sync", {
    method: "POST",
    body: {
      drafts: s2Answers,
      replayChunks: s2ReplayChunks,
      integrityEvents: [],
    },
  });
  if (s2Sync.status !== 200) {
    throw new Error(`Stage 2 sync failed (${s2Sync.status})`);
  }

  const s2Submit = await client.request("/api/arena/submit-stage", {
    method: "POST",
    body: { stage: 2, answers: s2Answers },
  });
  if (s2Submit.status !== 200) {
    throw new Error(`Stage 2 submit failed (${s2Submit.status})`);
  }

  // Stage 3: load stage -> sync JS code + replay + integrity -> final submit
  const s3Stage = await client.request("/api/arena/stage");
  if (s3Stage.status !== 200 || !Array.isArray(s3Stage.json?.questions)) {
    throw new Error(`Stage 3 fetch failed (${s3Stage.status})`);
  }

  await jitter(200);
  const s3Answers = s3Stage.json.questions.map((q, idx) => ({
    questionId: q.id,
    answerPayload: {
      code: idx === 0 ? STAGE3_CODE_1 : STAGE3_CODE_2,
      codeLocked: true,
    },
    defenseAnswer: { selectedOption: "A" },
  }));

  const s3ReplayChunks = s3Stage.json.questions.slice(0, 1).map((q) => ({
    questionId: q.id,
    seqIndex: 0,
    events: [{ t: 150, pos: 0, del: 0, ins: "// load-test js\n" }],
  }));

  const s3Sync = await client.request("/api/arena/sync", {
    method: "POST",
    body: {
      drafts: s3Answers,
      replayChunks: s3ReplayChunks,
      integrityEvents: [
        {
          eventType: "window_blur",
          durationMs: 750,
          metadata: { source: "load_test_100" },
        },
      ],
    },
  });
  if (s3Sync.status !== 200) {
    throw new Error(`Stage 3 sync failed (${s3Sync.status})`);
  }

  const finalSubmit = await client.request("/api/arena/submit", {
    method: "POST",
    body: { answers: s3Answers },
  });
  if (finalSubmit.status !== 200 || !finalSubmit.json?.ok) {
    throw new Error(
      `Participant #${participant.id} final submit failed (${finalSubmit.status}): ${finalSubmit.text}`
    );
  }

  const finalStatus = await client.request("/api/arena/status");
  if (
    finalStatus.status !== 200 ||
    finalStatus.json?.participant?.status !== "submitted"
  ) {
    throw new Error(
      `Participant #${participant.id} status not submitted after final submit`
    );
  }
}

async function main() {
  if (!ADMIN_PASSWORD) {
    console.error(
      "ERROR: ADMIN_PASSWORD environment variable is required to run scripts/load-test-100.mjs."
    );
    process.exit(1);
  }

  const testStart = performance.now();
  const metrics = {
    totalRequests: 0,
    statusCounts: {},
    latenciesMs: [],
    fiveXxErrors: [],
    networkErrors: [],
  };

  const admin = new CookieClient(metrics, "10.77.250.1");

  // 1. Admin login
  const loginRes = await admin.request("/api/admin/login", {
    method: "POST",
    body: { password: ADMIN_PASSWORD },
  });
  if (loginRes.status !== 200) {
    throw new Error(`Admin login failed (${loginRes.status}): ${loginRes.text}`);
  }

  // 2. Create load-test batch
  const runId = Date.now();
  const createBatchRes = await admin.request("/api/admin/batches", {
    method: "POST",
    body: {
      title: `Load Test 100 Users (${runId})`,
      subtitle: "100-user concurrent API stress verification",
      slug: `load-test-100-${runId}`,
      durationSeconds: 900,
    },
  });
  if (createBatchRes.status !== 201 || !createBatchRes.json?.batch?.id) {
    throw new Error(
      `Batch creation failed (${createBatchRes.status}): ${createBatchRes.text}`
    );
  }
  const batchId = createBatchRes.json.batch.id;

  // 3. Bulk-import 100 participants
  const importPayload = Array.from({ length: CONCURRENT_USERS }, (_, idx) => {
    const num = String(idx + 1).padStart(3, "0");
    return {
      name: `Load Candidate ${num}`,
      email: `load.${runId}.${num}@example.com`,
      affiliation: `Track-${(idx % 4) + 1}`,
    };
  });

  const importRes = await admin.request(
    `/api/admin/batches/${batchId}/participants`,
    {
      method: "POST",
      body: { participants: importPayload },
    }
  );
  if (
    importRes.status !== 201 ||
    importRes.json?.createdCount !== CONCURRENT_USERS
  ) {
    throw new Error(
      `Participant bulk import failed (${importRes.status}): ${importRes.text}`
    );
  }
  const createdParticipants = importRes.json.created;

  // 4. Open Lobby
  const lobbyRes = await admin.request(`/api/admin/batches/${batchId}`, {
    method: "PATCH",
    body: { action: "open_lobby" },
  });
  if (lobbyRes.status !== 200) {
    throw new Error(`Open lobby failed (${lobbyRes.status}): ${lobbyRes.text}`);
  }

  // 5. 100 concurrent clients join Lobby & poll /api/arena/status
  const joinResults = await Promise.allSettled(
    createdParticipants.map((p, idx) =>
      runParticipantPhase1Join(p, idx, metrics)
    )
  );
  const joinFailures = joinResults
    .filter((r) => r.status === "rejected")
    .map((r) => (r.reason instanceof Error ? r.reason.message : String(r.reason)));

  if (joinFailures.length > 0) {
    throw new Error(
      `Lobby join phase had ${joinFailures.length} failures. First: ${joinFailures[0]}`
    );
  }
  const clients = joinResults.map((r) => r.value);

  // 6. Start Trial
  const startRes = await admin.request(`/api/admin/batches/${batchId}`, {
    method: "PATCH",
    body: { action: "start" },
  });
  if (startRes.status !== 200) {
    throw new Error(`Start trial failed (${startRes.status}): ${startRes.text}`);
  }

  // 7. 100 concurrent clients run full 3-stage Arena flow + final submit
  const arenaResults = await Promise.allSettled(
    createdParticipants.map((p, idx) =>
      runParticipantPhase2Arena(p, clients[idx])
    )
  );
  const arenaFailures = arenaResults
    .filter((r) => r.status === "rejected")
    .map((r) => (r.reason instanceof Error ? r.reason.message : String(r.reason)));

  // 8. End batch & verify results
  const endRes = await admin.request(`/api/admin/batches/${batchId}`, {
    method: "PATCH",
    body: { action: "end" },
  });
  if (endRes.status !== 200) {
    throw new Error(`End trial failed (${endRes.status}): ${endRes.text}`);
  }

  const resultsRes = await admin.request(
    `/api/admin/batches/${batchId}/results`
  );
  const leaderboard = resultsRes.json?.leaderboard || [];
  const submittedCount = leaderboard.filter(
    (row) => row.status === "submitted"
  ).length;

  const sortedLatencies = [...metrics.latenciesMs].sort((a, b) => a - b);
  const summary = {
    baseUrl: BASE_URL,
    batchId,
    concurrentUsers: CONCURRENT_USERS,
    totalRequests: metrics.totalRequests,
    statusCounts: metrics.statusCounts,
    fiveXxCount: metrics.fiveXxErrors.length,
    networkErrorCount: metrics.networkErrors.length,
    clientFailureCount: arenaFailures.length,
    submittedCount,
    p50Ms: percentile(sortedLatencies, 50),
    p95Ms: percentile(sortedLatencies, 95),
    maxMs: percentile(sortedLatencies, 100),
    totalDurationMs: Math.round(performance.now() - testStart),
  };

  console.log("=== The Trial 100-User Load Test Summary ===");
  console.log(JSON.stringify(summary, null, 2));

  if (metrics.fiveXxErrors.length > 0) {
    console.error("HTTP 5xx errors detected:", metrics.fiveXxErrors.slice(0, 10));
    process.exit(1);
  }
  if (arenaFailures.length > 0) {
    console.error("Client flow failures:", arenaFailures.slice(0, 10));
    process.exit(1);
  }
  if (submittedCount !== CONCURRENT_USERS) {
    console.error(
      `Expected ${CONCURRENT_USERS} submitted participants, got ${submittedCount}`
    );
    process.exit(1);
  }

  console.log("PASS: 100 concurrent simulated candidates completed with 0 HTTP 5xx errors.");
}

main().catch((err) => {
  console.error("Load test failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
