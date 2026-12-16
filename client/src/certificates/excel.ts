import { isIsoDate, toIsoDate, type BatchReportRow, type BulkRow, type ProjectItem, type RowCheck } from "../api/certificates";

/* Excel template, upload parsing and report export (SheetJS, loaded only when needed). */

export const MAX_ROWS = 500;
export const MAX_FILE_MB = 5;

type ColumnKey = Exclude<keyof BulkRow, "rowNumber">;

export const COLUMNS: { key: ColumnKey; title: string; required: boolean; example: string; width: number }[] = [
  { key: "studentName", title: "Student Name", required: true, example: "Aarav Sharma", width: 24 },
  { key: "studentEmail", title: "Student Email", required: false, example: "aarav@example.com", width: 28 },
  { key: "college", title: "College", required: true, example: "ABC Institute of Technology", width: 32 },
  { key: "registrationNumber", title: "Registration Number", required: false, example: "21CS1045", width: 20 },
  { key: "programType", title: "Program Type", required: false, example: "Internship", width: 14 },
  { key: "project", title: "Project (name or code)", required: false, example: "SCORAM", width: 24 },
  { key: "domain", title: "Domain", required: false, example: "", width: 24 },
  { key: "techStack", title: "Tech Stack", required: false, example: "", width: 28 },
  { key: "startDate", title: "Start Date", required: true, example: "2026-06-01", width: 14 },
  { key: "endDate", title: "End Date", required: true, example: "2026-08-31", width: 14 },
  { key: "issueDate", title: "Issue Date", required: false, example: "", width: 14 },
  { key: "duration", title: "Duration", required: false, example: "", width: 12 },
];

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

// Header spellings accepted besides the template's own (compared lower case, letters and digits only).
const ALIASES: Record<string, ColumnKey> = {
  studentname: "studentName", name: "studentName",
  studentemail: "studentEmail", email: "studentEmail",
  college: "college", institute: "college", institution: "college", collegeinstitute: "college", collegename: "college",
  registrationnumber: "registrationNumber", registrationno: "registrationNumber", regno: "registrationNumber", rollnumber: "registrationNumber", rollno: "registrationNumber",
  programtype: "programType", type: "programType", program: "programType",
  project: "project", projectname: "project", projectnameorcode: "project", projectcode: "project",
  domain: "domain", course: "domain", internshipdomain: "domain", trainingcourse: "domain",
  techstack: "techStack", technologies: "techStack", tech: "techStack", technology: "techStack",
  startdate: "startDate", from: "startDate", fromdate: "startDate",
  enddate: "endDate", to: "endDate", todate: "endDate",
  issuedate: "issueDate", issued: "issueDate",
  duration: "duration",
};

/** Excel date cell / serial number / text (yyyy-mm-dd, dd-mm-yyyy, dd/mm/yyyy) -> yyyy-mm-dd. Unreadable text is returned as typed. */
function cellToText(value: unknown, isDate: boolean): string {
  if (value instanceof Date && !isNaN(value.getTime())) {
    const m = String(value.getMonth() + 1).padStart(2, "0");
    const d = String(value.getDate()).padStart(2, "0");
    return `${value.getFullYear()}-${m}-${d}`;
  }
  if (isDate && typeof value === "number" && value > 20000 && value < 80000) {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.round(value) * 86_400_000);
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
  }
  const text = String(value ?? "").trim();
  if (!isDate) return text;
  return isIsoDate(text) ? text : toIsoDate(text) || text;
}

const DATE_KEYS: ColumnKey[] = ["startDate", "endDate", "issueDate"];

export type ParsedSheet = { rows: BulkRow[]; unknownHeaders: string[]; missingHeaders: string[] };

/** Reads the first sheet. rowNumber = the row number in Excel (header is row 1), so errors point at the right line. */
export async function parseSheet(file: File): Promise<ParsedSheet> {
  if (file.size > MAX_FILE_MB * 1024 * 1024) throw new Error(`The file is too large (maximum ${MAX_FILE_MB} MB).`);
  if (!/\.(xlsx|xls|csv)$/i.test(file.name)) throw new Error("Please upload an .xlsx, .xls or .csv file.");

  const XLSX = await import("xlsx");
  const book = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: true });
  const sheet = book.Sheets[book.SheetNames[0]];
  if (!sheet) throw new Error("The file has no sheet.");

  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: "", raw: true, blankrows: true });
  if (matrix.length < 2) throw new Error("No data rows found in the first sheet.");

  const header = (matrix[0] ?? []).map((h) => String(h ?? ""));
  const mapping = header.map((h) => ALIASES[norm(h.replace(/\*/g, ""))] ?? null);
  const unknownHeaders = header.filter((h, i) => h.trim() && !mapping[i]);
  const present = new Set(mapping.filter(Boolean) as ColumnKey[]);
  const missingHeaders = COLUMNS.filter((c) => c.required && !present.has(c.key)).map((c) => c.title);

  const rows: BulkRow[] = [];
  for (let i = 1; i < matrix.length; i++) {
    const cells = matrix[i] ?? [];
    if (!cells.some((v) => String(v ?? "").trim() !== "")) continue;
    const row: BulkRow = {
      rowNumber: i + 1, studentName: "", studentEmail: "", college: "", registrationNumber: "", programType: "",
      project: "", domain: "", techStack: "", startDate: "", endDate: "", issueDate: "", duration: "",
    };
    mapping.forEach((key, col) => {
      if (key) row[key] = cellToText(cells[col], DATE_KEYS.includes(key));
    });
    rows.push(row);
  }
  if (rows.length === 0) throw new Error("No data rows found in the first sheet.");
  return { rows, unknownHeaders, missingHeaders };
}

