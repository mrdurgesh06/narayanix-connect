import { useRef, useState, type ReactNode } from "react";
import { ImagePlus, Loader2, X } from "lucide-react";
import toast from "react-hot-toast";

import api from "../api/api";
import { apiError } from "./auth";
import {
  calcDuration,
  emptyCertificateInput,
  validateCertificateInput,
  type AdminCertificate,
  type CertificateInput,
} from "../api/certificates";

const SIGNER_KEY = "nxcSigner"; // remembers the last signer so it is not typed again and again

export function loadSigner(): { name: string; designation: string } {
  try {
    const raw = localStorage.getItem(SIGNER_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    /* ignore */
  }
  return { name: "", designation: "" };
}

export function saveSigner(name: string, designation: string) {
  try {
    localStorage.setItem(SIGNER_KEY, JSON.stringify({ name, designation }));
  } catch {
    /* ignore */
  }
}

export const inputClass =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-navy-950 outline-none focus:border-navy-600 focus:ring-2 focus:ring-navy-100";

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-600">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-slate-400">{hint}</span>}
    </label>
  );
}

/** Upload one project logo; returns its URL via onUploaded. */
export function LogoUpload({
  url,
  onUploaded,
  onClear,
}: {
  url: string;
  onUploaded: (url: string) => void;
  onClear: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const upload = async (file: File) => {
    const form = new FormData();
    form.append("image", file);
    setBusy(true);
    try {
      const res = await api.post("/admin/certificates/project-logo", form, {
        headers: { "Content-Type": "multipart/form-data" },
        timeout: 60000,
      });
      onUploaded(res.data.image);
    } catch (error) {
      toast.error(apiError(error, "Unable to upload the logo."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex items-center gap-3">
      <div className="flex h-14 w-24 flex-none items-center justify-center overflow-hidden rounded-lg border border-dashed border-slate-300 bg-slate-50">
        {url ? <img src={url} alt="Project logo" className="max-h-full max-w-full object-contain" /> : <ImagePlus size={20} className="text-slate-400" />}
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => input.current?.click()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-bold text-navy-900 hover:bg-slate-50 disabled:opacity-60"
        >
          {busy && <Loader2 size={12} className="animate-spin" />}
          {url ? "Change logo" : "Upload logo"}
        </button>
        {url && (
          <button type="button" onClick={onClear} className="rounded-lg px-3 py-1.5 text-xs font-bold text-red-600 hover:bg-red-50">
            Remove
          </button>
        )}
      </div>
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) upload(file);
        }}
      />
    </div>
  );
}

type Props = {
  /** Set to edit an existing certificate; leave out to create a new one. */
  certificate?: AdminCertificate | null;
  onClose: () => void;
  onSaved: () => void;
};

function CertificateFormModal({ certificate, onClose, onSaved }: Props) {
  const editing = Boolean(certificate);
  const signer = loadSigner();

  const [form, setForm] = useState<CertificateInput>(() =>
    certificate
      ? {
          programType: certificate.programType,
          studentName: certificate.studentName,
          studentEmail: certificate.studentEmail ?? "",
          college: certificate.college,
          domain: certificate.domain,
          techStack: certificate.techStack,
          projectName: certificate.projectName,
          projectDescription: certificate.projectDescription ?? "",
          projectLogoUrl: certificate.projectLogoUrl ?? "",
          startDate: certificate.startDate,
          endDate: certificate.endDate,
          issueDate: certificate.issueDate,
          duration: certificate.duration ?? "",
          signerName: certificate.signerName,
          signerDesignation: certificate.signerDesignation,
        }
      : { ...emptyCertificateInput(), signerName: signer.name, signerDesignation: signer.designation }
  );
  const [saving, setSaving] = useState(false);

  const set = <K extends keyof CertificateInput>(key: K, value: CertificateInput[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();

    const problem = validateCertificateInput(form);
    if (problem) {
      toast.error(problem);
      return;
    }

    setSaving(true);
    try {
      if (certificate) {
        await api.put(`/admin/certificates/${certificate.id}`, form);
        toast.success("Certificate updated.");
      } else {
        await api.post("/admin/certificates", form);
        toast.success("Certificate created.");
      }
      saveSigner(form.signerName.trim(), form.signerDesignation.trim());
      onSaved();
    } catch (error) {
      toast.error(apiError(error, "Unable to save the certificate."));
    } finally {
      setSaving(false);
    }
  };

  const autoDuration = calcDuration(form.startDate, form.endDate);

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-navy-950/60 p-4 backdrop-blur-sm">
      <form onSubmit={submit} className="my-6 w-full max-w-3xl rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-lg font-extrabold text-navy-950">
              {editing ? "Edit Certificate" : "New Certificate"}
            </h2>
            {certificate && <p className="text-xs font-semibold text-slate-500">{certificate.certificateId}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100">
            <X size={18} />
          </button>
        </div>

        <div className="grid gap-4 px-6 py-5 sm:grid-cols-2">
          <Field label="Program type *">
            <select className={inputClass} value={form.programType} onChange={(e) => set("programType", e.target.value)}>
              <option>Internship</option>
              <option>Training</option>
            </select>
          </Field>
          <Field label="Student name *">
            <input className={inputClass} value={form.studentName} maxLength={150} onChange={(e) => set("studentName", e.target.value)} />
          </Field>
          <Field label="College / institute *">
            <input className={inputClass} value={form.college} maxLength={200} onChange={(e) => set("college", e.target.value)} />
          </Field>
          <Field label="Student email" hint="Optional. Private: never shown on the verify page.">
            <input type="email" className={inputClass} value={form.studentEmail} maxLength={256} onChange={(e) => set("studentEmail", e.target.value)} />
          </Field>
          <Field label={form.programType === "Training" ? "Training course / domain *" : "Internship domain *"}>
            <input className={inputClass} value={form.domain} maxLength={150} placeholder="Full-Stack Development" onChange={(e) => set("domain", e.target.value)} />
          </Field>
          <Field label="Tech stack *">
            <input className={inputClass} value={form.techStack} maxLength={300} placeholder="React, Node.js, MongoDB" onChange={(e) => set("techStack", e.target.value)} />
          </Field>
          <Field label="Project name *">
            <input className={inputClass} value={form.projectName} maxLength={150} placeholder="SCORAM" onChange={(e) => set("projectName", e.target.value)} />
          </Field>
          <Field label="Project description" hint="Optional, e.g. an Education Technology Platform">
            <input className={inputClass} value={form.projectDescription} maxLength={200} onChange={(e) => set("projectDescription", e.target.value)} />
          </Field>

          <div className="sm:col-span-2">
            <Field label="Project logo" hint="Optional (PNG / JPG / WEBP, max 3 MB). Shown top-right on the certificate.">
              <LogoUpload url={form.projectLogoUrl} onUploaded={(u) => set("projectLogoUrl", u)} onClear={() => set("projectLogoUrl", "")} />
            </Field>
          </div>

          <Field label="Start date *">
            <input type="date" className={inputClass} value={form.startDate} onChange={(e) => set("startDate", e.target.value)} />
          </Field>
          <Field label="End date *">
            <input type="date" className={inputClass} value={form.endDate} onChange={(e) => set("endDate", e.target.value)} />
          </Field>
          <Field label="Issue date" hint="Empty = today">
            <input type="date" className={inputClass} value={form.issueDate} onChange={(e) => set("issueDate", e.target.value)} />
          </Field>
          <Field label="Duration" hint={autoDuration ? `Empty = calculated: ${autoDuration}` : "Empty = calculated from the dates"}>
            <input className={inputClass} value={form.duration} maxLength={50} placeholder={autoDuration || "3 Months"} onChange={(e) => set("duration", e.target.value)} />
          </Field>
          <Field label="Signer name *">
            <input className={inputClass} value={form.signerName} maxLength={100} onChange={(e) => set("signerName", e.target.value)} />
          </Field>
          <Field label="Signer designation *">
            <input className={inputClass} value={form.signerDesignation} maxLength={100} placeholder="Director" onChange={(e) => set("signerDesignation", e.target.value)} />
          </Field>
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-200 px-6 py-4">
          <button type="button" onClick={onClose} className="rounded-lg px-4 py-2 text-sm font-bold text-slate-600 hover:bg-slate-100">
            Cancel
          </button>
          <button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-navy-900 px-5 py-2 text-sm font-bold text-white hover:bg-navy-800 disabled:opacity-60">
            {saving && <Loader2 size={14} className="animate-spin" />}
            {editing ? "Save changes" : "Create certificate"}
          </button>
        </div>
      </form>
    </div>
  );
}

export default CertificateFormModal;
