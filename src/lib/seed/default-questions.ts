export type QuestionLanguage = "javascript" | "php" | "html-css" | "sql";
export type QuestionType = "mc_bug_spot" | "sql_query" | "js_debug_defense";
export type ChoiceId = "A" | "B" | "C" | "D";

export interface QuestionOptionTemplate {
  id: ChoiceId;
  labelTemplate: string;
}

export interface Stage1Variant {
  params: Record<string, string | number>;
  answerOption: ChoiceId;
}

export interface Stage1QuestionConfig {
  stage: 1;
  language: "javascript" | "php" | "html-css";
  options: QuestionOptionTemplate[];
  variantPool: Stage1Variant[];
  defenseQuestion?: never;
}

export interface ClinicSchemaColumnSummary {
  table: string;
  columns: string[];
  sampleNote: string;
}

export interface Stage2Variant {
  params: Record<string, string | number>;
  referenceSqlTemplate: string;
}

export interface Stage2QuestionConfig {
  stage: 2;
  language: "sql";
  datasetSchemaSql: string;
  schemaSummary: ClinicSchemaColumnSummary[];
  expectedColumns: string[];
  orderMatters: boolean;
  variantPool: Stage2Variant[];
  defenseQuestion?: never;
}

export interface Stage3TestCase {
  label: string;
  args: unknown[];
  expected: unknown;
}

export interface Stage3Variant {
  params: Record<string, string | number>;
  hiddenTests: Stage3TestCase[];
  defenseAnswerOption: ChoiceId;
}

export interface Stage3QuestionConfig {
  stage: 3;
  language: "javascript";
  entryFunctionName: string;
  debuggingPoints: number;
  defensePoints: number;
  sampleTests: Stage3TestCase[];
  defenseQuestion: string;
  defenseOptions: QuestionOptionTemplate[];
  variantPool: Stage3Variant[];
}

export type QuestionConfig =
  | Stage1QuestionConfig
  | Stage2QuestionConfig
  | Stage3QuestionConfig;

export interface SeedQuestionInput {
  stage: 1 | 2 | 3;
  orderIndex: number;
  type: QuestionType;
  title: string;
  promptTemplate: string;
  codeTemplate: string;
  points: number;
  isActive: boolean;
  config: QuestionConfig;
}

/**
 * Shared clinic operational SQLite dataset used for Stage 2 browser & server SQL grading.
 * Tables: patients, doctors, visits, diagnoses.
 */
export const CLINIC_DATASET_SQL = `
CREATE TABLE patients (
  id INTEGER PRIMARY KEY,
  mrn TEXT NOT NULL,
  full_name TEXT NOT NULL,
  birth_year INTEGER NOT NULL,
  city TEXT NOT NULL
);

CREATE TABLE doctors (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL,
  full_name TEXT NOT NULL,
  department TEXT NOT NULL
);

CREATE TABLE visits (
  id INTEGER PRIMARY KEY,
  patient_id INTEGER NOT NULL,
  doctor_id INTEGER NOT NULL,
  visit_date TEXT NOT NULL,
  fee_idr INTEGER NOT NULL,
  status TEXT NOT NULL,
  FOREIGN KEY (patient_id) REFERENCES patients(id),
  FOREIGN KEY (doctor_id) REFERENCES doctors(id)
);

CREATE TABLE diagnoses (
  id INTEGER PRIMARY KEY,
  visit_id INTEGER NOT NULL,
  icd_code TEXT NOT NULL,
  severity TEXT NOT NULL,
  is_primary INTEGER NOT NULL,
  FOREIGN KEY (visit_id) REFERENCES visits(id)
);

INSERT INTO patients (id, mrn, full_name, birth_year, city) VALUES
  (1, 'MRN-1001', 'Ayu Lestari', 1994, 'Cirebon'),
  (2, 'MRN-1002', 'Budi Santoso', 1988, 'Bandung'),
  (3, 'MRN-1003', 'Citra Wijaya', 2001, 'Cirebon'),
  (4, 'MRN-1004', 'Dimas Pratama', 1979, 'Jakarta'),
  (5, 'MRN-1005', 'Eka Saputra', 1996, 'Cirebon'),
  (6, 'MRN-1006', 'Fitri Handayani', 1985, 'Bandung'),
  (7, 'MRN-1007', 'Gilang Ramadhan', 1992, 'Semarang'),
  (8, 'MRN-1008', 'Hana Kusuma', 2003, 'Cirebon'),
  (9, 'MRN-1009', 'Indra Permana', 1975, 'Bandung'),
  (10, 'MRN-1010', 'Joko Susilo', 1990, 'Jakarta');

INSERT INTO doctors (id, code, full_name, department) VALUES
  (1, 'DR-01', 'dr. Nadia Putri', 'Poli Umum'),
  (2, 'DR-02', 'dr. Reza Mahendra, Sp.JP', 'Poli Jantung'),
  (3, 'DR-03', 'dr. Sinta Dewi, Sp.A', 'Poli Anak'),
  (4, 'DR-04', 'dr. Arif Wibowo, Sp.N', 'Poli Saraf');

INSERT INTO visits (id, patient_id, doctor_id, visit_date, fee_idr, status) VALUES
  (1, 1, 1, '2026-09-25', 90000, 'completed'),
  (2, 2, 2, '2026-10-02', 250000, 'completed'),
  (3, 3, 1, '2026-10-05', 100000, 'completed'),
  (4, 4, 2, '2026-10-10', 275000, 'cancelled'),
  (5, 5, 3, '2026-10-12', 175000, 'completed'),
  (6, 6, 4, '2026-10-16', 220000, 'completed'),
  (7, 7, 2, '2026-10-20', 300000, 'completed'),
  (8, 8, 1, '2026-10-22', 95000, 'completed'),
  (9, 9, 4, '2026-10-28', 240000, 'completed'),
  (10, 10, 3, '2026-11-02', 180000, 'completed'),
  (11, 1, 2, '2026-11-05', 320000, 'completed'),
  (12, 2, 1, '2026-11-08', 110000, 'completed'),
  (13, 3, 3, '2026-11-10', 190000, 'no_show'),
  (14, 4, 4, '2026-11-12', 260000, 'completed'),
  (15, 5, 1, '2026-11-15', 105000, 'completed'),
  (16, 6, 2, '2026-11-18', 280000, 'completed'),
  (17, 7, 3, '2026-11-20', 185000, 'completed'),
  (18, 8, 4, '2026-11-22', 210000, 'completed');

INSERT INTO diagnoses (id, visit_id, icd_code, severity, is_primary) VALUES
  (1, 1, 'J00', 'mild', 1),
  (2, 2, 'I20.9', 'severe', 1),
  (3, 3, 'J06.9', 'mild', 1),
  (4, 4, 'I10', 'severe', 1),
  (5, 5, 'J18.9', 'moderate', 1),
  (6, 6, 'G43.9', 'moderate', 1),
  (7, 7, 'I21.0', 'severe', 1),
  (8, 7, 'E11.9', 'moderate', 0),
  (9, 8, 'K30', 'mild', 1),
  (10, 9, 'G40.9', 'severe', 1),
  (11, 10, 'A09', 'moderate', 1),
  (12, 11, 'I50.9', 'severe', 1),
  (13, 12, 'R51', 'mild', 1),
  (14, 14, 'G45.9', 'severe', 1),
  (15, 15, 'J02.9', 'mild', 1),
  (16, 16, 'I48.9', 'moderate', 1),
  (17, 17, 'J45.9', 'severe', 1),
  (18, 18, 'G44.2', 'moderate', 1);
`.trim();

