import { expect, test } from "@playwright/test";

const FIXED_PAGINATE_VISITS = `function paginateVisits(visits, options = {}) {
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

const FIXED_NORMALIZE_TRIAGE = `function normalizeTriageQueue(entries) {
  const byPatient = new Map();
  for (const item of entries) {
    if (!item || typeof item.patientId !== 'string' || !item.patientId) continue;
    if (
      typeof item.severityScore !== 'number' ||
      Number.isNaN(item.severityScore) ||
      item.severityScore < 0
    ) {
      continue;
    }
    const arrivalMinute = typeof item.arrivalMinute === 'number' ? item.arrivalMinute : 0;
    const prev = byPatient.get(item.patientId);
    if (
      !prev ||
      item.severityScore > prev.severityScore ||
      (item.severityScore === prev.severityScore && arrivalMinute < prev.arrivalMinute)
    ) {
      byPatient.set(item.patientId, {
        patientId: item.patientId,
        severityScore: item.severityScore,
        arrivalMinute,
      });
    }
  }

  const list = Array.from(byPatient.values());
  list.sort(
    (a, b) =>
      b.severityScore - a.severityScore ||
      a.arrivalMinute - b.arrivalMinute ||
      a.patientId.localeCompare(b.patientId)
  );
  return list.map((item, idx) => ({ ...item, priorityRank: idx + 1 }));
}`;

function pickStage1Matcher(questionTitle: string): RegExp {
  if (/Async Loop Closure/i.test(questionTitle)) {
    return /(?<![\d,])(3,3,3|4,4,4,4|5,5,5,5,5)(?![\d,])/;
  }
  if (/PHP Falsy Index/i.test(questionTitle)) {
    return /=== false/;
  }
  if (/Specificity/i.test(questionTitle)) {
    return /ID specificity/;
  }
  if (/Shallow Spread/i.test(questionTitle)) {
    return /(batch-1|trial-x|clinic-a):3/;
  }
  if (/Binary Search/i.test(questionTitle)) {
    return /left = mid \+ 1/;
  }
  return /^B/;
}

test.describe("The Trial — Full End-to-End Flow", () => {
  test("Admin and Candidate complete Lobby, 3-stage Arena, /submitted, Leaderboard, and Code Replay", async ({
    browser,
  }) => {
    const adminPassword = process.env.ADMIN_PASSWORD;
    if (!adminPassword) {
      throw new Error(
        "ADMIN_PASSWORD environment variable is required to run E2E tests."
      );
    }

    const runId = Date.now();
    const batchTitle = `E2E Verification Batch ${runId}`;
    const batchSlug = `e2e-batch-${runId}`;
    const candidateName = "E2E Candidate One";
    const candidateEmail = `e2e.candidate.${runId}@example.com`;

    const adminContext = await browser.newContext({
      viewport: { width: 1280, height: 800 },
    });
    const candidateContext = await browser.newContext({
      viewport: { width: 1280, height: 800 },
    });

    const adminPage = await adminContext.newPage();
    const candidatePage = await candidateContext.newPage();

    try {
      // 1. Admin login (verifies default Bahasa Indonesia + live ID / EN toggle)
      await adminPage.goto("/admin/login");
      await expect(
        adminPage.getByRole("button", { name: "Masuk Konsol Proctor" })
      ).toBeVisible();
      await adminPage.getByRole("button", { name: "EN", exact: true }).click();
      await expect(
        adminPage.getByRole("button", { name: "Enter Proctor Console" })
      ).toBeVisible();
      await adminPage.getByRole("button", { name: "ID", exact: true }).click();
      await expect(
        adminPage.getByRole("button", { name: "Masuk Konsol Proctor" })
      ).toBeVisible();

      await adminPage.locator("#admin-password").fill(adminPassword);
      await adminPage.getByRole("button", { name: "Masuk Konsol Proctor" }).click();
      await adminPage.waitForURL("**/admin");
      await expect(
        adminPage.getByRole("heading", { name: "Daftar Batch Ujian" })
      ).toBeVisible();

      // 2. Create batch
      await adminPage.getByRole("button", { name: "Batch Baru" }).click();
      await adminPage
        .getByPlaceholder("cth. Seleksi Magang Programmer — Gelombang 1")
        .fill(batchTitle);
      await adminPage
        .getByPlaceholder("cth. Arena Seleksi Teknis — Durasi 15 Menit")
        .fill("Verifikasi Full-Stack Playwright");
      await adminPage
        .getByPlaceholder("dibuat otomatis jika kosong (huruf, angka, tanda hubung)")
        .fill(batchSlug);
      await adminPage
        .getByRole("button", { name: "Buat Batch", exact: true })
        .click();

      const batchCard = adminPage.locator("article", { hasText: batchTitle });
      await expect(batchCard).toBeVisible();

      // 3. Import candidate and read generated token
      await batchCard.getByRole("link", { name: "Peserta", exact: true }).click();
      await adminPage.waitForURL(/\/admin\/batches\/\d+\/participants/);

      await adminPage
        .locator("textarea")
        .fill(`name,email,affiliation\n${candidateName},${candidateEmail},QA Track`);
      await adminPage
        .getByRole("button", { name: "Impor & Terbitkan Token" })
        .click();
      await expect(adminPage.getByText("Dibuat: 1")).toBeVisible();

      const candidateRow = adminPage.locator("tbody tr", {
        hasText: candidateEmail,
      });
      await expect(candidateRow).toBeVisible();
      const tokenCode = (await candidateRow.locator("code").innerText()).trim();
      expect(tokenCode).toMatch(/^TRIAL-[A-Z0-9]+-[A-Z0-9]+$/);

      // 4. Admin opens Lobby
      await adminPage.getByRole("link", { name: "Ruang Kontrol Live" }).click();
      await adminPage.waitForURL(/\/admin\/batches\/\d+\/live/);
      await adminPage.getByRole("button", { name: "Buka Lobby" }).click();
      await expect(
        adminPage.getByRole("button", { name: "MULAI UJIAN" })
      ).toBeVisible();

      // 5. Candidate joins with token and verifies Lobby readiness + fullscreen handling
      await candidatePage.goto("/join");
      await candidatePage.locator("#candidate-token").fill(tokenCode);
      await candidatePage
        .getByRole("button", { name: "Verifikasi & Masuk Lobby" })
        .click();
      await candidatePage.waitForURL("**/lobby");

      await expect(
        candidatePage.getByRole("heading", { name: `Selamat datang, ${candidateName}` })
      ).toBeVisible();
      await expect(candidatePage.getByText("SIAP", { exact: true })).toBeVisible({
        timeout: 25_000,
      });
      await expect(
        candidatePage.getByText("TERVERIFIKASI", { exact: true })
      ).toBeVisible();

      const fullscreenBtn = candidatePage.getByRole("button", {
        name: "Aktifkan Fullscreen",
      });
      if (await fullscreenBtn.isVisible().catch(() => false)) {
        await fullscreenBtn.click();
        await expect(
          candidatePage.getByText(/AKTIF|Permintaan Fullscreen ditolak|FALLBACK/)
        ).toBeVisible();
      } else {
        await expect(candidatePage.getByText(/AKTIF|FALLBACK/)).toBeVisible();
      }

      // 6. Admin starts trial -> Candidate enters /arena
      await adminPage.getByRole("button", { name: "MULAI UJIAN" }).click();
      await expect(
        adminPage.getByRole("button", { name: "+1 mnt" })
      ).toBeVisible();

      await candidatePage.waitForURL("**/arena", { timeout: 20_000 });
      await expect(
        candidatePage.getByText(/BABAK 01 · SOAL 1 DARI 5/)
      ).toBeVisible();

      // 7. Candidate completes Stage 1 (5 questions)
      for (let idx = 0; idx < 5; idx += 1) {
        if (idx > 0) {
          await candidatePage
            .getByRole("button", { name: new RegExp(`^Q${idx + 1}$`) })
            .click();
        }
        await expect(
          candidatePage.getByText(
            new RegExp(`BABAK 01 · SOAL ${idx + 1} DARI 5`)
          )
        ).toBeVisible();

        const titleText = (
          await candidatePage.locator("h2").first().innerText()
        ).trim();
        const optionMatcher = pickStage1Matcher(titleText);
        const optionBtn = candidatePage
          .locator("button", { hasText: optionMatcher })
          .first();
        await optionBtn.click();
      }

      await expect(candidatePage.getByText("5/5 terjawab")).toBeVisible();
      await candidatePage
        .getByRole("button", { name: /Kunci Babak 1 & Lanjut ke Babak 2/ })
        .click();
      await candidatePage
        .getByRole("button", { name: "Konfirmasi & Lanjut" })
        .click();

      // 8. Candidate executes live SQL in Stage 2 (sql.js) & submits
      await expect(
        candidatePage.getByText(/BABAK 02 · QUERY 1 DARI 2/)
      ).toBeVisible();
      await candidatePage.waitForTimeout(80);

      const sqlPrompt1 = await candidatePage
        .locator("p.text-sm.leading-relaxed")
        .first()
        .innerText();
      const cutoffMatch = sqlPrompt1.match(/(\d{4}-\d{2}-\d{2})/);
      const minVisitsMatch = sqlPrompt1.match(/minimal\s+(\d+)\s+kunjungan/i);
      const cutoffDate = cutoffMatch?.[1] ?? "2026-10-01";
      const minVisits = minVisitsMatch?.[1] ?? "3";

      const sqlQuery1 = `SELECT d.department, COUNT(*) AS total_visits, SUM(v.fee_idr) AS total_revenue
