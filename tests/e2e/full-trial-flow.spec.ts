import { expect, test } from "@playwright/test";

const FIXED_CALCULATE_CART_TOTAL = `function calculateCartTotal(items, discountPercent = 0) {
  let subtotal = 0;
  let validItems = 0;

  for (const item of items) {
    if (
      !item ||
      typeof item.price !== 'number' ||
      !Number.isFinite(item.price) ||
      item.price < 0 ||
      typeof item.qty !== 'number' ||
      !Number.isFinite(item.qty) ||
      item.qty <= 0
    ) {
      continue;
    }
    subtotal += item.price * item.qty;
    validItems += 1;
  }

  const safeDiscount =
    typeof discountPercent === 'number' && Number.isFinite(discountPercent)
      ? Math.min(100, Math.max(0, discountPercent))
      : 0;
  const discountAmount = Math.round(subtotal * (safeDiscount / 100));
  return {
    subtotal,
    discountAmount,
    total: subtotal - discountAmount,
    validItems,
  };
}`;

const FIXED_FILTER_RANK_APPLICANTS = `function filterAndRankApplicants(applicants, options = {}) {
  const minScore =
    typeof options.minScore === 'number' && Number.isFinite(options.minScore)
      ? options.minScore
      : 0;
  const track = typeof options.track === 'string' ? options.track.trim() : '';
  const safeLimit =
    typeof options.limit === 'number' &&
    Number.isFinite(options.limit) &&
    options.limit >= 1
      ? Math.floor(options.limit)
      : 10;

  const eligible = applicants.filter((a) => {
    if (!a || a.disqualified === true) return false;
    if (typeof a.score !== 'number' || !Number.isFinite(a.score) || a.score < 0) {
      return false;
    }
    if (track && a.track !== track) return false;
    return a.score >= minScore;
  });

  const sorted = [...eligible].sort(
    (a, b) => b.score - a.score || a.durationSec - b.durationSec || a.id - b.id
  );

  return sorted.slice(0, safeLimit).map((a, idx) => ({
    id: a.id,
    name: a.name,
    track: a.track,
    score: a.score,
    durationSec: a.durationSec,
    rank: idx + 1,
  }));
}`;

function pickKnowledgeMatcher(questionTitle: string): RegExp {
  if (/Pemisahan Environment/i.test(questionTitle)) {
    return /Environment staging sebagai tempat simulasi/i;
  }
  if (/Alur Kerja Git Branch/i.test(questionTitle)) {
    return /feature branch terpisah/i;
  }
  if (/Fungsi File \.env/i.test(questionTitle)) {
    return /kredensial rahasia dan konfigurasi spesifik/i;
  }
  if (/Langkah Awal Troubleshooting/i.test(questionTitle)) {
    return /catatan error log server/i;
  }
  if (/Validasi Input: Frontend vs Backend/i.test(questionTitle)) {
    return /dilewati pengguna lewat DevTools/i;
  }
  if (/Kode Status HTTP/i.test(questionTitle)) {
    return /403 Forbidden/i;
  }
  if (/Caching & CDN/i.test(questionTitle)) {
    return /mempercepat waktu muat halaman/i;
  }
  if (/AI Coding Assistant/i.test(questionTitle)) {
    return /berhalusinasi memakai library/i;
  }
  if (/Cross-Platform Mobile/i.test(questionTitle)) {
    return /framework cross-platform untuk Android dan iOS/i;
  }
  if (/Hot Reload/i.test(questionTitle)) {
    return /menjaga state layar saat ini/i;
  }
  if (/Penyimpanan Token Login Aman/i.test(questionTitle)) {
    return /Android Keystore \/ iOS Keychain/i;
  }
  if (/Format APK vs AAB/i.test(questionTitle)) {
    return /AAB \(Android App Bundle\)/i;
  }
  if (/Menyimpan Password Pengguna/i.test(questionTitle)) {
    return /bcrypt atau Argon2/i;
  }
  if (/Celah IDOR/i.test(questionTitle)) {
    return /Broken Object Level Authorization/i;
  }
  if (/RBAC & Least Privilege/i.test(questionTitle)) {
    return /hak akses seminimal mungkin sesuai tugasnya/i;
  }
  if (/Memilih & Mengaudit Library/i.test(questionTitle)) {
    return /hindari typosquatting/i;
  }
  if (/Klasifikasi Data Kesehatan/i.test(questionTitle)) {
    return /Data Pribadi yang bersifat Spesifik/i;
  }
  if (/Data Pasien Asli/i.test(questionTitle)) {
    return /data dummy\/sintetis atau data teranonimisasi/i;
  }
  if (/Integritas Rekam Medis Elektronik/i.test(questionTitle)) {
    return /no hard-delete/i;
  }
  if (/Insiden Kebocoran Data/i.test(questionTitle)) {
    return /3×24 jam sesuai UU PDP/i;
  }
  return /^A/;
}