const CLINIC_SCHEMA_SUMMARY: ClinicSchemaColumnSummary[] = [
  {
    table: "patients",
    columns: ["id", "mrn", "full_name", "birth_year", "city"],
    sampleNote: "10 registered clinic patients (e.g. Cirebon, Bandung, Jakarta, Semarang)",
  },
  {
    table: "doctors",
    columns: ["id", "code", "full_name", "department"],
    sampleNote: "4 doctors across Poli Umum, Poli Jantung, Poli Anak, Poli Saraf",
  },
  {
    table: "visits",
    columns: ["id", "patient_id", "doctor_id", "visit_date", "fee_idr", "status"],
    sampleNote: "18 visits (YYYY-MM-DD); status in ('completed', 'cancelled', 'no_show')",
  },
  {
    table: "diagnoses",
    columns: ["id", "visit_id", "icd_code", "severity", "is_primary"],
    sampleNote: "18 diagnoses; severity in ('mild', 'moderate', 'severe'), is_primary in (0, 1)",
  },
];

/**
 * Returns the canonical 9-question (100-point) pre-seeded question bank for a new batch:
 * - Stage 1: 5 questions x 5 pts = 25 pts (JS, PHP, HTML/CSS, JS reference, Algorithm)
 * - Stage 2: 2 SQL queries x 17.5 pts = 35 pts (clinic operational dataset)
 * - Stage 3: 2 JS pure-logic debugging + 45s Rapid Code Defense x 20 pts = 40 pts
 */
