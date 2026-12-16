// Shared types + helpers for the certificate feature (admin panel + public verify page).

export type ProgramType = "Internship" | "Training";
export type CertificateStatus = "Active" | "Revoked";
export type WatermarkMode = "project" | "company" | "none";
export type ImageKind = "company" | "project" | "signature" | "seal";

/** Organisation text + QR / watermark settings (admin: Certificate Settings; public: returned with the verify result). */
export interface Branding {
  organizationName: string;
  websiteText: string;
  verifyBaseUrl: string;
  watermarkMode: WatermarkMode;
}

export const DEFAULT_BRANDING: Branding = {
  organizationName: "NarayaniX Connect",
  websiteText: "www.narayanixconnect.in",
  verifyBaseUrl: "https://narayanixconnect.in/verify",
  watermarkMode: "project",
};

/** What the public verify API returns (no private data such as the e-mail). Image fields are only markers there. */
export interface PublicCertificate {
  certificateId: string;
  programType: ProgramType;
  studentName: string;
  college: string;
  domain: string;
  techStack: string;
  projectName: string;
  projectDescription: string | null;
  companyLogo: string | null;
  signature: string | null;
  projectLogoUrl: string | null;
  startDate: string; // yyyy-mm-dd
  endDate: string; // yyyy-mm-dd
  issueDate: string; // yyyy-mm-dd
  duration: string | null;
  signerName: string;
  signerDesignation: string;
  status: CertificateStatus;
  companySeal: string | null;
}

/** What the admin API returns. Here the image fields are the real Azure blob keys (a snapshot taken at issue time). */
export interface AdminCertificate extends PublicCertificate {
  id: string;
  studentEmail: string | null;
  revokedReason: string | null;
  revokedAt: string | null;
  createdAt: string;
  updatedAt: string;
  registrationNumber: string | null;
  companyLogoId: number | null;
  projectId: number | null;
  signatoryId: number | null;
  batchId: number | null;
}