function pickStage1Matcher(questionTitle: string): RegExp {
  if (/SQL Injection/i.test(questionTitle)) {
    return /prepared statement/i;
  }
  if (/Kebocoran API Key/i.test(questionTitle)) {
    return /dibundel ke browser/i;
  }
  if (/Status HTTP/i.test(questionTitle)) {
    return /wajib cek if \(!res\.ok\)/i;
  }
  if (/strpos/i.test(questionTitle)) {
    return /0 == false/i;
  }
  if (/box-sizing/i.test(questionTitle)) {
    return /box-sizing: border-box/i;
  }
  if (/Etika & Keamanan/i.test(questionTitle)) {
    return /data dummy\/anonim/i;
  }
  if (/Penggabungan String/i.test(questionTitle)) {
    return /Number\(inputBiaya\)/i;
  }
  return /^A/;
}

test.describe("The Trial — Full End-to-End Flow", () => {
  test("Admin and Candidate complete Lobby, 4-stage Arena, /submitted, Leaderboard, and Code Replay", async ({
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

      // 2. Create batch (verifies default 32-question / 4-stage / 6-option preset + 10m + 25m duration)
      await adminPage.getByRole("button", { name: "Batch Baru" }).click();
      await expect(adminPage.getByText("ISI 32 SOAL · 6 OPSI")).toBeVisible();
      await adminPage
        .getByPlaceholder("cth. Seleksi Magang Programmer — Gelombang 1")
        .fill(batchTitle);
      await adminPage
        .getByPlaceholder("cth. Arena Seleksi Teknis — Durasi 25 Menit")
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

      // 5. Candidate sees mandatory briefing video gate locking /join, completes briefing, then joins with token
      await candidatePage.goto("/join");
      await expect(
        candidatePage.getByRole("heading", {
          name: "Tonton Video Briefing & Penjelasan The Trial",
        })
      ).toBeVisible();
      await expect(candidatePage.locator("#candidate-token")).toBeDisabled();
      await expect(
        candidatePage.getByRole("button", {
          name: "Tonton Video Briefing untuk Membuka Token",
        })
      ).toBeDisabled();

      // Simulate completing the sequential watch in localStorage and reload to verify persistence unlock
      await candidatePage.evaluate(() => {
        window.localStorage.setItem(
          "thetrial_briefing_completed_dggvq98zu7Y",
          "completed"
        );
      });
      await candidatePage.reload();
      await expect(
        candidatePage.getByText(/Video Briefing Selesai Ditonton/)
      ).toBeVisible();
      await expect(candidatePage.locator("#candidate-token")).toBeEnabled();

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
        candidatePage.getByText(/BABAK 01 \(WAWASAN\) · SOAL 1 DARI 20/)
      ).toBeVisible();

      // 7a. Candidate completes Stage 0 Knowledge Sprint (20 questions, 6 options A-F each)
      for (let idx = 0; idx < 20; idx += 1) {
        if (idx > 0) {
          await candidatePage
            .getByRole("button", { name: new RegExp(`^${idx + 1}$`) })
            .click();
        }
        await expect(
          candidatePage.getByText(
            new RegExp(`BABAK 01 \\(WAWASAN\\) · SOAL ${idx + 1} DARI 20`)
          )
        ).toBeVisible();

        const titleText = (
          await candidatePage.locator("h2").first().innerText()
        ).trim();
        const optionMatcher = pickKnowledgeMatcher(titleText);
        await candidatePage
          .locator("button", { hasText: optionMatcher })
          .first()
          .click();
      }

      await expect(candidatePage.getByText("20/20 terjawab")).toBeVisible();
      await candidatePage
        .getByRole("button", { name: /Kunci Babak 1 & Lanjut ke Babak Teknis/ })
        .click();
      await candidatePage
        .getByRole("button", { name: "Konfirmasi & Lanjut" })
        .click();

      // 7b. Candidate completes Stage 1 Technical Canvas MC (displayed as BABAK 02, 7 questions)
      await expect(
        candidatePage.getByText(/BABAK 02 · SOAL 1 DARI 7/)
      ).toBeVisible();
      for (let idx = 0; idx < 7; idx += 1) {
        if (idx > 0) {
          await candidatePage
            .getByRole("button", { name: new RegExp(`^Q${idx + 1}$`) })
            .click();
        }
        await expect(
          candidatePage.getByText(
            new RegExp(`BABAK 02 · SOAL ${idx + 1} DARI 7`)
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

      await expect(candidatePage.getByText("7/7 terjawab")).toBeVisible();
      await candidatePage
        .getByRole("button", { name: /Kunci Babak 2 & Lanjut ke Babak 3/ })
        .click();
      await candidatePage
        .getByRole("button", { name: "Konfirmasi & Lanjut" })
        .click();

      // 8. Candidate executes 3 live SQL queries in Stage 2 (displayed as BABAK 03) & submits
      await expect(
        candidatePage.getByText(/BABAK 03 · QUERY 1 DARI 3/)
      ).toBeVisible();
      await candidatePage.waitForTimeout(80);

      const sqlPrompt1 = await candidatePage
        .locator("p.text-sm.leading-relaxed")
        .first()
        .innerText();
      const cityMatch = sqlPrompt1.match(/kota\s+'([^']+)'/i);
      const minYearMatch = sqlPrompt1.match(/tahun\s+(\d{4})/i);
      const city = cityMatch?.[1] ?? "Cirebon";
      const minYear = minYearMatch?.[1] ?? "1995";

      const sqlQuery1 = `SELECT mrn, full_name, birth_year
FROM patients
WHERE city = '${city}' AND birth_year >= ${minYear}
ORDER BY birth_year DESC, full_name ASC`;

      await candidatePage
        .getByPlaceholder("Tulis query SELECT Anda di sini...")
        .fill(sqlQuery1);
      await candidatePage.getByRole("button", { name: /Jalankan Query/ }).click();
      await expect(
        candidatePage.getByText(/\d+ baris · \d+ms/)
      ).toBeVisible({ timeout: 20_000 });
      await expect(
        candidatePage.locator("table thead th", { hasText: "mrn" })
      ).toBeVisible();

      await candidatePage.getByRole("button", { name: /^SQL 2/ }).click();
      await expect(
        candidatePage.getByText(/BABAK 03 · QUERY 2 DARI 3/)
      ).toBeVisible();
      await candidatePage.waitForTimeout(80);

      const sqlPrompt2 = await candidatePage
        .locator("p.text-sm.leading-relaxed")
        .first()
        .innerText();
      const cutoffMatch = sqlPrompt2.match(/(\d{4}-\d{2}-\d{2})/);
      const minVisitsMatch = sqlPrompt2.match(/minimal\s+(\d+)\s+kunjungan/i);
      const cutoffDate = cutoffMatch?.[1] ?? "2026-10-01";
      const minVisits = minVisitsMatch?.[1] ?? "3";

      const sqlQuery2 = `SELECT d.department, COUNT(*) AS total_visits, SUM(v.fee_idr) AS total_revenue
FROM visits v
JOIN doctors d ON d.id = v.doctor_id
WHERE v.status = 'completed' AND v.visit_date >= '${cutoffDate}'
GROUP BY d.department
HAVING COUNT(*) >= ${minVisits}
ORDER BY total_revenue DESC, d.department ASC`;

      await candidatePage
        .getByPlaceholder("Tulis query SELECT Anda di sini...")
        .fill(sqlQuery2);
      await candidatePage.getByRole("button", { name: /Jalankan Query/ }).click();
      await expect(
        candidatePage.getByText(/\d+ baris · \d+ms/)
      ).toBeVisible({ timeout: 20_000 });
      await expect(
        candidatePage.locator("table thead th", { hasText: "department" })
      ).toBeVisible();

      await candidatePage.getByRole("button", { name: /^SQL 3/ }).click();
      await expect(
        candidatePage.getByText(/BABAK 03 · QUERY 3 DARI 3/)
      ).toBeVisible();
      await candidatePage.waitForTimeout(80);

      const sqlPrompt3 = await candidatePage
        .locator("p.text-sm.leading-relaxed")
        .first()
        .innerText();
      const severityMatch = sqlPrompt3.match(/'(severe|moderate|mild)'/i);
      const minFeeMatch = sqlPrompt3.match(/>=\s*(\d+)/);
      const targetSeverity = severityMatch?.[1] ?? "severe";
      const minFee = minFeeMatch?.[1] ?? "220000";

      const sqlQuery3 = `SELECT p.full_name AS patient_name, d.full_name AS doctor_name, dg.icd_code, v.fee_idr
FROM visits v
JOIN patients p ON p.id = v.patient_id
JOIN doctors d ON d.id = v.doctor_id
JOIN diagnoses dg ON dg.visit_id = v.id
WHERE v.status = 'completed' AND dg.is_primary = 1 AND dg.severity = '${targetSeverity}' AND v.fee_idr >= ${minFee}
ORDER BY v.fee_idr DESC, v.id ASC`;

      await candidatePage
        .getByPlaceholder("Tulis query SELECT Anda di sini...")
        .fill(sqlQuery3);
      await candidatePage.getByRole("button", { name: /Jalankan Query/ }).click();
      await expect(
        candidatePage.getByText(/\d+ baris · \d+ms/)
      ).toBeVisible({ timeout: 20_000 });
      await expect(
        candidatePage.locator("table thead th", { hasText: "patient_name" })
      ).toBeVisible();

      await candidatePage
        .getByRole("button", { name: /Kunci Babak 3 & Lanjut ke Babak 4/ })
        .click();
      await candidatePage
        .getByRole("button", { name: "Konfirmasi & Lanjut" })
        .click();

      // 9. Candidate debugs Stage 3 (displayed as BABAK 04) in Web Worker + completes 6-choice 45s Defense + Final Submit
      await expect(
        candidatePage.getByText(/BABAK 04 · TUGAS 1 DARI 2/)
      ).toBeVisible();
      await candidatePage.waitForTimeout(80);

      await candidatePage.locator("textarea").fill(FIXED_CALCULATE_CART_TOTAL);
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
        .locator("button", { hasText: /falsy sehingga item gratis/i })
        .click();
      await candidatePage
        .getByRole("button", { name: "Konfirmasi Jawaban Defense" })
        .click();
      await expect(
        candidatePage.getByText(/Defense tersimpan: Opsi/)
      ).toBeVisible();

      await candidatePage.getByRole("button", { name: /^Debug 2/ }).click();
      await expect(
        candidatePage.getByText(/BABAK 04 · TUGAS 2 DARI 2/)
      ).toBeVisible();
      await candidatePage.waitForTimeout(80);

      await candidatePage
        .locator("textarea")
        .fill(FIXED_FILTER_RANK_APPLICANTS);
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
        .locator("button", {
          hasText: /Array\.prototype\.sort memutasi array asal sekaligus/i,
        })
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