export function getDefaultBatchQuestions(): SeedQuestionInput[] {
  return [
    // =========================================================================
    // STAGE 1: Rapid Code Reading & Bug Spot (5 x 5 pts = 25 pts)
    // =========================================================================
    {
      stage: 1,
      orderIndex: 1,
      type: "mc_bug_spot",
      title: "JS Async Loop Closure Trap",
      promptTemplate:
        "Perhatikan potongan kode JavaScript di atas. Setelah seluruh microtask Promise selesai dieksekusi, apa nilai string yang dicetak oleh console.log?",
      codeTemplate: [
        "const out = [];",
        "for (var i = 0; i < {{LIMIT}}; i++) {",
        "  Promise.resolve().then(() => out.push(i));",
        "}",
        "setTimeout(() => console.log(out.join(',')), 0);",
      ].join("\n"),
      points: 5,
      isActive: true,
      config: {
        stage: 1,
        language: "javascript",
        options: [
          { id: "A", labelTemplate: "{{SEQ}}" },
          { id: "B", labelTemplate: "{{REPEATED}}" },
          { id: "C", labelTemplate: "{{MINUS_ONE}}" },
          { id: "D", labelTemplate: "Array kosong ''" },
        ],
        variantPool: [
          {
            params: {
              LIMIT: 3,
              SEQ: "0,1,2",
              REPEATED: "3,3,3",
              MINUS_ONE: "2,2,2",
            },
            answerOption: "B",
          },
          {
            params: {
              LIMIT: 4,
              SEQ: "0,1,2,3",
              REPEATED: "4,4,4,4",
              MINUS_ONE: "3,3,3,3",
            },
            answerOption: "B",
          },
          {
            params: {
              LIMIT: 5,
              SEQ: "0,1,2,3,4",
              REPEATED: "5,5,5,5,5",
              MINUS_ONE: "4,4,4,4,4",
            },
            answerOption: "B",
          },
        ],
      },
    },
    {
      stage: 1,
      orderIndex: 2,
      type: "mc_bug_spot",
      title: "PHP Falsy Index & Loose Comparison",
      promptTemplate:
        "Fungsi otorisasi PHP di atas mengalami bug ketika memeriksa role '{{ROLE}}' yang berada pada indeks ke-0. Apa output aktual dari kode tersebut dan bagaimana perbaikan yang benar?",
      codeTemplate: [
        "<?php",
        "$roles = ['{{ROLE}}', 'editor', 'viewer'];",
        "$idx = array_search('{{ROLE}}', $roles, true);",
        "if (!$idx) {",
        "    echo 'DENIED';",
        "} else {",
        "    echo 'GRANTED:' . $idx;",
        "}",
      ].join("\n"),
      points: 5,
      isActive: true,
      config: {
        stage: 1,
        language: "php",
        options: [
          {
            id: "A",
            labelTemplate: "Output 'GRANTED:0'; tidak ada bug",
          },
          {
            id: "B",
            labelTemplate: "Output 'DENIED' karena !0 bernilai true; perbaiki dengan ($idx === false)",
          },
          {
            id: "C",
            labelTemplate: "Output 'GRANTED:1' karena array PHP mulai dari indeks 1",
          },
          {
            id: "D",
            labelTemplate: "Fatal Error karena array_search mengembalikan null",
          },
        ],
        variantPool: [
          { params: { ROLE: "admin" }, answerOption: "B" },
          { params: { ROLE: "proctor" }, answerOption: "B" },
          { params: { ROLE: "supervisor" }, answerOption: "B" },
        ],
      },
    },
    {
      stage: 1,
      orderIndex: 3,
      type: "mc_bug_spot",
      title: "HTML/CSS Specificity & Override Conflict",
      promptTemplate:
        "Pada cuplikan HTML/CSS di atas, warna background apa yang akhirnya tampil pada elemen <span class=\"{{CLS}} alert\"> dan mengapa?",
      codeTemplate: [
        "<style>",
        "  #{{PANEL_ID}} .{{CLS}} { background: {{COLOR_A}}; }",
        "  .{{CLS}}.alert { background: {{COLOR_B}}; }",
        "</style>",
        "<div id=\"{{PANEL_ID}}\">",
        "  <span class=\"{{CLS}} alert\">Status</span>",
        "</div>",
      ].join("\n"),
      points: 5,
      isActive: true,
      config: {
        stage: 1,
        language: "html-css",
        options: [
          {
            id: "A",
            labelTemplate: "{{COLOR_B}} karena ditulis paling bawah (cascade)",
          },
          {
            id: "B",
            labelTemplate: "{{COLOR_A}} karena selector #{{PANEL_ID}} .{{CLS}} memiliki ID specificity (1,1,0)",
          },
          {
            id: "C",
            labelTemplate: "{{COLOR_B}} karena dua class .{{CLS}}.alert mengalahkan ID selector",
          },
          {
            id: "D",
            labelTemplate: "Transparan karena kedua aturan saling membatalkan",
          },
        ],
        variantPool: [
          {
            params: {
              PANEL_ID: "arena-card",
              CLS: "badge",
              COLOR_A: "#10B981",
              COLOR_B: "#EF4444",
            },
            answerOption: "B",
          },
          {
            params: {
              PANEL_ID: "status-box",
              CLS: "pill",
              COLOR_A: "#38BDF8",
              COLOR_B: "#F59E0B",
            },
            answerOption: "B",
          },
          {
            params: {
              PANEL_ID: "triage-panel",
              CLS: "chip",
              COLOR_A: "#10B981",
              COLOR_B: "#F59E0B",
            },
            answerOption: "B",
          },
        ],
      },
    },
    {
      stage: 1,
      orderIndex: 4,
      type: "mc_bug_spot",
      title: "JS Shallow Spread Reference Leak",
      promptTemplate:
        "Perhatikan penyalinan objek konfigurasi di atas menggunakan object spread (...). Apa hasil akhir yang dicetak oleh console.log?",
      codeTemplate: [
        "const base = { tag: '{{TAG}}', scores: [{{A}}, {{B}}] };",
        "const copy = { ...base };",
        "copy.scores.push({{C}});",
        "copy.tag = 'updated';",
        "console.log(base.tag + ':' + base.scores.length);",
      ].join("\n"),
      points: 5,
      isActive: true,
      config: {
        stage: 1,
        language: "javascript",
        options: [
          { id: "A", labelTemplate: "{{TAG}}:2" },
          { id: "B", labelTemplate: "updated:3" },
          { id: "C", labelTemplate: "{{TAG}}:3" },
          { id: "D", labelTemplate: "updated:2" },
        ],
        variantPool: [
          { params: { TAG: "batch-1", A: 10, B: 20, C: 30 }, answerOption: "C" },
          { params: { TAG: "trial-x", A: 15, B: 25, C: 35 }, answerOption: "C" },
          { params: { TAG: "clinic-a", A: 5, B: 10, C: 15 }, answerOption: "C" },
        ],
      },
    },
    {
      stage: 1,
      orderIndex: 5,
      type: "mc_bug_spot",
      title: "Binary Search Infinite Loop Bug",
      promptTemplate:
        "Fungsi binary search di atas menggantung (infinite loop) ketika dipanggil dengan findIndex([10, {{MID}}, 30], 30). Baris mana yang menyebabkan infinite loop dan perbaikannya?",
      codeTemplate: [
        "function findIndex(arr, target) {",
        "  let left = 0, right = arr.length - 1;",
        "  while (left < right) {",
        "    const mid = Math.floor((left + right) / 2);",
        "    if (arr[mid] < target) left = mid;",
        "    else right = mid;",
        "  }",
        "  return arr[left] === target ? left : -1;",
        "}",
      ].join("\n"),
      points: 5,
      isActive: true,
      config: {
        stage: 1,
        language: "javascript",
        options: [
          {
            id: "A",
            labelTemplate: "left = mid harus diubah menjadi left = mid + 1 agar rentang selalu mengecil",
          },
          {
            id: "B",
            labelTemplate: "right = arr.length - 1 harus diubah menjadi arr.length",
          },
          {
            id: "C",
            labelTemplate: "Math.floor harus diganti Math.round",
          },
          {
            id: "D",
            labelTemplate: "Kondisi while harus diubah menjadi left !== right",
          },
        ],
        variantPool: [
          { params: { MID: 20 }, answerOption: "A" },
          { params: { MID: 24 }, answerOption: "A" },
          { params: { MID: 18 }, answerOption: "A" },
        ],
      },
    },

    // =========================================================================
    // STAGE 2: Live SQL Mini-DB (2 x 17.5 pts = 35 pts, Clinic Dataset)
    // =========================================================================
    {
      stage: 2,
      orderIndex: 1,
      type: "sql_query",
      title: "Department Completed Visits & Revenue",
      promptTemplate: [
        "Tulis satu query SQL (SELECT) untuk menghitung rekap kunjungan berstatus 'completed' mulai tanggal '{{CUTOFF_DATE}}' (visit_date >= '{{CUTOFF_DATE}}').",
        "Tampilkan tepat 3 kolom: department, total_visits, dan total_revenue (SUM fee_idr).",
        "Hanya sertakan departemen yang memiliki minimal {{MIN_VISITS}} kunjungan selesai, urutkan berdasarkan total_revenue DESC lalu department ASC.",
      ].join(" "),
      codeTemplate: [
        "-- Tulis query SELECT Anda di bawah ini",
        "SELECT",
        "  d.department,",
        "  COUNT(*) AS total_visits,",
        "  SUM(v.fee_idr) AS total_revenue",
        "FROM visits v",
        "JOIN doctors d ON d.id = v.doctor_id",
        "-- Lengkapi filter WHERE, GROUP BY, HAVING, dan ORDER BY",
      ].join("\n"),
      points: 17.5,
      isActive: true,
      config: {
        stage: 2,
        language: "sql",
        datasetSchemaSql: CLINIC_DATASET_SQL,
        schemaSummary: CLINIC_SCHEMA_SUMMARY,
        expectedColumns: ["department", "total_visits", "total_revenue"],
        orderMatters: true,
        variantPool: [
          {
            params: { CUTOFF_DATE: "2026-10-01", MIN_VISITS: 3 },
            referenceSqlTemplate:
              "SELECT d.department, COUNT(*) AS total_visits, SUM(v.fee_idr) AS total_revenue FROM visits v JOIN doctors d ON d.id = v.doctor_id WHERE v.status = 'completed' AND v.visit_date >= '{{CUTOFF_DATE}}' GROUP BY d.department HAVING COUNT(*) >= {{MIN_VISITS}} ORDER BY total_revenue DESC, d.department ASC",
          },
          {
            params: { CUTOFF_DATE: "2026-10-15", MIN_VISITS: 3 },
            referenceSqlTemplate:
              "SELECT d.department, COUNT(*) AS total_visits, SUM(v.fee_idr) AS total_revenue FROM visits v JOIN doctors d ON d.id = v.doctor_id WHERE v.status = 'completed' AND v.visit_date >= '{{CUTOFF_DATE}}' GROUP BY d.department HAVING COUNT(*) >= {{MIN_VISITS}} ORDER BY total_revenue DESC, d.department ASC",
          },
          {
            params: { CUTOFF_DATE: "2026-11-01", MIN_VISITS: 2 },
            referenceSqlTemplate:
              "SELECT d.department, COUNT(*) AS total_visits, SUM(v.fee_idr) AS total_revenue FROM visits v JOIN doctors d ON d.id = v.doctor_id WHERE v.status = 'completed' AND v.visit_date >= '{{CUTOFF_DATE}}' GROUP BY d.department HAVING COUNT(*) >= {{MIN_VISITS}} ORDER BY total_revenue DESC, d.department ASC",
          },
        ],
      },
    },
    {
      stage: 2,
      orderIndex: 2,
      type: "sql_query",
      title: "High-Fee Primary Diagnoses Report",
      promptTemplate: [
        "Tulis satu query SQL (SELECT) untuk menampilkan daftar kunjungan berstatus 'completed' dengan diagnosis utama (diagnoses.is_primary = 1) bertingkat keparahan '{{TARGET_SEVERITY}}' dan biaya kunjungan (visits.fee_idr) >= {{MIN_FEE}}.",
        "Tampilkan tepat 4 kolom: patient_name, doctor_name, icd_code, fee_idr.",
        "Urutkan berdasarkan fee_idr DESC, lalu v.id ASC.",
      ].join(" "),
      codeTemplate: [
        "-- Tulis query SELECT Anda di bawah ini",
        "SELECT",
        "  p.full_name AS patient_name,",
        "  d.full_name AS doctor_name,",
        "  dg.icd_code,",
        "  v.fee_idr",
        "FROM visits v",
        "-- Lengkapi JOIN ke patients, doctors, diagnoses serta WHERE dan ORDER BY",
      ].join("\n"),
      points: 17.5,
      isActive: true,
      config: {
        stage: 2,
        language: "sql",
        datasetSchemaSql: CLINIC_DATASET_SQL,
        schemaSummary: CLINIC_SCHEMA_SUMMARY,
        expectedColumns: ["patient_name", "doctor_name", "icd_code", "fee_idr"],
        orderMatters: true,
        variantPool: [
          {
            params: { TARGET_SEVERITY: "severe", MIN_FEE: 220000 },
            referenceSqlTemplate:
              "SELECT p.full_name AS patient_name, d.full_name AS doctor_name, dg.icd_code, v.fee_idr FROM visits v JOIN patients p ON p.id = v.patient_id JOIN doctors d ON d.id = v.doctor_id JOIN diagnoses dg ON dg.visit_id = v.id WHERE v.status = 'completed' AND dg.is_primary = 1 AND dg.severity = '{{TARGET_SEVERITY}}' AND v.fee_idr >= {{MIN_FEE}} ORDER BY v.fee_idr DESC, v.id ASC",
          },
          {
            params: { TARGET_SEVERITY: "moderate", MIN_FEE: 180000 },
            referenceSqlTemplate:
              "SELECT p.full_name AS patient_name, d.full_name AS doctor_name, dg.icd_code, v.fee_idr FROM visits v JOIN patients p ON p.id = v.patient_id JOIN doctors d ON d.id = v.doctor_id JOIN diagnoses dg ON dg.visit_id = v.id WHERE v.status = 'completed' AND dg.is_primary = 1 AND dg.severity = '{{TARGET_SEVERITY}}' AND v.fee_idr >= {{MIN_FEE}} ORDER BY v.fee_idr DESC, v.id ASC",
          },
          {
            params: { TARGET_SEVERITY: "severe", MIN_FEE: 250000 },
            referenceSqlTemplate:
              "SELECT p.full_name AS patient_name, d.full_name AS doctor_name, dg.icd_code, v.fee_idr FROM visits v JOIN patients p ON p.id = v.patient_id JOIN doctors d ON d.id = v.doctor_id JOIN diagnoses dg ON dg.visit_id = v.id WHERE v.status = 'completed' AND dg.is_primary = 1 AND dg.severity = '{{TARGET_SEVERITY}}' AND v.fee_idr >= {{MIN_FEE}} ORDER BY v.fee_idr DESC, v.id ASC",
          },
        ],
      },
    },

    // =========================================================================
    // STAGE 3: Live JS Web Logic Debugging + 45s Rapid Code Defense (2 x 20 = 40)
    // =========================================================================
    {
      stage: 3,
      orderIndex: 1,
      type: "js_debug_defense",
      title: "Visit Filter & Pagination Sanitizer",
      promptTemplate: [
        "Perbaiki fungsi pure-JS paginateVisits(visits, options) berikut agar:",
        "1) Tidak memutasi array visits asli dari pemanggil;",
        "2) Memfilter kunjungan dengan status === 'completed', optional department (jika diisi & non-empty), dan feeIdr >= minFee (inklusif, default minFee = 0);",
        "3) Mengurutkan hasil berdasarkan feeIdr DESC lalu id ASC;",
        "4) Melakukan paginasi aman (page < 1 dianggap 1, pageSize < 1 dianggap 10) dan mengembalikan { items, total, page, totalPages } (totalPages minimal 1 jika total === 0? Tidak: Math.ceil(total / safePageSize) yaitu 0 bila total === 0).",
      ].join(" "),
      codeTemplate: [
        "function paginateVisits(visits, options = {}) {",
        "  const department = typeof options.department === 'string' ? options.department.trim() : '';",
        "  const minFee = typeof options.minFee === 'number' ? options.minFee : 0;",
        "  const page = options.page || 1;",
        "  const pageSize = options.pageSize || 10;",
        "",
        "  // BUG 1: mutates input array & wrong fee comparison (> instead of >=)",
        "  const filtered = visits.filter((v) => {",
        "    if (v.status !== 'completed') return false;",
        "    if (department && v.department !== department) return false;",
        "    return v.feeIdr > minFee;",
        "  });",
        "",
        "  // BUG 2: missing tie-breaker on v.id ASC",
        "  const sorted = visits.sort((a, b) => b.feeIdr - a.feeIdr);",
        "",
        "  // BUG 3: wrong offset & un-clamped negative page/pageSize",
        "  const offset = page * pageSize;",
        "  return {",
        "    items: sorted.slice(offset, offset + pageSize),",
        "    total: filtered.length,",
        "    page,",
        "    totalPages: Math.ceil(filtered.length / pageSize),",
        "  };",
        "}",
      ].join("\n"),
      points: 20,
      isActive: true,
      config: {
        stage: 3,
        language: "javascript",
        entryFunctionName: "paginateVisits",
        debuggingPoints: 16,
        defensePoints: 4,
        sampleTests: [
          {
            label: "Filters inclusive minFee and returns page 1 cleanly",
            args: [
              [
                { id: 1, department: "Poli Umum", feeIdr: 100000, status: "completed" },
                { id: 2, department: "Poli Umum", feeIdr: 150000, status: "completed" },
                { id: 3, department: "Poli Umum", feeIdr: 200000, status: "cancelled" },
              ],
              { department: "Poli Umum", minFee: 100000, page: 1, pageSize: 1 },
            ],
            expected: {
              items: [{ id: 2, department: "Poli Umum", feeIdr: 150000, status: "completed" }],
              total: 2,
              page: 1,
              totalPages: 2,
            },
          },
          {
            label: "Clamps invalid page <= 0 to 1",
            args: [
              [{ id: 5, department: "Poli Anak", feeIdr: 180000, status: "completed" }],
              { page: -2, pageSize: 5 },
            ],
            expected: {
              items: [{ id: 5, department: "Poli Anak", feeIdr: 180000, status: "completed" }],
              total: 1,
              page: 1,
              totalPages: 1,
            },
          },
        ],
        defenseQuestion:
          "Pada paginateVisits, mengapa kita wajib mengurutkan array hasil filter (atau salinan [...filtered]) dan menggunakan offset = (safePage - 1) * safePageSize?",
        defenseOptions: [
          {
            id: "A",
            labelTemplate: "Karena Array.prototype.sort memutasi array asal secara in-place dan page 1 harus mulai dari indeks 0",
          },
          {
            id: "B",
            labelTemplate: "Karena Array.prototype.filter juga memutasi array asal secara in-place",
          },
          {
            id: "C",
            labelTemplate: "Agar JavaScript secara otomatis mengonversi offset negatif menjadi indeks terakhir",
          },
          {
            id: "D",
            labelTemplate: "Karena slice(offset) selalu membuang elemen pertama jika offset === 0",
          },
        ],
        variantPool: [
          {
            params: { SEED_FEE: 150000 },
            defenseAnswerOption: "A",
            hiddenTests: [
              {
                label: "Inclusive minFee boundary",
                args: [
                  [
                    { id: 10, department: "Poli Saraf", feeIdr: 150000, status: "completed" },
                    { id: 11, department: "Poli Saraf", feeIdr: 149999, status: "completed" },
                  ],
                  { minFee: 150000, page: 1, pageSize: 10 },
                ],
                expected: {
                  items: [{ id: 10, department: "Poli Saraf", feeIdr: 150000, status: "completed" }],
                  total: 1,
                  page: 1,
                  totalPages: 1,
                },
              },
              {
                label: "Tie-breaker id ASC when feeIdr equal",
                args: [
                  [
                    { id: 9, department: "Poli Umum", feeIdr: 120000, status: "completed" },
                    { id: 4, department: "Poli Umum", feeIdr: 120000, status: "completed" },
                  ],
                  { page: 1, pageSize: 2 },
                ],
                expected: {
                  items: [
                    { id: 4, department: "Poli Umum", feeIdr: 120000, status: "completed" },
                    { id: 9, department: "Poli Umum", feeIdr: 120000, status: "completed" },
                  ],
                  total: 2,
                  page: 1,
                  totalPages: 1,
                },
              },
              {
                label: "Page 2 slicing offset",
                args: [
                  [
                    { id: 1, department: "Poli Jantung", feeIdr: 300000, status: "completed" },
                    { id: 2, department: "Poli Jantung", feeIdr: 250000, status: "completed" },
                    { id: 3, department: "Poli Jantung", feeIdr: 200000, status: "completed" },
                  ],
                  { page: 2, pageSize: 2 },
                ],
                expected: {
                  items: [{ id: 3, department: "Poli Jantung", feeIdr: 200000, status: "completed" }],
                  total: 3,
                  page: 2,
                  totalPages: 2,
                },
              },
              {
                label: "Empty match returns 0 items and 0 totalPages",
                args: [
                  [{ id: 1, department: "Poli Umum", feeIdr: 90000, status: "cancelled" }],
                  { department: "Poli Umum", page: 1, pageSize: 5 },
                ],
                expected: {
                  items: [],
                  total: 0,
                  page: 1,
                  totalPages: 0,
                },
              },
            ],
          },
          {
            params: { SEED_FEE: 200000 },
            defenseAnswerOption: "A",
            hiddenTests: [
              {
                label: "Inclusive minFee boundary",
                args: [
                  [
                    { id: 21, department: "Poli Jantung", feeIdr: 200000, status: "completed" },
                    { id: 22, department: "Poli Jantung", feeIdr: 199000, status: "completed" },
                  ],
                  { minFee: 200000, page: 1, pageSize: 10 },
                ],
                expected: {
                  items: [{ id: 21, department: "Poli Jantung", feeIdr: 200000, status: "completed" }],
                  total: 1,
                  page: 1,
                  totalPages: 1,
                },
              },
              {
                label: "Tie-breaker id ASC when feeIdr equal",
                args: [
                  [
                    { id: 15, department: "Poli Anak", feeIdr: 185000, status: "completed" },
                    { id: 7, department: "Poli Anak", feeIdr: 185000, status: "completed" },
                  ],
                  { page: 1, pageSize: 2 },
                ],
                expected: {
                  items: [
                    { id: 7, department: "Poli Anak", feeIdr: 185000, status: "completed" },
                    { id: 15, department: "Poli Anak", feeIdr: 185000, status: "completed" },
                  ],
                  total: 2,
                  page: 1,
                  totalPages: 1,
                },
              },
              {
                label: "Invalid pageSize <= 0 falls back to 10",
                args: [
                  [
                    { id: 1, department: "Poli Umum", feeIdr: 100000, status: "completed" },
                    { id: 2, department: "Poli Umum", feeIdr: 120000, status: "completed" },
                  ],
                  { page: 1, pageSize: 0 },
                ],
                expected: {
                  items: [
                    { id: 2, department: "Poli Umum", feeIdr: 120000, status: "completed" },
                    { id: 1, department: "Poli Umum", feeIdr: 100000, status: "completed" },
                  ],
                  total: 2,
                  page: 1,
                  totalPages: 1,
                },
              },
              {
                label: "Empty match returns 0 items and 0 totalPages",
                args: [
                  [{ id: 3, department: "Poli Saraf", feeIdr: 250000, status: "no_show" }],
                  { page: 1, pageSize: 5 },
                ],
                expected: {
                  items: [],
                  total: 0,
                  page: 1,
                  totalPages: 0,
                },
              },
            ],
          },
        ],
      },
    },
    {
      stage: 3,
      orderIndex: 2,
      type: "js_debug_defense",
      title: "Triage Queue Priority Normalizer",
      promptTemplate: [
        "Perbaiki fungsi pure-JS normalizeTriageQueue(entries) berikut agar:",
        "1) Mengabaikan entri dengan patientId kosong/bukan string atau severityScore bukan angka valid >= 0 (catatan: severityScore === 0 adalah VALID!);",
        "2) Melakukan deduplikasi per patientId: pertahankan entri dengan severityScore tertinggi; jika seri, pertahankan arrivalMinute terkecil;",
        "3) Mengurutkan antrean berdasarkan severityScore DESC, lalu arrivalMinute ASC, lalu patientId ASC;",
        "4) Mengembalikan array objek baru { patientId, severityScore, arrivalMinute, priorityRank } dengan priorityRank mulai dari 1.",
      ].join(" "),
      codeTemplate: [
        "function normalizeTriageQueue(entries) {",
        "  const byPatient = new Map();",
        "  for (const item of entries) {",
        "    // BUG 1: falsy check drops valid severityScore === 0",
        "    if (!item || !item.patientId || !item.severityScore) continue;",
        "    // BUG 2: blindly overwrites higher-severity duplicate",
        "    byPatient.set(item.patientId, {",
        "      patientId: item.patientId,",
        "      severityScore: item.severityScore,",
        "      arrivalMinute: item.arrivalMinute ?? 0,",
        "    });",
        "  }",
        "",
        "  const list = Array.from(byPatient.values());",
        "  // BUG 3: missing numeric comparator & tie-breakers",
        "  list.sort();",
        "  return list.map((item, idx) => ({ ...item, priorityRank: idx + 1 }));",
        "}",
      ].join("\n"),
      points: 20,
      isActive: true,
      config: {
        stage: 3,
        language: "javascript",
        entryFunctionName: "normalizeTriageQueue",
        debuggingPoints: 16,
        defensePoints: 4,
        sampleTests: [
          {
            label: "Preserves severityScore 0 and orders descending",
            args: [
              [
                { patientId: "P-2", severityScore: 0, arrivalMinute: 5 },
                { patientId: "P-1", severityScore: 8, arrivalMinute: 10 },
              ],
            ],
            expected: [
              { patientId: "P-1", severityScore: 8, arrivalMinute: 10, priorityRank: 1 },
              { patientId: "P-2", severityScore: 0, arrivalMinute: 5, priorityRank: 2 },
            ],
          },
          {
            label: "Keeps highest severityScore on duplicate patientId",
            args: [
              [
                { patientId: "P-9", severityScore: 9, arrivalMinute: 4 },
                { patientId: "P-9", severityScore: 3, arrivalMinute: 12 },
              ],
            ],
            expected: [
              { patientId: "P-9", severityScore: 9, arrivalMinute: 4, priorityRank: 1 },
            ],
          },
        ],
        defenseQuestion:
          "Pada normalizeTriageQueue, mengapa kondisi `if (!item.severityScore)` menyebabkan bug data klinis yang serius?",
        defenseOptions: [
          {
            id: "A",
            labelTemplate: "Karena angka 0 bersifat falsy di JavaScript sehingga pasien valid dengan skor 0 ikut terbuang",
          },
          {
            id: "B",
            labelTemplate: "Karena operator ! hanya bekerja untuk tipe boolean dan melempar TypeError untuk number",
          },
          {
            id: "C",
            labelTemplate: "Karena Map.set menolak nilai numerik 0 sebagai value properti objek",
          },
          {
            id: "D",
            labelTemplate: "Karena Array.sort mengonversi angka 0 menjadi undefined",
          },
        ],
        variantPool: [
          {
            params: { MIN_VALID: 0 },
            defenseAnswerOption: "A",
            hiddenTests: [
              {
                label: "Numeric sort instead of lexicographic (10 > 2)",
                args: [
                  [
                    { patientId: "P-A", severityScore: 2, arrivalMinute: 1 },
                    { patientId: "P-B", severityScore: 10, arrivalMinute: 5 },
                  ],
                ],
                expected: [
                  { patientId: "P-B", severityScore: 10, arrivalMinute: 5, priorityRank: 1 },
                  { patientId: "P-A", severityScore: 2, arrivalMinute: 1, priorityRank: 2 },
                ],
              },
              {
                label: "Rejects negative or NaN severityScore and empty patientId",
                args: [
                  [
                    { patientId: "", severityScore: 5, arrivalMinute: 1 },
                    { patientId: "P-NEG", severityScore: -1, arrivalMinute: 2 },
                    { patientId: "P-OK", severityScore: 0, arrivalMinute: 3 },
                  ],
                ],
                expected: [
                  { patientId: "P-OK", severityScore: 0, arrivalMinute: 3, priorityRank: 1 },
                ],
              },
              {
                label: "Duplicate patientId ties break on earliest arrivalMinute",
                args: [
                  [
                    { patientId: "P-DUP", severityScore: 6, arrivalMinute: 20 },
                    { patientId: "P-DUP", severityScore: 6, arrivalMinute: 8 },
                  ],
                ],
                expected: [
                  { patientId: "P-DUP", severityScore: 6, arrivalMinute: 8, priorityRank: 1 },
                ],
              },
              {
                label: "Tie-breaker arrivalMinute ASC then patientId ASC",
                args: [
                  [
                    { patientId: "P-Z", severityScore: 5, arrivalMinute: 10 },
                    { patientId: "P-A", severityScore: 5, arrivalMinute: 10 },
                    { patientId: "P-M", severityScore: 5, arrivalMinute: 4 },
                  ],
                ],
                expected: [
                  { patientId: "P-M", severityScore: 5, arrivalMinute: 4, priorityRank: 1 },
                  { patientId: "P-A", severityScore: 5, arrivalMinute: 10, priorityRank: 2 },
                  { patientId: "P-Z", severityScore: 5, arrivalMinute: 10, priorityRank: 3 },
                ],
              },
            ],
          },
          {
            params: { MIN_VALID: 0 },
            defenseAnswerOption: "A",
            hiddenTests: [
              {
                label: "Numeric sort instead of lexicographic (12 > 3)",
                args: [
                  [
                    { patientId: "P-1", severityScore: 3, arrivalMinute: 1 },
                    { patientId: "P-2", severityScore: 12, arrivalMinute: 9 },
                  ],
                ],
                expected: [
                  { patientId: "P-2", severityScore: 12, arrivalMinute: 9, priorityRank: 1 },
                  { patientId: "P-1", severityScore: 3, arrivalMinute: 1, priorityRank: 2 },
                ],
              },
              {
                label: "Keeps zero-score valid and drops negative score",
                args: [
                  [
                    { patientId: "P-ZERO", severityScore: 0, arrivalMinute: 7 },
                    { patientId: "P-BAD", severityScore: -3, arrivalMinute: 1 },
                  ],
                ],
                expected: [
                  { patientId: "P-ZERO", severityScore: 0, arrivalMinute: 7, priorityRank: 1 },
                ],
              },
              {
                label: "Duplicate keeps higher severity even when seen first",
                args: [
                  [
                    { patientId: "P-X", severityScore: 9, arrivalMinute: 15 },
                    { patientId: "P-X", severityScore: 4, arrivalMinute: 2 },
                  ],
                ],
                expected: [
                  { patientId: "P-X", severityScore: 9, arrivalMinute: 15, priorityRank: 1 },
                ],
              },
              {
                label: "Deterministic tie-break order",
                args: [
                  [
                    { patientId: "P-C", severityScore: 7, arrivalMinute: 12 },
                    { patientId: "P-B", severityScore: 7, arrivalMinute: 12 },
                    { patientId: "P-A", severityScore: 7, arrivalMinute: 5 },
                  ],
                ],
                expected: [
                  { patientId: "P-A", severityScore: 7, arrivalMinute: 5, priorityRank: 1 },
                  { patientId: "P-B", severityScore: 7, arrivalMinute: 12, priorityRank: 2 },
                  { patientId: "P-C", severityScore: 7, arrivalMinute: 12, priorityRank: 3 },
                ],
              },
            ],
          },
        ],
      },
    },
  ];
}
