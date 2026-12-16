import api from "./api";
import type {
  AdminCertificate, AuditEntry, BatchDetail, BatchItem, BulkRow, CertificateForm, CertOptions,
  CertSettings, LogoItem, Paged, ProjectItem, RowCheck, SignatoryItem, BatchReportRow,
} from "./certificates";

/* Thin wrappers over the real backend routes (all under /api/admin/certificates). */

const base = "/admin/certificates";
const multipart = { headers: { "Content-Type": "multipart/form-data" }, timeout: 60000 };

type Query = Record<string, string | number | boolean | undefined | null>;
const clean = (q: Query) => Object.fromEntries(Object.entries(q).filter(([, v]) => v !== undefined && v !== null && v !== ""));

/** The server's form takes dates as text and ids as numbers; empty -> undefined so the server applies its defaults. */
export function toInput(f: CertificateForm, confirmDuplicate = false) {
  return {
    studentName: f.studentName.trim(),
    studentEmail: f.studentEmail.trim(),
    college: f.college.trim(),
    registrationNumber: f.registrationNumber.trim(),
    programType: f.programType,
    domain: f.domain.trim(),
    techStack: f.techStack.trim(),
    startDate: f.startDate,
    endDate: f.endDate,
    issueDate: f.issueDate || undefined,
    duration: f.duration.trim() || undefined,
    companyLogoId: f.companyLogoId ?? undefined,
    projectId: f.projectId ?? undefined,
    signatoryId: f.signatoryId ?? undefined,
    sealKey: f.sealKey || undefined,
    confirmDuplicate,
  };
}

export const certApi = {
  options: async () => (await api.get(`${base}/options`)).data.data as CertOptions,

  list: async (params: {
    page: number; pageSize: number; search?: string; type?: string; status?: string;
    projectId?: number | null; batchId?: number | null; needsRepair?: boolean;
  }) => {
    const res = await api.get(base, { params: clean({ ...params, needsRepair: params.needsRepair || undefined }) });
    return res.data as {
      data: Paged<AdminCertificate>;
      counts: { total: number; internship: number; training: number; revoked: number; needsRepair: number };
    };
  },
  create: async (form: CertificateForm, confirmDuplicate = false) =>
    (await api.post(base, toInput(form, confirmDuplicate))).data.data as AdminCertificate,
  update: async (id: string, form: CertificateForm) =>
    (await api.put(`${base}/${id}`, toInput(form))).data.data as AdminCertificate,
  repair: async (id: string, body: { companyLogoId?: number | null; projectId?: number | null; signatoryId?: number | null; sealKey?: string; updateProjectText?: boolean }) =>
    (await api.put(`${base}/${id}/assets`, body)).data.data as AdminCertificate,
  revoke: async (id: string, reason: string) => api.post(`${base}/${id}/revoke`, { reason }),
  restore: async (id: string) => api.post(`${base}/${id}/restore`),
  remove: async (id: string) => api.delete(`${base}/${id}`),
  audit: async (id: string) => (await api.get(`${base}/${id}/audit`)).data.data as AuditEntry[],

  /* bulk */
  bulkValidate: async (body: BulkBody) =>
    (await api.post(`${base}/bulk/validate`, body, { timeout: 60000 })).data.data as {
      rows: RowCheck[]; total: number; valid: number; invalid: number; duplicates: number;
    },
  bulkCreate: async (body: BulkBody) =>
    (await api.post(`${base}/bulk`, body, { timeout: 120000 })).data as { message?: string; data: BatchDetail },
  batches: async (page: number, pageSize: number, search?: string) =>
    (await api.get(`${base}/batches`, { params: clean({ page, pageSize, search }) })).data.data as Paged<BatchItem>,
  batch: async (id: number) => (await api.get(`${base}/batches/${id}`)).data.data as BatchDetail,

  /* settings */
  getSettings: async () => (await api.get(`${base}/settings`)).data.data as CertSettings,
  saveSettings: async (s: CertSettings) => (await api.put(`${base}/settings`, s)).data.data as CertSettings,
  storageStatus: async () =>
    (await api.get(`${base}/storage-status`, { params: { write: true }, timeout: 30000 })).data.data as StorageStatus,
  importProfiles: async (dryRun: boolean) =>
    (await api.post(`${base}/setup/import`, null, { params: { dryRun }, timeout: 60000 })).data as ImportResult,
};

export interface BulkBody {
  requestKey: string;
  fileName?: string;
  companyLogoId?: number | null;
  defaultProjectId?: number | null;
  signatoryId: number | null;
  sealKey?: string;
  defaultProgramType: string;
  rows: BulkRow[];
  acceptedDuplicateRows?: number[];
  skippedRows?: { rowNumber: number; studentName?: string; reason?: string }[];
}

export interface StorageStatus {
  configured: boolean;
  container: string;
  reachable: boolean;
  access: string;
  writable: boolean | null;
  problem?: string | null;
}

export interface ImportResult {
  dryRun: boolean;
  found: number;
  imported: { kind: string; name: string; key: string; active: boolean; code?: string; designation?: string }[];
  skipped: { kind: string; name: string; reason: string }[];
}

/** Generic CRUD for the three master tables (logos / projects / signatories). */
function master<T>(path: string) {
  const url = `${base}/${path}`;
  return {
    list: async (params: { page: number; pageSize: number; search?: string; status?: string }) =>
      (await api.get(url, { params: clean(params) })).data.data as Paged<T>,
    create: async (form: FormData) => (await api.post(url, form, multipart)).data.data as T,
    update: async (id: number, form: FormData) => (await api.put(`${url}/${id}`, form, multipart)).data.data as T,
    action: async (id: number, action: "default" | "activate" | "deactivate" | "archive" | "restore") =>
      (await api.post(`${url}/${id}/${action}`)).data.data as T,
  };
}

export const logosApi = master<LogoItem>("logos");
export const projectsApi = master<ProjectItem>("projects");
export const signatoriesApi = master<SignatoryItem>("signatories");

export type { BatchReportRow };
