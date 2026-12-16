import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Award, Ban, Copy, Download, ExternalLink, Eye, History, Loader2, Pencil, RefreshCw, Search, Trash2, Undo2, Wrench,
} from "lucide-react";
import toast from "react-hot-toast";

import { certApi } from "../../api/certApi";
import {
  brandingOf, calcDuration, formatDate, verifyUrl,
  type AdminCertificate, type AuditEntry, type CertificateForm, type CertOptions,
} from "../../api/certificates";
import { downloadCertificatePdf } from "../../certificates/pdf";
import { useSettings } from "../../context/SettingsContext";
import { useAdminAuth } from "../AdminAuthContext";
import { PERMISSIONS, apiError } from "../auth";
import CertificateFormFields, { FormPreview, resolveDraft, type FormErrors } from "./CertificateFormFields";
import CertificatePreview, { keysOf } from "./Preview";
import { ThumbSelect } from "./pickers";
import {
  Badge, btnGhost, btnPrimary, ConfirmDialog, EmptyState, Field, inputClass, Modal, PageHeader, Pagination, Spinner, useDebounced,
} from "./ui";
import { useCertOptions } from "./useOptions";

const PAGE_SIZE = 15;
const small = btnGhost + " !px-2 !py-1.5 !text-xs";

const toForm = (c: AdminCertificate): CertificateForm => ({
  studentName: c.studentName,
  studentEmail: c.studentEmail ?? "",
  college: c.college,
  registrationNumber: c.registrationNumber ?? "",
  programType: c.programType,
  domain: c.domain,
  techStack: c.techStack,
  startDate: c.startDate,
  endDate: c.endDate,
  issueDate: c.issueDate,
  // Only keep a duration that was typed by hand; an automatic one is recalculated when the dates change.
  duration: c.duration && c.duration !== calcDuration(c.startDate, c.endDate) ? c.duration : "",
  companyLogoId: null,
  projectId: null,
  signatoryId: null,
  sealKey: "",
});