FROM visits v
JOIN doctors d ON d.id = v.doctor_id
WHERE v.status = 'completed' AND v.visit_date >= '${cutoffDate}'
GROUP BY d.department
HAVING COUNT(*) >= ${minVisits}
ORDER BY total_revenue DESC, d.department ASC`;

      await candidatePage
        .getByPlaceholder("Tulis query SELECT Anda di sini...")
        .fill(sqlQuery1);
      await candidatePage.getByRole("button", { name: /Jalankan Query/ }).click();
      await expect(
        candidatePage.getByText(/\d+ baris · \d+ms/)
      ).toBeVisible({ timeout: 20_000 });
      await expect(
        candidatePage.locator("table thead th", { hasText: "department" })
      ).toBeVisible();

      await candidatePage.getByRole("button", { name: /^SQL 2/ }).click();
      await expect(
        candidatePage.getByText(/BABAK 02 · QUERY 2 DARI 2/)
      ).toBeVisible();
      await candidatePage.waitForTimeout(80);

      const sqlPrompt2 = await candidatePage
        .locator("p.text-sm.leading-relaxed")
        .first()
        .innerText();
      const severityMatch = sqlPrompt2.match(/'(severe|moderate|mild)'/i);
      const minFeeMatch = sqlPrompt2.match(/>=\s*(\d+)/);
      const targetSeverity = severityMatch?.[1] ?? "severe";
      const minFee = minFeeMatch?.[1] ?? "220000";

      const sqlQuery2 = `SELECT p.full_name AS patient_name, d.full_name AS doctor_name, dg.icd_code, v.fee_idr
