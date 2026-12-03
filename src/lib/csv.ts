export interface CsvParticipantRow {
  name: string;
  email: string;
  affiliation: string;
}

export interface CsvSkippedRow {
  line: number;
  reason: string;
}

export interface ParseParticipantCsvResult {
  valid: CsvParticipantRow[];
  skipped: CsvSkippedRow[];
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const FORMULA_PREFIX_PATTERN = /^[=+\-@\t\r]/;
const TRIMMED_FORMULA_PREFIX_PATTERN = /^[=+\-@]/;

interface RawCsvRecord {
  line: number;
  fields: string[];
}

function parseCsvRecords(rawText: string): RawCsvRecord[] {
  const normalized = rawText
    .replace(/^\uFEFF/, "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n");

  const records: RawCsvRecord[] = [];
  let fields: string[] = [];
  let currentField = "";
  let inQuotes = false;
  let afterClosingQuote = false;
  let currentLine = 1;
  let recordStartLine = 1;
  let atFieldStart = true;

  for (let i = 0; i < normalized.length; i += 1) {
    const ch = normalized[i];

    if (inQuotes) {
      if (ch === '"') {
        if (normalized[i + 1] === '"') {
          currentField += '"';
          i += 1;
        } else {
          inQuotes = false;
          afterClosingQuote = true;
        }
      } else {
        if (ch === "\n") {
          currentLine += 1;
        }
        currentField += ch;
      }
      continue;
    }

    if (atFieldStart && (ch === " " || ch === "\t") && currentField === "") {
      // Allow optional whitespace before an opening quote while preserving unquoted spacing
      let lookahead = i + 1;
      while (
        lookahead < normalized.length &&
        (normalized[lookahead] === " " || normalized[lookahead] === "\t")
      ) {
        lookahead += 1;
      }
      if (normalized[lookahead] === '"') {
        i = lookahead - 1;
        continue;
      }
    }

    if (atFieldStart && ch === '"') {
      inQuotes = true;
      atFieldStart = false;
      afterClosingQuote = false;
      continue;
    }

    if (ch === ",") {
      fields.push(currentField);
      currentField = "";
      atFieldStart = true;
      afterClosingQuote = false;
      continue;
    }

    if (ch === "\n") {
      fields.push(currentField);
      records.push({ line: recordStartLine, fields });
      fields = [];
      currentField = "";
      currentLine += 1;
      recordStartLine = currentLine;
      atFieldStart = true;
      afterClosingQuote = false;
      continue;
    }

    if (afterClosingQuote && (ch === " " || ch === "\t")) {
      continue;
    }

    afterClosingQuote = false;
    atFieldStart = false;
    currentField += ch;
  }

  if (fields.length > 0 || currentField.length > 0) {
    fields.push(currentField);
    records.push({ line: recordStartLine, fields });
  }

  return records;
}

function isHeaderRow(fields: string[]): boolean {
  const col0 = (fields[0] ?? "").trim().toLowerCase();
  const col1 = (fields[1] ?? "").trim().toLowerCase();
  const col2 = (fields[2] ?? "").trim().toLowerCase();

  const looksLikeNameHeader = /^(name|nama|full_?name|peserta)$/.test(col0);
  const looksLikeEmailHeader = /^e?-?mail$/.test(col1);
  const looksLikeAffiliationHeader =
    /^(affiliation|instansi|asal_?instansi|institution|org)$/.test(col2);

  return (
    (looksLikeNameHeader && looksLikeEmailHeader) ||
    looksLikeEmailHeader ||
    (looksLikeNameHeader && looksLikeAffiliationHeader)
  );
}

/**
 * Parses bulk participant CSV (`name,email,affiliation`) with optional header detection,
 * strict email validation, 1-based line error reporting, and case-insensitive email deduplication.
 */
export function parseParticipantCsv(
  rawText: string
): ParseParticipantCsvResult {
  const records = parseCsvRecords(rawText);
  const valid: CsvParticipantRow[] = [];
  const skipped: CsvSkippedRow[] = [];
  const seenEmails = new Set<string>();
  let checkedHeader = false;

  for (const record of records) {
    const isEmpty = record.fields.every((field) => field.trim() === "");
    if (isEmpty) {
      continue;
    }

    if (!checkedHeader) {
      checkedHeader = true;
      if (isHeaderRow(record.fields)) {
        continue;
      }
    }

    if (record.fields.length < 2) {
      skipped.push({
        line: record.line,
        reason: "Expected at least name and email columns",
      });
      continue;
    }

    const name = (record.fields[0] ?? "").trim();
    const email = (record.fields[1] ?? "").trim().toLowerCase();
    const affiliation = (record.fields[2] ?? "").trim();

    if (!name) {
      skipped.push({ line: record.line, reason: "Missing participant name" });
      continue;
    }
    if (name.length > 160) {
      skipped.push({
        line: record.line,
        reason: "Participant name exceeds 160 characters",
      });
      continue;
    }
    if (!email || !EMAIL_PATTERN.test(email)) {
      skipped.push({
        line: record.line,
        reason: "Invalid or missing email address",
      });
      continue;
    }
    if (email.length > 200) {
      skipped.push({
        line: record.line,
        reason: "Email address exceeds 200 characters",
      });
      continue;
    }
    if (seenEmails.has(email)) {
      skipped.push({
        line: record.line,
        reason: `Duplicate email address (${email})`,
      });
      continue;
    }

    seenEmails.add(email);
    valid.push({
      name,
      email,
      affiliation: affiliation.slice(0, 200),
    });
  }

  return { valid, skipped };
}

function formatSafeCsvCell(raw: string | number | null | undefined): string {
  const str = raw == null ? "" : String(raw);
  const needsFormulaGuard =
    FORMULA_PREFIX_PATTERN.test(str) ||
    TRIMMED_FORMULA_PREFIX_PATTERN.test(str.trimStart());
  const neutralized = needsFormulaGuard ? `'${str}` : str;

  if (/[,"\r\n]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

/**
 * Serializes headers and rows into an RFC 4180 CSV string while neutralizing
 * spreadsheet formula injection prefixes (`=`, `+`, `-`, `@`, `\t`, `\r`).
 */
export function serializeSafeCsv(
  headers: string[],
  rows: (string | number | null | undefined)[][]
): string {
  const lines = [headers, ...rows].map((row) =>
    row.map(formatSafeCsvCell).join(",")
  );
  return lines.join("\r\n");
}