function AllCertificates() {
  const { can } = useAdminAuth();
  const { settings } = useSettings();
  const canIssue = can(PERMISSIONS.certificatesCreate) || can(PERMISSIONS.certificatesEdit);
  const canEdit = can(PERMISSIONS.certificatesEdit);
  const canDelete = can(PERMISSIONS.certificatesDelete);
  const { options } = useCertOptions();
  const branding = useMemo(() => brandingOf(options?.settings), [options]);

  const [params, setParams] = useSearchParams();
  const batchId = params.get("batch") ? Number(params.get("batch")) : null;

  const [items, setItems] = useState<AdminCertificate[]>([]);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState({ total: 0, internship: 0, training: 0, revoked: 0, needsRepair: 0 });
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [type, setType] = useState("");
  const [status, setStatus] = useState("");
  const [projectId, setProjectId] = useState("");
  const [needsRepair, setNeedsRepair] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const debounced = useDebounced(search);
  const seq = useRef(0);

  const [viewing, setViewing] = useState<AdminCertificate | null>(null);
  const [editing, setEditing] = useState<AdminCertificate | null>(null);
  const [repairing, setRepairing] = useState<AdminCertificate | null>(null);
  const [revoking, setRevoking] = useState<AdminCertificate | null>(null);
  const [deleting, setDeleting] = useState<AdminCertificate | null>(null);
  const [busy, setBusy] = useState(false);
  const [pdfFor, setPdfFor] = useState<string | null>(null);

  const load = useCallback(async () => {
    const mine = ++seq.current;
    setLoading(true);
    try {
      const res = await certApi.list({
        page, pageSize: PAGE_SIZE, search: debounced.trim(), type, status,
        projectId: projectId ? Number(projectId) : null, batchId, needsRepair,
      });
      if (mine !== seq.current) return;
      setItems(res.data.items);
      setTotal(res.data.total);
      setCounts(res.counts);
      setError(null);
    } catch (e) {
      if (mine === seq.current) setError(apiError(e, "Unable to load certificates."));
    } finally {
      if (mine === seq.current) setLoading(false);
    }
  }, [page, debounced, type, status, projectId, batchId, needsRepair]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => setPage(1), [debounced, type, status, projectId, batchId, needsRepair]);

  const download = async (c: AdminCertificate) => {
    setPdfFor(c.certificateId);
    try { await downloadCertificatePdf(c, { branding, email: settings.email }); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Unable to build the PDF."); }
    finally { setPdfFor(null); }
  };

  const copyLink = async (c: AdminCertificate) => {
    try { await navigator.clipboard.writeText(verifyUrl(c.certificateId, branding)); toast.success("Verification link copied."); }
    catch { toast.error("Unable to copy."); }
  };

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try { await fn(); toast.success(ok); await load(); return true; }
    catch (e) { toast.error(apiError(e, "That did not work.")); return false; }
    finally { setBusy(false); }
  };

  const stat = (label: string, value: number, onClick?: () => void, active?: boolean) => (
    <button
      key={label}
      onClick={onClick}
      disabled={!onClick}
      className={`rounded-xl border px-4 py-3 text-center transition ${active ? "border-gold-400 bg-gold-500/20" : "border-white/10 bg-white/[0.06]"} ${onClick ? "hover:bg-white/10" : ""}`}
    >
      <div className="text-xl font-extrabold text-white">{value}</div>
      <div className="text-[10px] text-white/50">{label}</div>
    </button>
  );

  return (
    <div className="space-y-5">
      <PageHeader
        icon={<Award size={11} />}
        title="All Certificates"
        subtitle="Every internship and training certificate. Search, preview, edit, repair images, download the PDF or revoke."
        actions={
          <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-5">
            {stat("Total", counts.total, () => { setType(""); setStatus(""); setNeedsRepair(false); }, !type && !status && !needsRepair)}
            {stat("Internship", counts.internship, () => setType("Internship"), type === "Internship")}
            {stat("Training", counts.training, () => setType("Training"), type === "Training")}
            {stat("Revoked", counts.revoked, () => setStatus("Revoked"), status === "Revoked")}
            {stat("Missing images", counts.needsRepair, counts.needsRepair ? () => setNeedsRepair((v) => !v) : undefined, needsRepair)}
          </div>
        }
      />

      <div className="rounded-xl border border-navy-950/5 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1 lg:max-w-sm">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input className={inputClass + " pl-9"} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search ID, student, college, project, email…" aria-label="Search certificates" />
          </div>
          <select className={inputClass + " !w-auto"} value={type} onChange={(e) => setType(e.target.value)} aria-label="Program">
            <option value="">All programs</option>
            <option value="Internship">Internship</option>
            <option value="Training">Training</option>
          </select>
          <select className={inputClass + " !w-auto"} value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
            <option value="">All status</option>
            <option value="Active">Active</option>
            <option value="Revoked">Revoked</option>
          </select>
          <select className={inputClass + " !w-auto max-w-[200px]"} value={projectId} onChange={(e) => setProjectId(e.target.value)} aria-label="Project">
            <option value="">All projects</option>
            {options?.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <button className={btnGhost + " !px-2.5"} onClick={load} aria-label="Refresh"><RefreshCw size={15} /></button>
        </div>
        {(batchId || needsRepair) && (
          <div className="mt-3 flex flex-wrap gap-2 text-xs">
            {batchId && (
              <button className="rounded-full bg-navy-900 px-3 py-1 font-bold text-white" onClick={() => { params.delete("batch"); setParams(params); }}>Batch #{batchId} ✕</button>
            )}
            {needsRepair && <button className="rounded-full bg-amber-500 px-3 py-1 font-bold text-white" onClick={() => setNeedsRepair(false)}>Missing images ✕</button>}
          </div>
        )}

        <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full min-w-[960px] text-left text-sm">
            <thead className="bg-slate-100 text-[11px] uppercase tracking-wide text-slate-600">
              <tr>
                <th className="px-3 py-2.5">Certificate</th>
                <th className="px-3 py-2.5">Student</th>
                <th className="px-3 py-2.5">Program</th>
                <th className="px-3 py-2.5">Project</th>
                <th className="px-3 py-2.5">Duration</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading && items.length === 0 && <tr><td colSpan={7}><Spinner label="Loading certificates…" /></td></tr>}
              {!loading && error && items.length === 0 && (
                <tr><td colSpan={7} className="px-3 py-10 text-center text-sm font-semibold text-red-600">{error} <button className="ml-2 underline" onClick={load}>Retry</button></td></tr>
              )}
              {!loading && !error && items.length === 0 && (
                <tr><td colSpan={7} className="p-4">
                  <EmptyState icon={<Award size={24} />} title={counts.total === 0 ? "No certificates yet" : "Nothing matches your filters"} text={counts.total === 0 ? "Generate a certificate or run a bulk batch to see it here." : "Try a different search or clear a filter."} />
                </td></tr>
              )}
              {items.map((c) => {
                const missing = !c.companyLogo || !c.signature;
                return (
                  <tr key={c.id} className={`border-t border-slate-100 align-top ${loading ? "opacity-60" : ""}`}>
                    <td className="px-3 py-3">
                      <div className="font-bold text-navy-950">{c.certificateId}</div>
                      <div className="text-xs text-slate-500">Issued {formatDate(c.issueDate)}</div>
                      {missing && <Badge tone="amber">Missing {[!c.companyLogo && "logo", !c.signature && "signature"].filter(Boolean).join(" & ")}</Badge>}
                    </td>
                    <td className="px-3 py-3">
                      <div className="font-semibold text-navy-950">{c.studentName}</div>
                      <div className="text-xs text-slate-500">{c.college}</div>
                      {c.studentEmail && <div className="text-xs text-slate-400">{c.studentEmail}</div>}
                    </td>
                    <td className="px-3 py-3">
                      <Badge tone={c.programType === "Training" ? "violet" : "sky"}>{c.programType}</Badge>
                      <div className="mt-1 text-xs text-slate-600">{c.domain}</div>
                    </td>
                    <td className="px-3 py-3">
                      <div className="font-semibold text-navy-950">{c.projectName}</div>
                      <div className="max-w-[220px] truncate text-xs text-slate-500" title={c.techStack}>{c.techStack}</div>
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-600">
                      {c.duration || calcDuration(c.startDate, c.endDate)}
                      <div className="text-slate-400">{formatDate(c.startDate)} - {formatDate(c.endDate)}</div>
                    </td>
                    <td className="px-3 py-3">
                      {c.status === "Active" ? <Badge tone="green">Active</Badge> : <Badge tone="red">Revoked</Badge>}
                      {c.status === "Revoked" && c.revokedReason && <div className="mt-1 max-w-[160px] text-[11px] text-slate-500">{c.revokedReason}</div>}
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        <button className={small} onClick={() => setViewing(c)} title="Preview and history"><Eye size={13} /> View</button>
                        {canIssue && (
                          <button className={small} onClick={() => download(c)} disabled={pdfFor === c.certificateId} title="Download PDF">
                            {pdfFor === c.certificateId ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />} PDF
                          </button>
                        )}
                        <button className={small} onClick={() => copyLink(c)} title="Copy verification link"><Copy size={13} /></button>
                        <a className={small} href={verifyUrl(c.certificateId, branding)} target="_blank" rel="noreferrer" title="Open public verification page"><ExternalLink size={13} /></a>
                        {canEdit && <button className={small} onClick={() => setEditing(c)} title="Edit"><Pencil size={13} /></button>}
                        {canEdit && <button className={small + (missing ? " !border-amber-400 !text-amber-700" : "")} onClick={() => setRepairing(c)} title="Repair images (logo, signature, seal)"><Wrench size={13} /></button>}
                        {canEdit && (c.status === "Active"
                          ? <button className={small} onClick={() => setRevoking(c)} title="Revoke"><Ban size={13} /></button>
                          : <button className={small} onClick={() => run(() => certApi.restore(c.id), "Certificate restored.")} title="Restore"><Undo2 size={13} /></button>)}
                        {canDelete && <button className={small + " !text-red-600"} onClick={() => setDeleting(c)} title="Delete"><Trash2 size={13} /></button>}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <Pagination page={page} pageSize={PAGE_SIZE} total={total} onPage={setPage} />
      </div>

      {viewing && <ViewModal cert={viewing} branding={branding} onClose={() => setViewing(null)} />}

      {editing && options && (
        <EditModal
          cert={editing}
          options={options}
          onClose={() => setEditing(null)}
          onSaved={(c) => { setEditing(null); toast.success(`${c.certificateId} updated.`); load(); }}
        />
      )}

      {repairing && options && (
        <RepairModal
          cert={repairing}
          options={options}
          onClose={() => setRepairing(null)}
          onSaved={() => { setRepairing(null); load(); }}
        />
      )}

      {revoking && (
        <ConfirmDialog
          danger
          busy={busy}
          title="Revoke certificate?"
          message={<>The public verification page for <b>{revoking.certificateId}</b> will show it as revoked. You can restore it later.</>}
          reasonLabel="Reason (optional)"
          confirmLabel="Revoke"
          onCancel={() => setRevoking(null)}
          onConfirm={async (reason) => { if (await run(() => certApi.revoke(revoking.id, reason), "Certificate revoked.")) setRevoking(null); }}
        />
      )}

      {deleting && (
        <ConfirmDialog
          danger
          busy={busy}
          title="Delete certificate permanently?"
          message={<>This permanently deletes <b>{deleting.certificateId}</b> ({deleting.studentName}); its verification link will stop working. Consider revoking instead. This cannot be undone.</>}
          confirmLabel="Delete permanently"
          onCancel={() => setDeleting(null)}
          onConfirm={async () => { if (await run(() => certApi.remove(deleting.id), "Certificate deleted.")) setDeleting(null); }}
        />
      )}
    </div>
  );
}

/* ---------------- view ---------------- */

function ViewModal({ cert, branding, onClose }: { cert: AdminCertificate; branding: ReturnType<typeof brandingOf>; onClose: () => void }) {
  const [audit, setAudit] = useState<AuditEntry[] | null>(null);
  const [auditError, setAuditError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    certApi.audit(cert.id).then((a) => !cancelled && setAudit(a)).catch((e) => !cancelled && setAuditError(apiError(e, "Unable to load the history.")));
    return () => { cancelled = true; };
  }, [cert.id]);

  return (
    <Modal title={`${cert.certificateId} · ${cert.studentName}`} size="xl" onClose={onClose}>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <CertificatePreview cert={cert} keys={keysOf(cert)} branding={branding} />
        <div className="min-w-0">
          <h3 className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-600"><History size={13} /> History</h3>
          {!audit && !auditError && <Spinner />}
          {auditError && <p className="text-sm font-semibold text-red-600">{auditError}</p>}
          {audit && audit.length === 0 && <p className="text-sm text-slate-500">No recorded changes.</p>}
          <ol className="space-y-2">
            {audit?.map((a) => (
              <li key={a.id} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                <div className="font-bold text-navy-950">{a.summary}</div>
                <div className="text-slate-500">{new Date(a.createdAt).toLocaleString()} · {a.adminName ?? "system"}</div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </Modal>
  );
}

/* ---------------- edit ---------------- */

function EditModal({ cert, options, onClose, onSaved }: { cert: AdminCertificate; options: CertOptions; onClose: () => void; onSaved: (c: AdminCertificate) => void }) {
  const [form, setForm] = useState<CertificateForm>(() => toForm(cert));
  const [errors, setErrors] = useState<FormErrors>({});
  const [saving, setSaving] = useState(false);

  const save = async () => {
    // Same required-field rules as the server; project / signatory may stay on "keep current".
    const next: FormErrors = {};
    if (!form.studentName.trim()) next.studentName = "Student name is required.";
    if (!form.college.trim()) next.college = "College / institute is required.";
    if (!form.domain.trim()) next.domain = "Domain is required.";
    if (!form.techStack.trim()) next.techStack = "Technology stack is required.";
    if (!form.startDate) next.startDate = "Start date is required.";
    if (!form.endDate) next.endDate = "End date is required.";
    else if (form.startDate && form.endDate < form.startDate) next.endDate = "End date cannot be before the start date.";
    setErrors(next);
    if (Object.keys(next).length) return;

    setSaving(true);
    try { onSaved(await certApi.update(cert.id, form)); }
    catch (e) { toast.error(apiError(e, "Unable to update the certificate.")); }
    finally { setSaving(false); }
  };

  return (
    <Modal
      title={`Edit ${cert.certificateId}`}
      size="xl"
      busy={saving}
      onClose={onClose}
      footer={
        <>
          <span className="mr-auto text-xs text-slate-500">The certificate ID, QR code and verification link do not change.</span>
          <button className={btnGhost} onClick={onClose} disabled={saving}>Cancel</button>
          <button className={btnPrimary} onClick={save} disabled={saving}>{saving && <Loader2 size={15} className="animate-spin" />} Save changes</button>
        </>
      }
    >
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <CertificateFormFields form={form} setForm={setForm} options={options} errors={errors} current={cert} disabled={saving} />
        <div className="min-w-0">
          <div className="xl:sticky xl:top-0">
            <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-600">Preview</h3>
            <FormPreview form={form} options={options} current={cert} />
          </div>
        </div>
      </div>
    </Modal>
  );
}

/* ---------------- repair images ---------------- */

function RepairModal({ cert, options, onClose, onSaved }: { cert: AdminCertificate; options: CertOptions; onClose: () => void; onSaved: () => void }) {
  const [logoId, setLogoId] = useState<number | null>(null);
  const [projectId, setProjectId] = useState<number | null>(null);
  const [signatoryId, setSignatoryId] = useState<number | null>(null);
  const [sealKey, setSealKey] = useState("");
  const [updateText, setUpdateText] = useState(false);
  const [saving, setSaving] = useState(false);

  const form = useMemo<CertificateForm>(() => ({ ...toForm(cert), companyLogoId: logoId, projectId, signatoryId, sealKey }), [cert, logoId, projectId, signatoryId, sealKey]);
  const { cert: draft, keys } = useMemo(() => resolveDraft(form, options, cert), [form, options, cert]);
  const nothing = !logoId && !projectId && !signatoryId && !sealKey;

  const save = async () => {
    setSaving(true);
    try {
      await certApi.repair(cert.id, {
        companyLogoId: logoId ?? undefined, projectId: projectId ?? undefined, signatoryId: signatoryId ?? undefined,
        sealKey: sealKey || undefined, updateProjectText: projectId ? updateText : undefined,
      });
      toast.success("Images updated. The certificate ID and QR code are unchanged.");
      onSaved();
    } catch (e) {
      toast.error(apiError(e, "Unable to update the certificate images."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={`Repair images · ${cert.certificateId}`}
      size="xl"
      busy={saving}
      onClose={onClose}
      footer={
        <>
          <button className={btnGhost} onClick={onClose} disabled={saving}>Cancel</button>
          <button className={btnPrimary} onClick={save} disabled={saving || nothing}>{saving && <Loader2 size={15} className="animate-spin" />} Apply selected images</button>
        </>
      }
    >
      <p className="mb-4 rounded-lg bg-navy-50 px-3 py-2 text-xs text-navy-900">
        Select saved assets to attach to this certificate. Only what you select changes; the certificate ID, QR code and verification link stay exactly the same. The change is recorded in the history.
      </p>
      <div className="grid gap-5 xl:grid-cols-2">
        <div className="space-y-4">
          <Field label="Company logo" hint={cert.companyLogo ? "Has a logo. Select to replace." : "This certificate has no stored logo."}>
            <ThumbSelect
              options={options.logos.map((l) => ({ value: String(l.id), label: l.name, badge: l.isDefault ? "Default" : undefined, thumb: { kind: "company", key: l.imageKey } }))}
              value={logoId ? String(logoId) : ""} onChange={(v) => setLogoId(v ? Number(v) : null)} placeholder="Keep as is" emptyLabel="Keep as is"
            />
          </Field>
          <Field label="Project logo" hint="Selecting a project also attaches its logo.">
            <ThumbSelect
              options={options.projects.map((p) => ({ value: String(p.id), label: p.name, sublabel: p.code, thumb: { kind: "project", key: p.logoKey } }))}
              value={projectId ? String(projectId) : ""} onChange={(v) => setProjectId(v ? Number(v) : null)} placeholder="Keep as is" emptyLabel="Keep as is"
            />
          </Field>
          {projectId && (
            <label className="flex items-center gap-2 text-xs font-semibold text-navy-950">
              <input type="checkbox" className="h-4 w-4 accent-navy-700" checked={updateText} onChange={(e) => setUpdateText(e.target.checked)} />
              Also replace the project name and description printed on the certificate
            </label>
          )}
          <Field label="Authorized signatory" hint="Replaces the signer name, designation, signature and seal.">
            <ThumbSelect
              options={options.signatories.map((s) => ({ value: String(s.id), label: s.fullName, sublabel: s.designation, thumb: { kind: "signature", key: s.signatureKey } }))}
              value={signatoryId ? String(signatoryId) : ""} onChange={(v) => { setSignatoryId(v ? Number(v) : null); setSealKey(""); }} placeholder="Keep as is" emptyLabel="Keep as is"
            />
          </Field>
          <Field label="Company seal">
            <ThumbSelect
              searchable={false}
              options={[
                { value: "", label: signatoryId ? "Signatory's own seal" : "Keep as is" },
                { value: "none", label: "No seal" },
                ...options.seals.map((s) => ({ value: s.key, label: s.label, thumb: { kind: "seal" as const, key: s.key } })),
              ]}
              value={sealKey} onChange={setSealKey}
            />
          </Field>
        </div>
        <div className="min-w-0">
          <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-600">Result preview</h3>
          <CertificatePreview cert={{ ...draft, studentName: cert.studentName, college: cert.college, startDate: cert.startDate, endDate: cert.endDate, issueDate: cert.issueDate, duration: cert.duration, domain: cert.domain, techStack: cert.techStack, projectName: projectId && updateText ? draft.projectName : cert.projectName, projectDescription: projectId && updateText ? draft.projectDescription : cert.projectDescription }} keys={keys} branding={brandingOf(options.settings)} />
        </div>
      </div>
    </Modal>
  );
}

export default AllCertificates;
