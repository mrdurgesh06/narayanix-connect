// Shared types + helpers for the certificate feature (admin panel + public verify page).

export type ProgramType = "Internship" | "Training";
export type CertificateStatus = "Active" | "Revoked";

/** What the public verify API returns (no private data such as the e-mail). */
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
}

/** What the admin API returns. */
export interface AdminCertificate extends PublicCertificate {
  id: string;
  studentEmail: string | null;
  revokedReason: string | null;
  revokedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** One certificate as typed in the admin form / read from one Excel row. */
export interface CertificateInput {
  programType: string;
  studentName: string;
  studentEmail: string;
  college: string;
  domain: string;
  techStack: string;
  projectName: string;
  projectDescription: string;
  companyLogo: string;
  signature: string;
  projectLogoUrl: string;
  startDate: string; // yyyy-mm-dd
  endDate: string; // yyyy-mm-dd
  issueDate: string; // yyyy-mm-dd or "" = today
  duration: string;
  signerName: string;
  signerDesignation: string;
}

export const emptyCertificateInput = (): CertificateInput => ({
  programType: "Internship",
  studentName: "",
  studentEmail: "",
  college: "",
  domain: "",
  techStack: "",
  projectName: "",
  projectDescription: "",
  companyLogo: "",
  signature: "",
  projectLogoUrl: "",
  startDate: "",
  endDate: "",
  issueDate: "",
  duration: "",
  signerName: "",
  signerDesignation: "",
});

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

export function verifyUrl(certificateId: string): string {
  return `${window.location.origin}/verify/${encodeURIComponent(certificateId)}`;
}

/** Same rules as the server (AdminCertificatesController.Build). Returns an error text or null. */
export function validateCertificateInput(c: CertificateInput): string | null {
  const type = c.programType.trim().toLowerCase();
  if (type !== "internship" && type !== "training") return "Program type must be Internship or Training.";

  if (!c.studentName.trim()) return "Student name is required.";
  if (!c.college.trim()) return "College / institute is required.";
  if (!c.domain.trim()) return "Domain is required.";
  if (!c.techStack.trim()) return "Tech stack is required.";
  if (!c.projectName.trim()) return "Project name is required.";
  if (!c.signerName.trim() || !c.signerDesignation.trim()) return "Signer name and designation are required.";

  if (c.studentEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.studentEmail.trim())) {
    return "Student email is not valid.";
  }

  if (!isIsoDate(c.startDate)) return "Start date is missing or not a valid date.";
  if (!isIsoDate(c.endDate)) return "End date is missing or not a valid date.";
  if (c.endDate < c.startDate) return "End date is before the start date.";
  if (c.issueDate && !isIsoDate(c.issueDate)) return "Issue date is not a valid date.";

  if (c.projectLogoUrl.trim() && !c.projectLogoUrl.startsWith("project/") && !/^https?:\/\//i.test(c.projectLogoUrl.trim())) {
    return "Project logo must be an http(s) link.";
  }

  return null;
}