/** Cells that start with = + - @ would be run as formulas by Excel; prefix them so exported data stays text. */
export const safeCell = (v: unknown) => (typeof v === "string" && /^[=+\-@\t\r]/.test(v) ? `'${v}` : v ?? "");

export async function downloadTemplate(projects: Pick<ProjectItem, "code" | "name">[]) {
  const XLSX = await import("xlsx");
  const header = COLUMNS.map((c) => (c.required ? `${c.title} *` : c.title));
  const sheet = XLSX.utils.aoa_to_sheet([header, COLUMNS.map((c) => c.example)]);
  sheet["!cols"] = COLUMNS.map((c) => ({ wch: c.width }));

  const help = XLSX.utils.aoa_to_sheet([
    ["How to fill this sheet"],
    ["1. One row = one certificate (up to 500 rows per batch). Delete the example row (row 2) before you upload."],
    ["2. Columns marked * are required."],
    ["3. Common settings (company logo, signatory, seal, default project) are chosen in the app, not in this sheet."],
    ["4. Project: a saved project name or code (see the Projects sheet). Leave empty to use the default project chosen in the app."],
    ["5. Program Type: Internship or Training. Empty = the batch default."],
    ["6. Domain and Tech Stack: empty = taken from the project."],
    ["7. Dates: yyyy-mm-dd (2026-06-01) or dd-mm-yyyy (01-06-2026). Excel date cells also work."],
    ["8. Duration is optional: when empty it is calculated from the dates (e.g. 3 Months)."],
    ["9. Student Email is optional and is never shown on the public verification page."],
  ]);
  help["!cols"] = [{ wch: 120 }];

  const proj = XLSX.utils.aoa_to_sheet([["Project code", "Project name"], ...projects.map((p) => [p.code, p.name])]);
  proj["!cols"] = [{ wch: 24 }, { wch: 40 }];

  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "Certificates");
  XLSX.utils.book_append_sheet(book, help, "Help");
  XLSX.utils.book_append_sheet(book, proj, "Projects");
  XLSX.writeFile(book, "NarayaniX_Certificates_Template.xlsx");
}

/** Batch result: one line per row (created / skipped) with the certificate ID or the reason. */
export async function exportBatchReport(batchCode: string, report: BatchReportRow[]) {
  const XLSX = await import("xlsx");
  const sheet = XLSX.utils.aoa_to_sheet([
    ["Excel row", "Status", "Student", "Certificate ID", "Note"],
    ...report.map((r) => [r.row, r.status, safeCell(r.studentName), r.certificateId ?? "", safeCell(r.message)]),
  ]);
  sheet["!cols"] = [{ wch: 10 }, { wch: 12 }, { wch: 30 }, { wch: 26 }, { wch: 50 }];
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "Report");
  XLSX.writeFile(book, `${batchCode}-report.xlsx`);
}

/** Validation result (before issuing): every row with its status and messages, for fixing the sheet offline. */
export async function exportValidation(rows: BulkRow[], checks: RowCheck[]) {
  const XLSX = await import("xlsx");
  const byRow = new Map(checks.map((c) => [c.row, c]));
  const sheet = XLSX.utils.aoa_to_sheet([
    ["Excel row", "Status", "Student", "Project", "Problems"],
    ...rows.map((r) => {
      const c = byRow.get(r.rowNumber);
      return [r.rowNumber, c?.status ?? "", safeCell(r.studentName), safeCell(c?.projectName ?? r.project), safeCell([...(c?.errors ?? []), ...(c?.duplicates ?? [])].join(" | "))];
    }),
  ]);
  sheet["!cols"] = [{ wch: 10 }, { wch: 12 }, { wch: 30 }, { wch: 26 }, { wch: 80 }];
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "Validation");
  XLSX.writeFile(book, "NarayaniX_Certificates_Validation.xlsx");
}
