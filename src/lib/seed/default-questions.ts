import { getInternKnowledgeQuestions } from "./knowledge-questions";

export type QuestionLanguage = "javascript" | "php" | "html-css" | "sql" | "general";
export type QuestionType =
  | "knowledge_mc"
  | "mc_bug_spot"
  | "sql_query"
  | "js_debug_defense";
export type ChoiceId = "A" | "B" | "C" | "D" | "E" | "F";
export const ALL_CHOICE_IDS: readonly ChoiceId[] = ["A", "B", "C", "D", "E", "F"];

export function isChoiceId(value: unknown): value is ChoiceId {
  return (
    value === "A" ||
    value === "B" ||
    value === "C" ||
    value === "D" ||
    value === "E" ||
    value === "F"
  );
}

export type QuestionBankPresetId =
  | "intern_4stage_rs_v3"
  | "intern_fullstack_ai_v2"
  | "legacy_clinic_v1";
export const DEFAULT_QUESTION_BANK_PRESET: QuestionBankPresetId =
  "intern_4stage_rs_v3";

export interface QuestionBankPresetMeta {
  id: QuestionBankPresetId;
  questionCount: number;
  optionCount: number;
  defaultKnowledgeDurationSeconds: number;
  defaultDurationSeconds: number;
  labelId: string;
  labelEn: string;
  summaryId: string;
  summaryEn: string;
}

export const QUESTION_BANK_PRESETS: readonly QuestionBankPresetMeta[] = [
  {
    id: "intern_4stage_rs_v3",
    questionCount: 32,
    optionCount: 6,
    defaultKnowledgeDurationSeconds: 600,
    defaultDurationSeconds: 1500,
    labelId:
      "Seleksi Magang 4 Babak — Wawasan Kerja & IT RS + Fullstack AI (32 Soal · 10m + 25m — Default)",
    labelEn:
      "4-Stage Intern Screening — Workplace & Hospital IT + Fullstack AI (32 Q · 10m + 25m — Default)",
    summaryId:
      "Babak 1: 20 Wawasan Kerja & RME/UU PDP (Skor Wawasan 100p) · Babak 2–4: 12 Teknis Fullstack, SQL, Debug AI (Skor Teknis 100p)",
    summaryEn:
      "Stage 1: 20 Workplace & Hospital PDP (100p) · Stages 2–4: 12 Technical Fullstack, SQL, AI Debug (100p)",
  },
  {
    id: "intern_fullstack_ai_v2",
    questionCount: 12,
    optionCount: 6,
    defaultKnowledgeDurationSeconds: 0,
    defaultDurationSeconds: 1500,
    labelId:
      "Bank Soal Magang Fullstack & AI 3 Babak (12 Soal · 6 Opsi A–F · 25 Menit)",
    labelEn:
      "3-Stage Intern Fullstack & AI Question Bank (12 Questions · 6 Options A–F · 25m)",
    summaryId: "7 PG Kanvas (35p) · 3 SQL Klinik (30p) · 2 Debug AI + Defense (35p)",
    summaryEn: "7 Canvas MC (35p) · 3 Clinic SQL (30p) · 2 AI Debug + Defense (35p)",
  },
  {
    id: "legacy_clinic_v1",
    questionCount: 9,
    optionCount: 4,
    defaultKnowledgeDurationSeconds: 0,
    defaultDurationSeconds: 900,
    labelId: "Bank Soal Klinik Lama 3 Babak (9 Soal · 4 Opsi A–D · 15 Menit)",
    labelEn: "Legacy 3-Stage Clinic Bank (9 Questions · 4 Options A–D · 15m)",
    summaryId: "5 PG Kanvas (25p) · 2 SQL Klinik (35p) · 2 Debug JS + Defense (40p)",
    summaryEn: "5 Canvas MC (25p) · 2 Clinic SQL (35p) · 2 JS Debug + Defense (40p)",
  },
];

export interface QuestionOptionTemplate {
  id: ChoiceId;
  labelTemplate: string;
}

export interface Stage1Variant {
  params: Record<string, string | number>;
  answerOption: ChoiceId;
}