/* ---------------- master data ---------------- */

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface LogoItem {
  id: number;
  name: string;
  imageKey: string;
  isDefault: boolean;
  isActive: boolean;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectItem {
  id: number;
  code: string;
  name: string;
  description: string | null;
  logoKey: string | null;
  techStack: string | null;
  defaultDomain: string | null;
  isActive: boolean;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SignatoryItem {
  id: number;
  fullName: string;
  designation: string;
  signatureKey: string;
  sealKey: string | null;
  isDefault: boolean;
  isActive: boolean;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CertSettings {
  organizationName: string;
  websiteText: string;
  verifyBaseUrl: string;
  watermarkMode: WatermarkMode;
  defaultProgramType: ProgramType;
  maxImageMb: number;
}

/** GET /admin/certificates/options: active, non-archived masters for the dropdowns. */
export interface CertOptions {
  logos: { id: number; name: string; imageKey: string; isDefault: boolean }[];
  projects: {
    id: number; code: string; name: string; description: string | null;
    logoKey: string | null; techStack: string | null; defaultDomain: string | null;
  }[];
  signatories: {
    id: number; fullName: string; designation: string; isDefault: boolean;
    signatureKey: string | null; sealKey: string | null;
  }[];
  seals: { key: string; label: string }[];
  settings: CertSettings;
}

export const brandingOf = (s: CertSettings | Branding | null | undefined): Branding =>
  s
    ? {
        organizationName: s.organizationName,
        websiteText: s.websiteText,
        verifyBaseUrl: s.verifyBaseUrl,
        watermarkMode: s.watermarkMode,
      }
    : DEFAULT_BRANDING;

/* ---------------- forms ---------------- */

/** The single-certificate form (what the server's CertificateInput expects). Dates are yyyy-mm-dd. */
export interface CertificateForm {
  studentName: string;
  studentEmail: string;
  college: string;
  registrationNumber: string;
  programType: ProgramType;
  domain: string;
  techStack: string;
  startDate: string;
  endDate: string;
  issueDate: string;
  duration: string;
  companyLogoId: number | null;
  projectId: number | null;
  signatoryId: number | null;
  /** "" = the signatory's own seal, "none" = no seal, otherwise a registered seal key. */
  sealKey: string;
}

export const emptyCertificateForm = (programType: ProgramType = "Internship"): CertificateForm => ({
  studentName: "",
  studentEmail: "",
  college: "",
  registrationNumber: "",
  programType,
  domain: "",
  techStack: "",
  startDate: "",
  endDate: "",
  issueDate: "",
  duration: "",
  companyLogoId: null,
  projectId: null,
  signatoryId: null,
  sealKey: "",
});

/** One spreadsheet row, as sent to /bulk/validate and /bulk. */
export interface BulkRow {
  rowNumber: number;
  studentName: string;
  studentEmail: string;
  college: string;
  registrationNumber: string;
  programType: string;
  project: string;
  domain: string;
  techStack: string;
  startDate: string;
  endDate: string;
  issueDate: string;
  duration: string;
}

export interface RowCheck {
  row: number;
  status: "Valid" | "Invalid" | "Duplicate";
  studentName: string | null;
  projectId: number | null;
  projectName: string | null;
  errors: string[];
  duplicates: string[];
}

export interface BatchItem {
  id: number;
  batchCode: string;
  fileName: string | null;
  programType: string;
  status: string;
  totalRows: number;
  validRows: number;
  invalidRows: number;
  skippedRows: number;
  createdCount: number;
  companyLogoId: number | null;
  projectId: number | null;
  signatoryId: number | null;
  sealKey: string | null;
  createdAt: string;
  completedAt: string | null;
  createdBy: string | null;
}

export interface BatchReportRow {
  row: number;
  status: string;
  studentName: string | null;
  certificateId: string | null;
  message: string | null;
}

export interface BatchDetail {
  replayed: boolean;
  batch: BatchItem;
  certificates: AdminCertificate[];
  report: BatchReportRow[];
}

export interface AuditEntry {
  id: number;
  certificateRowId: number | null;
  certificateCode: string | null;
  action: string;
  summary: string;
  detailsJson: string | null;
  adminName: string | null;
  createdAt: string;
}

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

/** "2026-06-01" -> "01 June 2026" (no Date object, so no timezone shifts). */
export function formatDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
  if (!m) return iso || "";
  return `${m[3]} ${MONTHS[Number(m[2]) - 1] ?? ""} ${m[1]}`;
}

/** Strict yyyy-mm-dd check (also rejects 2026-02-31). */
export function isIsoDate(value: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || "");
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return (
    d.getUTCFullYear() === Number(m[1]) &&
    d.getUTCMonth() === Number(m[2]) - 1 &&
    d.getUTCDate() === Number(m[3])
  );
}

/** Accepts yyyy-mm-dd, dd-mm-yyyy and dd/mm/yyyy (Indian order). Returns yyyy-mm-dd or "" if invalid. */
export function toIsoDate(value: string): string {
  const v = (value || "").trim();
  if (!v) return "";
  if (isIsoDate(v)) return v;
  const m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(v);
  if (m) {
    const iso = `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
    return isIsoDate(iso) ? iso : "";
  }
  return "";
}

const dayNumber = (iso: string) => {
  const [y, mo, d] = iso.split("-").map(Number);
  return Date.UTC(y, mo - 1, d) / 86_400_000;
};

/** "3 Months", "6 Weeks" or "12 Days", worked out from the two dates (end date included). */
export function calcDuration(start: string, end: string): string {
  if (!isIsoDate(start) || !isIsoDate(end)) return "";
  const days = dayNumber(end) - dayNumber(start) + 1;
  if (days < 1) return "";

  const months = days / 30.44;
  const wholeMonths = Math.round(months);
  if (wholeMonths >= 1 && Math.abs(months - wholeMonths) <= 0.15) {
    return `${wholeMonths} Month${wholeMonths === 1 ? "" : "s"}`;
  }

  if (days >= 14) {
    const weeks = Math.round(days / 7);
    return `${weeks} Week${weeks === 1 ? "" : "s"}`;
  }

  return `${days} Day${days === 1 ? "" : "s"}`;
}

/** The text shown on the certificate: the admin's override if any, else calculated. */
export function durationOf(c: Pick<PublicCertificate, "duration" | "startDate" | "endDate">): string {
  return (c.duration && c.duration.trim()) || calcDuration(c.startDate, c.endDate);
}

/** "3 Months" -> "3-month" (used in a sentence: "a 3-month technical internship"). */
export function durationAdjective(duration: string): string {
  return duration.trim().toLowerCase().replace(/\s+/g, "-").replace(/s$/, "");
}

/** The QR code / verification link: {verifyBaseUrl}/{certificateId}. */
export function verifyUrl(certificateId: string, branding: Pick<Branding, "verifyBaseUrl"> = DEFAULT_BRANDING): string {
  return `${branding.verifyBaseUrl.replace(/\/+$/, "")}/${encodeURIComponent(certificateId)}`;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Same rules as the server (CertificateFactory.Build). Returns an error text or null. */
export function validateCertificateForm(f: CertificateForm): string | null {
  if (!f.studentName.trim()) return "Student name is required.";
  if (!f.college.trim()) return "College / institute is required.";
  if (f.studentEmail.trim() && !EMAIL.test(f.studentEmail.trim())) return "Please enter a valid student email (or leave it empty).";
  if (!f.projectId) return "Please select a project.";
  if (!f.domain.trim()) return "Domain is required.";
  if (!f.techStack.trim()) return "Technology stack is required.";
  if (!isIsoDate(f.startDate)) return "Start date is missing or not a valid date.";
  if (!isIsoDate(f.endDate)) return "End date is missing or not a valid date.";
  if (f.endDate < f.startDate) return "End date cannot be before the start date.";
  if (f.issueDate && !isIsoDate(f.issueDate)) return "Issue date is not a valid date.";
  if (!f.signatoryId) return "Please select an authorized signatory.";
  return null;
}

/** Today in India as yyyy-mm-dd (the server stamps certificates with the same date when the issue date is empty). */
export function todayIso(): string {
  const t = new Date(Date.now() + 5.5 * 3600_000);
  return t.toISOString().slice(0, 10);
}