FROM visits v
JOIN patients p ON p.id = v.patient_id
JOIN doctors d ON d.id = v.doctor_id
JOIN diagnoses dg ON dg.visit_id = v.id
WHERE v.status = 'completed' AND dg.is_primary = 1 AND dg.severity = '${targetSeverity}' AND v.fee_idr >= ${minFee}
ORDER BY v.fee_idr DESC, v.id ASC`;

      await candidatePage
        .getByPlaceholder("Tulis query SELECT Anda di sini...")
        .fill(sqlQuery2);
      await candidatePage.getByRole("button", { name: /Jalankan Query/ }).click();
      await expect(
        candidatePage.getByText(/\d+ baris · \d+ms/)
      ).toBeVisible({ timeout: 20_000 });
      await expect(
        candidatePage.locator("table thead th", { hasText: "patient_name" })
      ).toBeVisible();

      await candidatePage
        .getByRole("button", { name: /Kunci Babak 2 & Lanjut ke Babak 3/ })
        .click();
      await candidatePage
        .getByRole("button", { name: "Konfirmasi & Lanjut" })
        .click();

      // 9. Candidate debugs Stage 3 in Web Worker + completes 45s Defense + Final Submit
      await expect(
        candidatePage.getByText(/TAHAP 03 · TUGAS 1 DARI 2/)
      ).toBeVisible();
      await candidatePage.waitForTimeout(80);

      await candidatePage.locator("textarea").fill(FIXED_PAGINATE_VISITS);
      await candidatePage
        .getByRole("button", { name: /Jalankan Uji Contoh/ })
        .click();
      await expect(candidatePage.getByText("2/2 lulus")).toBeVisible({
        timeout: 10_000,
      });

      await candidatePage
        .getByRole("button", { name: /Kunci Kode & Mulai Defense 45 dtk/ })
        .click();
      await expect(
        candidatePage.getByText(/Rapid Code Defense · Khusus Teks/)
      ).toBeVisible();
      await candidatePage
        .locator("button", { hasText: /Array\.prototype\.sort memutasi/ })
        .click();
      await candidatePage
        .getByRole("button", { name: "Konfirmasi Jawaban Defense" })
        .click();
      await expect(
        candidatePage.getByText(/Defense tersimpan: Opsi/)
      ).toBeVisible();

      await candidatePage.getByRole("button", { name: /^Debug 2/ }).click();
      await expect(
        candidatePage.getByText(/TAHAP 03 · TUGAS 2 DARI 2/)
      ).toBeVisible();
      await candidatePage.waitForTimeout(80);

      await candidatePage.locator("textarea").fill(FIXED_NORMALIZE_TRIAGE);
      await candidatePage
        .getByRole("button", { name: /Jalankan Uji Contoh/ })
        .click();
      await expect(candidatePage.getByText("2/2 lulus")).toBeVisible({
        timeout: 10_000,
      });

      await candidatePage
        .getByRole("button", { name: /Kunci Kode & Mulai Defense 45 dtk/ })
        .click();
      await expect(
        candidatePage.getByText(/Rapid Code Defense · Khusus Teks/)
      ).toBeVisible();
      await candidatePage
        .locator("button", { hasText: /angka 0 bersifat falsy/ })
        .click();
      await candidatePage
        .getByRole("button", { name: "Konfirmasi Jawaban Defense" })
        .click();
      await expect(
        candidatePage.getByText(/Defense tersimpan: Opsi/)
      ).toBeVisible();

      await candidatePage
        .getByRole("button", { name: "Kirim Ujian Akhir" })
        .click();
      await candidatePage
        .getByRole("button", { name: "Konfirmasi Kirim Akhir" })
        .click();

      await candidatePage.waitForURL("**/submitted", { timeout: 20_000 });
      await expect(
        candidatePage.getByRole("heading", { name: "Ujian Telah Dikirim" })
      ).toBeVisible();
      await expect(candidatePage.getByText("TANDA TERIMA SAH")).toBeVisible();

      // 10. Admin ends trial, checks Top Clean Leaderboard, and opens Code Replay player
      await adminPage.getByRole("button", { name: "Akhiri Ujian" }).click();
      await adminPage.getByRole("button", { name: "Konfirmasi Akhiri" }).click();
      await adminPage
        .getByRole("link", { name: "Lihat Hasil Peringkat" })
        .click();
      await adminPage.waitForURL(/\/admin\/batches\/\d+\/results/);

      await adminPage.getByRole("button", { name: "10 Besar Bersih" }).click();
      const resultRow = adminPage.locator("tbody tr", {
        hasText: candidateEmail,
      });
      await expect(resultRow).toBeVisible();
      await expect(resultRow).toContainText("100.0");
      await expect(resultRow).toContainText("Bersih");

      await resultRow.getByRole("button", { name: "Inspeksi" }).click();
      const dialog = adminPage.getByRole("dialog");
      await expect(dialog).toBeVisible();
      await expect(dialog.getByText(candidateName)).toBeVisible();
      await expect(
        dialog.getByLabel("Penggeser lini masa replay")
      ).toBeVisible();
      await expect(dialog.getByText(/Event \d+\/[1-9]\d*/)).toBeVisible();

      const playButton = dialog.getByRole("button", {
        name: "Putar",
        exact: true,
      });
      await expect(playButton).toBeEnabled();
      await playButton.click();
      await expect(dialog.getByText(/Event [1-9]\d*\/[1-9]\d*/)).toBeVisible();

      await dialog
        .getByRole("button", { name: "Tutup panel inspeksi" })
        .click();
      await expect(dialog).toBeHidden();
    } finally {
      await candidateContext.close();
      await adminContext.close();
    }
  });
});