export interface Stage0QuestionConfig {
  stage: 0;
  language: "general";
  pillar?: string;
  options: QuestionOptionTemplate[];
  variantPool: Stage1Variant[];
  defenseQuestion?: never;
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
  | Stage0QuestionConfig
  | Stage1QuestionConfig
  | Stage2QuestionConfig
  | Stage3QuestionConfig;

export interface SeedQuestionInput {
  stage: 0 | 1 | 2 | 3;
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
 * Legacy 9-question (100-point, 4-option A-D) bank preserved as an optional preset:
 * - Stage 1: 5 questions x 5 pts = 25 pts
 * - Stage 2: 2 SQL queries x 17.5 pts = 35 pts
 * - Stage 3: 2 JS debugging + 45s Defense x 20 pts = 40 pts
 */
export function getLegacyClinicBatchQuestions(): SeedQuestionInput[] {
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

/**
 * Default 12-question (100-point, 6-option A-F) question bank tailored for IT Programmer Intern
 * candidates covering Web Fullstack fundamentals and Vibe Coding / AI Code Review:
 * - Stage 1: 7 Canvas MC questions x 5 pts = 35 pts (6 options A-F)
 * - Stage 2: 3 Clinic SQL queries x 10 pts = 30 pts
 * - Stage 3: 2 JS debugging + 45s Rapid Code Defense (6 options A-F) x 17.5 pts = 35 pts
 */
export function getInternFullstackAiQuestions(): SeedQuestionInput[] {
  return [
    // =========================================================================
    // STAGE 1: Web Fullstack + Vibe Coding / AI Code Review (7 x 5 pts = 35 pts)
    // =========================================================================
    {
      stage: 1,
      orderIndex: 1,
      type: "mc_bug_spot",
      title: "Audit Kode AI: Celah SQL Injection pada Pencarian Pasien",
      promptTemplate:
        "Sebuah AI assistant menghasilkan endpoint PHP di atas untuk mencari data pasien melalui parameter GET '{{PARAM}}'. Apa risiko keamanan paling kritis pada kode tersebut dan perbaikan yang benar?",
      codeTemplate: [
        "<?php",
        "$keyword = $_GET['{{PARAM}}'] ?? '';",
        "$sql = \"SELECT mrn, full_name FROM patients WHERE full_name LIKE '%\" . $keyword . \"%'\";",
        "$rows = $pdo->query($sql)->fetchAll();",
        "echo json_encode($rows);",
      ].join("\n"),
      points: 5,
      isActive: true,
      config: {
        stage: 1,
        language: "php",
        options: [
          {
            id: "A",
            labelTemplate:
              "Rentan SQL Injection karena input '{{PARAM}}' digabung langsung ke string SQL; perbaiki dengan prepared statement ($pdo->prepare + parameter binding)",
          },
          {
            id: "B",
            labelTemplate:
              "Rentan Cross-Site Request Forgery (CSRF) karena menggunakan $_GET; cukup ganti menjadi $_POST",
          },
          {
            id: "C",
            labelTemplate:
              "Rentan memory leak karena fetchAll() tidak memanggil $pdo->close(); cukup tambahkan unset($pdo)",
          },
          {
            id: "D",
            labelTemplate:
              "Aman dari SQL Injection selama json_encode() dipanggil sebelum echo",
          },
          {
            id: "E",
            labelTemplate:
              "Bug hanya muncul jika kolom full_name bernilai NULL; ubah LIKE menjadi operator =",
          },
          {
            id: "F",
            labelTemplate:
              "Cukup tambahkan htmlspecialchars($keyword) sebelum query agar aman dari manipulasi SQL",
          },
        ],
        variantPool: [
          { params: { PARAM: "q" }, answerOption: "A" },
          { params: { PARAM: "nama" }, answerOption: "A" },
          { params: { PARAM: "search" }, answerOption: "A" },
        ],
      },
    },
    {
      stage: 1,
      orderIndex: 2,
      type: "mc_bug_spot",
      title: "Vibe Coding & Keamanan Frontend: Kebocoran API Key AI",
      promptTemplate:
        "Saat melakukan vibe coding aplikasi Next.js, AI menaruh kode pemanggilan API pihak ketiga di komponen Client dengan variabel '{{ENV_KEY}}'. Mengapa praktik ini berbahaya dan bagaimana memperbaikinya?",
      codeTemplate: [
        '"use client";',
        "export async function generateSummary(text) {",
        "  const apiKey = process.env.{{ENV_KEY}};",
        "  const res = await fetch('https://api.provider-ai.test/v1/chat', {",
        "    method: 'POST',",
        "    headers: { Authorization: `Bearer ${apiKey}` },",
        "    body: JSON.stringify({ prompt: text }),",
        "  });",
        "  return res.json();",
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
            labelTemplate:
              "Variabel berawalan NEXT_PUBLIC_ ikut dibundel ke browser sehingga API key dapat dicuri siapa saja; pindahkan panggilan API ke backend Route Handler menggunakan env server",
          },
          {
            id: "B",
            labelTemplate:
              "Kode sudah aman karena .env tidak pernah terbaca di JavaScript sisi klien",
          },
          {
            id: "C",
            labelTemplate:
              "Berbahaya hanya jika memakai template literal; ganti `Bearer ${apiKey}` menjadi konkatenasi string '+'",
          },
          {
            id: "D",
            labelTemplate:
              "Cukup encoding apiKey dengan btoa() di client agar tidak terlihat di Network tab",
          },
          {
            id: "E",
            labelTemplate:
              "Ganti method POST menjadi GET agar header Authorization tidak dikirim lewat body",
          },
          {
            id: "F",
            labelTemplate:
              "Simpan API key tersebut di localStorage browser pada saat login pertama",
          },
        ],
        variantPool: [
          { params: { ENV_KEY: "NEXT_PUBLIC_AI_API_KEY" }, answerOption: "A" },
          { params: { ENV_KEY: "NEXT_PUBLIC_OPENAI_KEY" }, answerOption: "A" },
          { params: { ENV_KEY: "NEXT_PUBLIC_GEMINI_KEY" }, answerOption: "A" },
        ],
      },
    },
    {
      stage: 1,
      orderIndex: 3,
      type: "mc_bug_spot",
      title: "Bug Halus Hasil AI: fetch() Tidak Mengecek Status HTTP",
      promptTemplate:
        "Fungsi simpan data di atas dihasilkan oleh AI. Jika server API '/api/{{ENDPOINT}}' mengembalikan HTTP {{STATUS}} dengan JSON { error: 'Validasi gagal' }, apa yang sebenarnya terjadi di UI?",
      codeTemplate: [
        "async function saveRecord(payload) {",
        "  try {",
        "    const res = await fetch('/api/{{ENDPOINT}}', {",
        "      method: 'POST',",
        "      body: JSON.stringify(payload),",
        "    });",
        "    const data = await res.json();",
        "    showToast('Data berhasil disimpan');",
        "    return data;",
        "  } catch (err) {",
        "    showError('Gagal menyimpan data');",
        "  }",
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
            labelTemplate:
              "Blok catch tidak terpanggil karena fetch() hanya reject pada network failure, sehingga showToast('Data berhasil disimpan') tetap muncul meski HTTP {{STATUS}}; wajib cek if (!res.ok)",
          },
          {
            id: "B",
            labelTemplate:
              "fetch() otomatis melempar Error pada status HTTP >= 400 sehingga catch langsung menampilkan 'Gagal menyimpan data'",
          },
          {
            id: "C",
            labelTemplate:
              "res.json() otomatis mengembalikan null jika status HTTP {{STATUS}}",
          },
          {
            id: "D",
            labelTemplate:
              "await fetch() mengulang request sebanyak 3 kali secara otomatis sebelum gagal",
          },
          {
            id: "E",
            labelTemplate:
              "Server otomatis menukar method POST menjadi PUT ketika status {{STATUS}} terjadi",
          },
          {
            id: "F",
            labelTemplate:
              "Error berasal dari JSON.stringify karena objek payload harus dikirim sebagai FormData",
          },
        ],
        variantPool: [
          { params: { ENDPOINT: "patients", STATUS: 400 }, answerOption: "A" },
          { params: { ENDPOINT: "visits", STATUS: 422 }, answerOption: "A" },
          { params: { ENDPOINT: "users", STATUS: 500 }, answerOption: "A" },
        ],
      },
    },
    {
      stage: 1,
      orderIndex: 4,
      type: "mc_bug_spot",
      title: "Bug Perbandingan Longgar PHP pada Indeks 0 (strpos)",
      promptTemplate:
        "Kode PHP di atas memeriksa apakah URL path diawali '{{KEYWORD}}'. Ketika $path bernilai '{{KEYWORD}}/dashboard', mengapa hasilnya justru salah?",
      codeTemplate: [
        "<?php",
        "$path = '{{KEYWORD}}/dashboard';",
        "$pos = strpos($path, '{{KEYWORD}}');",
        "if ($pos == false) {",
        "    echo 'BLOCKED';",
        "} else {",
        "    echo 'ALLOWED';",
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
            labelTemplate:
              "Mencetak 'ALLOWED' karena posisi substring ditemukan pada indeks 1",
          },
          {
            id: "B",
            labelTemplate:
              "Mencetak 'BLOCKED' karena strpos mengembalikan 0 dan perbandingan longgar (0 == false) bernilai true; gunakan === false atau str_starts_with()",
          },
          {
            id: "C",
            labelTemplate:
              "Terjadi TypeError karena strpos hanya menerima huruf tanpa tanda slash '/'",
          },
          {
            id: "D",
            labelTemplate:
              "strpos mengembalikan boolean true sehingga blok else yang dijalankan",
          },
          {
            id: "E",
            labelTemplate:
              "Mencetak 'BLOCKED' karena variabel $path harus di-trim() terlebih dahulu",
          },
          {
            id: "F",
            labelTemplate:
              "Perbaikan yang benar adalah mengganti == false menjadi != 0",
          },
        ],
        variantPool: [
          { params: { KEYWORD: "/admin" }, answerOption: "B" },
          { params: { KEYWORD: "/api" }, answerOption: "B" },
          { params: { KEYWORD: "/portal" }, answerOption: "B" },
        ],
      },
    },
    {
      stage: 1,
      orderIndex: 5,
      type: "mc_bug_spot",
      title: "Overflow Input Form: box-sizing content-box vs border-box",
      promptTemplate:
        "Pada form di dalam kartu selebar {{WIDTH}}px, elemen <input class=\"field\"> melebar keluar melebihi batas kanan kartu. Apa penyebab dan solusi CSS paling tepat?",
      codeTemplate: [
        "<style>",
        "  .card { width: {{WIDTH}}px; padding: 16px; }",
        "  .field {",
        "    box-sizing: content-box;",
        "    width: 100%;",
        "    padding: 12px;",
        "    border: 2px solid #334155;",
        "  }",
        "</style>",
      ].join("\n"),
      points: 5,
      isActive: true,
      config: {
        stage: 1,
        language: "html-css",
        options: [
          {
            id: "A",
            labelTemplate:
              "Pada content-box, padding (24px) dan border (4px) ditambahkan di luar width: 100%; ubah menjadi box-sizing: border-box",
          },
          {
            id: "B",
            labelTemplate:
              "Atribut width: 100% harus diubah menjadi width: 100vw agar pas di dalam kartu",
          },
          {
            id: "C",
            labelTemplate:
              "Tambahkan position: absolute pada .field agar ukurannya mengikuti .card",
          },
          {
            id: "D",
            labelTemplate:
              "Border tidak pernah memengaruhi lebar elemen, masalah hanya berasal dari font-size",
          },
          {
            id: "E",
            labelTemplate:
              "Ubah display: block pada .card menjadi display: inline",
          },
          {
            id: "F",
            labelTemplate:
              "Hapus unit px pada padding .card agar browser menghitung ulang persentase",
          },
        ],
        variantPool: [
          { params: { WIDTH: 320 }, answerOption: "A" },
          { params: { WIDTH: 400 }, answerOption: "A" },
          { params: { WIDTH: 480 }, answerOption: "A" },
        ],
      },
    },
    {
      stage: 1,
      orderIndex: 6,
      type: "mc_bug_spot",
      title: "Etika & Keamanan Vibe Coding: Data Sensitif & Verifikasi Output AI",
      promptTemplate:
        "Seorang programmer magang mendapat tugas memperbaiki bug pada modul yang memproses {{CONTEXT}}. Bagaimana alur kerja AI / vibe coding yang paling aman dan profesional?",
      codeTemplate: [
        "// Skenario Alur Kerja Magang:",
        "// Target modul : {{CONTEXT}}",
        "// Alat bantu   : AI Coding Assistant publik",
        "// Pertanyaan   : Langkah mana yang wajib diterapkan sebelum commit?",
      ].join("\n"),
      points: 5,
      isActive: true,
      config: {
        stage: 1,
        language: "javascript",
        options: [
          {
            id: "A",
            labelTemplate:
              "Gunakan data dummy/anonim saat menyusun prompt AI, review manual logika & keamanannya (auth, validasi, edge case), lalu jalankan test sebelum commit",
          },
          {
            id: "B",
            labelTemplate:
              "Salin langsung potongan {{CONTEXT}} dan file .env produksi ke prompt AI agar AI memberi solusi paling akurat",
          },
          {
            id: "C",
            labelTemplate:
              "Jika kode hasil AI tidak menampilkan error merah di editor, langsung push ke branch main tanpa test",
          },
          {
            id: "D",
            labelTemplate:
              "Pasang semua paket npm yang disarankan AI tanpa memeriksa versi, kompatibilitas, maupun npm audit",
          },
          {
            id: "E",
            labelTemplate:
              "Nonaktifkan TypeScript strict dan ESLint agar kode generasi AI lebih cepat lolos build",
          },
          {
            id: "F",
            labelTemplate:
              "Biarkan AI menulis ulang skema database produksi secara otomatis setiap kali ada error kecil",
          },
        ],
        variantPool: [
          { params: { CONTEXT: "data pasien produksi" }, answerOption: "A" },
          { params: { CONTEXT: "log transaksi billing" }, answerOption: "A" },
          { params: { CONTEXT: "rekam medis kunjungan" }, answerOption: "A" },
        ],
      },
    },
    {
      stage: 1,
      orderIndex: 7,
      type: "mc_bug_spot",
      title: "Bug Konversi Input Form Hasil AI: Penggabungan String pada Penjumlahan",
      promptTemplate:
        "Sebuah komponen form mengambil biaya tindakan dari elemen <input value=\"{{HARGA}}\"> lalu menambahkannya dengan biaya admin {{ADMIN}}. Nilai apa yang tercetak dan bagaimana cara memperbaikinya?",
      codeTemplate: [
        "const inputBiaya = '{{HARGA}}'; // berasal dari e.target.value",
        "const biayaAdmin = {{ADMIN}};",
        "const totalTagihan = inputBiaya + biayaAdmin;",
        "console.log(totalTagihan);",
      ].join("\n"),
      points: 5,
      isActive: true,
      config: {
        stage: 1,
        language: "javascript",
        options: [
          {
            id: "A",
            labelTemplate:
              "Mencetak angka {{SUM}} karena JavaScript otomatis mengubah string numerik pada operator '+'",
          },
          {
            id: "B",
            labelTemplate:
              "Terjadi TypeError karena string tidak bisa dioperasikan dengan number",
          },
          {
            id: "C",
            labelTemplate:
              "Mencetak string '{{CONCAT}}' karena '+' menggabungkan string; konversi input dengan Number(inputBiaya) dan validasi Number.isFinite()",
          },
          {
            id: "D",
            labelTemplate:
              "Mencetak NaN karena e.target.value perlu diubah dengan JSON.stringify terlebih dahulu",
          },
          {
            id: "E",
            labelTemplate:
              "Perbaikan cukup mengubah biayaAdmin menjadi string '{{ADMIN}}' agar tipe keduanya sama",
          },
          {
            id: "F",
            labelTemplate:
              "Mencetak {{ADMIN}} karena inputBiaya diabaikan jika bertipe string",
          },
        ],
        variantPool: [
          {
            params: {
              HARGA: "150000",
              ADMIN: 15000,
              CONCAT: "15000015000",
              SUM: 165000,
            },
            answerOption: "C",
          },
          {
            params: {
              HARGA: "200000",
              ADMIN: 25000,
              CONCAT: "20000025000",
              SUM: 225000,
            },
            answerOption: "C",
          },
          {
            params: {
              HARGA: "120000",
              ADMIN: 10000,
              CONCAT: "12000010000",
              SUM: 130000,
            },
            answerOption: "C",
          },
        ],
      },
    },

    // =========================================================================
    // STAGE 2: Live SQL Praktis pada Dataset Klinik (3 x 10 pts = 30 pts)
    // =========================================================================
    {
      stage: 2,
      orderIndex: 1,
      type: "sql_query",
      title: "Filter Daftar Pasien Berdasarkan Kota & Tahun Lahir",
      promptTemplate: [
        "Tulis satu query SQL (SELECT) untuk menampilkan daftar pasien dari kota '{{CITY}}' yang lahir pada atau setelah tahun {{MIN_YEAR}} (birth_year >= {{MIN_YEAR}}).",
        "Tampilkan tepat 3 kolom: mrn, full_name, birth_year.",
        "Urutkan berdasarkan birth_year DESC, lalu full_name ASC.",
      ].join(" "),
      codeTemplate: [
        "-- Tulis query SELECT Anda di bawah ini",
        "SELECT",
        "  mrn,",
        "  full_name,",
        "  birth_year",
        "FROM patients",
        "-- Lengkapi filter WHERE dan pengurutan ORDER BY",
      ].join("\n"),
      points: 10,
      isActive: true,
      config: {
        stage: 2,
        language: "sql",
        datasetSchemaSql: CLINIC_DATASET_SQL,
        schemaSummary: CLINIC_SCHEMA_SUMMARY,
        expectedColumns: ["mrn", "full_name", "birth_year"],
        orderMatters: true,
        variantPool: [
          {
            params: { CITY: "Cirebon", MIN_YEAR: 1995 },
            referenceSqlTemplate:
              "SELECT mrn, full_name, birth_year FROM patients WHERE city = '{{CITY}}' AND birth_year >= {{MIN_YEAR}} ORDER BY birth_year DESC, full_name ASC",
          },
          {
            params: { CITY: "Bandung", MIN_YEAR: 1980 },
            referenceSqlTemplate:
              "SELECT mrn, full_name, birth_year FROM patients WHERE city = '{{CITY}}' AND birth_year >= {{MIN_YEAR}} ORDER BY birth_year DESC, full_name ASC",
          },
          {
            params: { CITY: "Cirebon", MIN_YEAR: 1990 },
            referenceSqlTemplate:
              "SELECT mrn, full_name, birth_year FROM patients WHERE city = '{{CITY}}' AND birth_year >= {{MIN_YEAR}} ORDER BY birth_year DESC, full_name ASC",
          },
        ],
      },
    },
    {
      stage: 2,
      orderIndex: 2,
      type: "sql_query",
      title: "Rekap Kunjungan Selesai & Total Biaya per Poli",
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
      points: 10,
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
      orderIndex: 3,
      type: "sql_query",
      title: "Laporan Kunjungan Selesai dengan Diagnosis Utama",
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
      points: 10,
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
    // STAGE 3: Debug Kode Hasil AI + 45s Rapid Code Defense (2 x 17.5 = 35 pts)
    // =========================================================================
    {
      stage: 3,
      orderIndex: 1,
      type: "js_debug_defense",
      title: "Perbaikan Kalkulator Tagihan & Diskon Hasil Vibe Coding",
      promptTemplate: [
        "Fungsi calculateCartTotal(items, discountPercent = 0) berikut ditulis cepat oleh AI dan memiliki beberapa bug logika.",
        "Perbaiki fungsi tersebut agar:",
        "1) Hanya menghitung item valid: price adalah angka finite >= 0 (catatan: item gratis dengan price === 0 tetap VALID dan dihitung dalam validItems!) serta qty adalah angka finite > 0;",
        "2) Menghitung subtotal dari penjumlahan (item.price * item.qty) seluruh item valid;",
        "3) Menjaga discountPercent selalu aman di rentang 0..100 (jika bukan angka finite, anggap 0; jika < 0 anggap 0; jika > 100 anggap 100);",
        "4) Mengembalikan objek { subtotal, discountAmount, total, validItems } dengan discountAmount = Math.round(subtotal * (safeDiscount / 100)) dan total = subtotal - discountAmount.",
      ].join(" "),
      codeTemplate: [
        "function calculateCartTotal(items, discountPercent = 0) {",
        "  let subtotal = 0;",
        "  let validItems = 0;",
        "",
        "  for (const item of items) {",
        "    // BUG 1: falsy check membuang item gratis (price === 0) & meloloskan nilai negatif/string",
        "    if (!item || !item.price || !item.qty) continue;",
        "    // BUG 2: lupa mengalikan item.price dengan item.qty",
        "    subtotal += item.price;",
        "    validItems += 1;",
        "  }",
        "",
        "  // BUG 3: discountPercent tidak divalidasi/dibatasi di rentang 0..100",
        "  const discountAmount = Math.round(subtotal * (discountPercent / 100));",
        "  return {",
        "    subtotal,",
        "    discountAmount,",
        "    total: subtotal - discountAmount,",
        "    validItems,",
        "  };",
        "}",
      ].join("\n"),
      points: 17.5,
      isActive: true,
      config: {
        stage: 3,
        language: "javascript",
        entryFunctionName: "calculateCartTotal",
        debuggingPoints: 12.5,
        defensePoints: 5,
        sampleTests: [
          {
            label: "Menghitung price * qty, menjaga item gratis (0), dan mengabaikan harga negatif",
            args: [
              [
                { name: "Masker", price: 15000, qty: 2 },
                { name: "Kartu Antrean", price: 0, qty: 1 },
                { name: "Item Error", price: -5000, qty: 1 },
              ],
              10,
            ],
            expected: {
              subtotal: 30000,
              discountAmount: 3000,
              total: 27000,
              validItems: 2,
            },
          },
          {
            label: "Membatasi diskon > 100 agar total tidak pernah negatif",
            args: [[{ name: "Modul Web", price: 50000, qty: 2 }], 150],
            expected: {
              subtotal: 100000,
              discountAmount: 100000,
              total: 0,
              validItems: 1,
            },
          },
        ],
        defenseQuestion:
          "Pada calculateCartTotal, mengapa pemeriksaan `if (!item.price)` dan tidak membatasi `discountPercent` ke rentang 0..100 berbahaya di aplikasi kasir/billing?",
        defenseOptions: [
          {
            id: "A",
            labelTemplate:
              "Karena angka 0 bersifat falsy sehingga item gratis terbuang, nilai negatif tetap lolos menjadi angka truthy, dan diskon di luar 0..100 membuat total tagihan negatif atau membengkak",
          },
          {
            id: "B",
            labelTemplate:
              "Karena operator ! di JavaScript mengubah angka 0 menjadi nilai string '0'",
          },
          {
            id: "C",
            labelTemplate:
              "Karena Math.round hanya bisa menerima angka diskon kelipatan 10",
          },
          {
            id: "D",
            labelTemplate:
              "Karena loop for..of secara otomatis melompati properti objek bernilai 0",
          },
          {
            id: "E",
            labelTemplate:
              "Karena subtotal selalu berubah menjadi array jika ada dua item atau lebih",
          },
          {
            id: "F",
            labelTemplate:
              "Karena parameter default discountPercent = 0 memaksa nilai diskon selalu tetap 0",
          },
        ],
        variantPool: [
          {
            params: { DEFAULT_DISCOUNT: 10 },
            defenseAnswerOption: "A",
            hiddenTests: [
              {
                label: "Ignores negative and string prices while keeping price 0 items",
                args: [
                  [
                    { price: 0, qty: 3 },
                    { price: 20000, qty: 2 },
                    { price: -100, qty: 2 },
                    { price: "invalid", qty: 1 },
                  ],
                  0,
                ],
                expected: {
                  subtotal: 40000,
                  discountAmount: 0,
                  total: 40000,
                  validItems: 2,
                },
              },
              {
                label: "Rejects qty <= 0 items cleanly",
                args: [
                  [
                    { price: 10000, qty: 0 },
                    { price: 10000, qty: -2 },
                    { price: 25000, qty: 2 },
                  ],
                  10,
                ],
                expected: {
                  subtotal: 50000,
                  discountAmount: 5000,
                  total: 45000,
                  validItems: 1,
                },
              },
              {
                label: "Clamps negative discountPercent to 0",
                args: [[{ price: 40000, qty: 1 }], -25],
                expected: {
                  subtotal: 40000,
                  discountAmount: 0,
                  total: 40000,
                  validItems: 1,
                },
              },
              {
                label: "Empty items array returns zero totals",
                args: [[], 20],
                expected: {
                  subtotal: 0,
                  discountAmount: 0,
                  total: 0,
                  validItems: 0,
                },
              },
            ],
          },
          {
            params: { DEFAULT_DISCOUNT: 20 },
            defenseAnswerOption: "A",
            hiddenTests: [
              {
                label: "Keeps free item price 0 and multiplies qty",
                args: [
                  [
                    { price: 0, qty: 1 },
                    { price: 12000, qty: 3 },
                    { price: null, qty: 2 },
                  ],
                  0,
                ],
                expected: {
                  subtotal: 36000,
                  discountAmount: 0,
                  total: 36000,
                  validItems: 2,
                },
              },
              {
                label: "Clamps discount > 100 to 100",
                args: [[{ price: 75000, qty: 2 }], 250],
                expected: {
                  subtotal: 150000,
                  discountAmount: 150000,
                  total: 0,
                  validItems: 1,
                },
              },
              {
                label: "Handles non-numeric discountPercent safely as 0",
                args: [[{ price: 50000, qty: 1 }], "abc"],
                expected: {
                  subtotal: 50000,
                  discountAmount: 0,
                  total: 50000,
                  validItems: 1,
                },
              },
              {
                label: "Applies valid 25% discount cleanly",
                args: [
                  [
                    { price: 20000, qty: 2 },
                    { price: 10000, qty: 1 },
                  ],
                  25,
                ],
                expected: {
                  subtotal: 50000,
                  discountAmount: 12500,
                  total: 37500,
                  validItems: 2,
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
      title: "Perbaikan Filter & Pemeringkatan Kandidat Magang",
      promptTemplate: [
        "Perbaiki fungsi pure-JS filterAndRankApplicants(applicants, options = {}) berikut agar:",
        "1) Tidak memutasi array applicants asli dari pemanggil;",
        "2) Mengabaikan peserta yang disqualified === true atau score bukan angka finite >= 0, menyertakan peserta dengan score >= minScore (inklusif, default 0), dan mendukung filter opsional track (non-empty string setelah trim);",
        "3) Mengurutkan hasil berdasarkan score DESC, jika seri berdasarkan durationSec ASC (paling cepat di atas), lalu id ASC;",
        "4) Membatasi hasil sebanyak limit (jika limit bukan angka finite >= 1, gunakan default 10) dan mengembalikan array objek baru { id, name, track, score, durationSec, rank } dengan rank mulai dari 1.",
      ].join(" "),
      codeTemplate: [
        "function filterAndRankApplicants(applicants, options = {}) {",
        "  const minScore = typeof options.minScore === 'number' ? options.minScore : 0;",
        "  const track = typeof options.track === 'string' ? options.track.trim() : '';",
        "  const limit = options.limit || 10;",
        "",
        "  // BUG 1: lupa memfilter disqualified & memakai > (seharusnya >= minScore)",
        "  const eligible = applicants.filter((a) => {",
        "    if (!a || typeof a.score !== 'number') return false;",
        "    if (track && a.track !== track) return false;",
        "    return a.score > minScore;",
        "  });",
        "",
        "  // BUG 2: memutasi array applicants secara langsung dan lupa tie-breaker durationSec/id",
        "  const sorted = applicants.sort((a, b) => b.score - a.score);",
        "",
        "  // BUG 3: limit <= 0 tidak dinormalisasi ke 10 dan rank dimulai dari 0",
        "  return sorted.slice(0, limit).map((a, idx) => ({",
        "    id: a.id,",
        "    name: a.name,",
        "    track: a.track,",
        "    score: a.score,",
        "    durationSec: a.durationSec,",
        "    rank: idx,",
        "  }));",
        "}",
      ].join("\n"),
      points: 17.5,
      isActive: true,
      config: {
        stage: 3,
        language: "javascript",
        entryFunctionName: "filterAndRankApplicants",
        debuggingPoints: 12.5,
        defensePoints: 5,
        sampleTests: [
          {
            label: "Menyertakan nilai pas minScore, membuang disqualified, dan mengurutkan tie-break",
            args: [
              [
                { id: 2, name: "Budi", track: "Fullstack", score: 80, durationSec: 900, disqualified: false },
                { id: 1, name: "Ayu", track: "Fullstack", score: 95, durationSec: 800, disqualified: true },
                { id: 3, name: "Citra", track: "Fullstack", score: 80, durationSec: 750, disqualified: false },
              ],
              { minScore: 80, track: "Fullstack", limit: 5 },
            ],
            expected: [
              { id: 3, name: "Citra", track: "Fullstack", score: 80, durationSec: 750, rank: 1 },
              { id: 2, name: "Budi", track: "Fullstack", score: 80, durationSec: 900, rank: 2 },
            ],
          },
          {
            label: "Normalisasi limit <= 0 ke default 10 dengan rank 1-based",
            args: [
              [
                { id: 5, name: "Dimas", track: "Backend", score: 90, durationSec: 700, disqualified: false },
              ],
              { limit: -3 },
            ],
            expected: [
              { id: 5, name: "Dimas", track: "Backend", score: 90, durationSec: 700, rank: 1 },
            ],
          },
        ],
        defenseQuestion:
          "Pada filterAndRankApplicants, mengapa pemanggilan `applicants.sort(...)` langsung serta kondisi `a.score > minScore` menyebabkan hasil seleksi salah?",
        defenseOptions: [
          {
            id: "A",
            labelTemplate:
              "Karena Array.prototype.sort memutasi array asal sekaligus mengurutkan array sebelum difilter, dan operator > menggugurkan peserta yang nilainya tepat sama dengan minScore",
          },
          {
            id: "B",
            labelTemplate:
              "Karena Array.prototype.filter memutasi array applicants menjadi array kosong",
          },
          {
            id: "C",
            labelTemplate:
              "Karena operator >= di JavaScript hanya berlaku untuk perbandingan tipe string",
          },
          {
            id: "D",
            labelTemplate:
              "Karena fungsi callback sort (a, b) => b.score - a.score mengurutkan dari terkecil ke terbesar",
          },
          {
            id: "E",
            labelTemplate:
              "Karena slice(0, limit) membuang elemen pertama jika limit bernilai ganjil",
          },
          {
            id: "F",
            labelTemplate:
              "Karena array kosong selalu melempar RangeError saat dipanggil .map()",
          },
        ],
        variantPool: [
          {
            params: { DEFAULT_LIMIT: 5 },
            defenseAnswerOption: "A",
            hiddenTests: [
              {
                label: "Filters track, excludes disqualified, and preserves score === minScore",
                args: [
                  [
                    { id: 10, name: "Rina", track: "Frontend", score: 75, durationSec: 600, disqualified: false },
                    { id: 11, name: "Tono", track: "Frontend", score: 92, durationSec: 500, disqualified: true },
                    { id: 12, name: "Sari", track: "Backend", score: 95, durationSec: 400, disqualified: false },
                  ],
                  { minScore: 75, track: " Frontend ", limit: 5 },
                ],
                expected: [
                  { id: 10, name: "Rina", track: "Frontend", score: 75, durationSec: 600, rank: 1 },
                ],
              },
              {
                label: "Applies tie-breakers durationSec ASC then id ASC",
                args: [
                  [
                    { id: 9, name: "Zaki", track: "Fullstack", score: 85, durationSec: 600, disqualified: false },
                    { id: 4, name: "Andi", track: "Fullstack", score: 85, durationSec: 600, disqualified: false },
                    { id: 7, name: "Dian", track: "Fullstack", score: 85, durationSec: 520, disqualified: false },
                  ],
                  {},
                ],
                expected: [
                  { id: 7, name: "Dian", track: "Fullstack", score: 85, durationSec: 520, rank: 1 },
                  { id: 4, name: "Andi", track: "Fullstack", score: 85, durationSec: 600, rank: 2 },
                  { id: 9, name: "Zaki", track: "Fullstack", score: 85, durationSec: 600, rank: 3 },
                ],
              },
              {
                label: "Slices top N by floored positive limit",
                args: [
                  [
                    { id: 1, name: "A", track: "Fullstack", score: 70, durationSec: 800, disqualified: false },
                    { id: 2, name: "B", track: "Fullstack", score: 95, durationSec: 700, disqualified: false },
                    { id: 3, name: "C", track: "Fullstack", score: 88, durationSec: 650, disqualified: false },
                  ],
                  { limit: 2.9 },
                ],
                expected: [
                  { id: 2, name: "B", track: "Fullstack", score: 95, durationSec: 700, rank: 1 },
                  { id: 3, name: "C", track: "Fullstack", score: 88, durationSec: 650, rank: 2 },
                ],
              },
              {
                label: "Ignores negative or non-numeric score entries",
                args: [
                  [
                    { id: 1, name: "BadNeg", track: "Fullstack", score: -5, durationSec: 100, disqualified: false },
                    { id: 2, name: "BadStr", track: "Fullstack", score: "90", durationSec: 100, disqualified: false },
                    { id: 3, name: "ZeroValid", track: "Fullstack", score: 0, durationSec: 400, disqualified: false },
                  ],
                  {},
                ],
                expected: [
                  { id: 3, name: "ZeroValid", track: "Fullstack", score: 0, durationSec: 400, rank: 1 },
                ],
              },
            ],
          },
          {
            params: { DEFAULT_LIMIT: 10 },
            defenseAnswerOption: "A",
            hiddenTests: [
              {
                label: "Zero limit falls back to 10 and includes score === 0 when minScore is 0",
                args: [
                  [
                    { id: 1, name: "Eko", track: "Backend", score: 0, durationSec: 900, disqualified: false },
                    { id: 2, name: "Lia", track: "Backend", score: 88, durationSec: 820, disqualified: false },
                  ],
                  { limit: 0 },
                ],
                expected: [
                  { id: 2, name: "Lia", track: "Backend", score: 88, durationSec: 820, rank: 1 },
                  { id: 1, name: "Eko", track: "Backend", score: 0, durationSec: 900, rank: 2 },
                ],
              },
              {
                label: "Does not mutate input array order",
                args: [
                  [
                    { id: 1, name: "Pertama", track: "Fullstack", score: 60, durationSec: 800, disqualified: false },
                    { id: 2, name: "Kedua", track: "Fullstack", score: 95, durationSec: 700, disqualified: false },
                  ],
                  { limit: 1 },
                ],
                expected: [
                  { id: 2, name: "Kedua", track: "Fullstack", score: 95, durationSec: 700, rank: 1 },
                ],
              },
              {
                label: "Excludes disqualified candidates even with highest score",
                args: [
                  [
                    { id: 1, name: "Curang", track: "Fullstack", score: 100, durationSec: 300, disqualified: true },
                    { id: 2, name: "Jujur", track: "Fullstack", score: 82, durationSec: 750, disqualified: false },
                  ],
                  {},
                ],
                expected: [
                  { id: 2, name: "Jujur", track: "Fullstack", score: 82, durationSec: 750, rank: 1 },
                ],
              },
              {
                label: "Empty array returns empty ranked list",
                args: [[], { minScore: 70 }],
                expected: [],
              },
            ],
          },
        ],
      },
    },
  ];
}

/**
 * Returns the 4-stage IT Programmer Intern bank combining 20 workplace & Hospital RME/UU PDP
 * knowledge questions (Stage 0) with the 12-question Fullstack & AI technical bank (Stages 1-3).
 */
export function getIntern4StageRsQuestions(): SeedQuestionInput[] {
  return [...getInternKnowledgeQuestions(), ...getInternFullstackAiQuestions()];
}

/**
 * Returns a seeded question bank by preset ID (`intern_4stage_rs_v3` by default).
 */
export function getQuestionBankByPreset(
  preset: QuestionBankPresetId = DEFAULT_QUESTION_BANK_PRESET
): SeedQuestionInput[] {
  if (preset === "legacy_clinic_v1") {
    return getLegacyClinicBatchQuestions();
  }
  if (preset === "intern_fullstack_ai_v2") {
    return getInternFullstackAiQuestions();
  }
  return getIntern4StageRsQuestions();
}

/**
 * Returns the active default seeded question bank (4-stage 32-question Workplace + Fullstack & AI bank).
 */
export function getDefaultBatchQuestions(): SeedQuestionInput[] {
  return getQuestionBankByPreset(DEFAULT_QUESTION_BANK_PRESET);
}
