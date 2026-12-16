import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import axios from "axios";
import { CheckCircle2, Copy, Download, ExternalLink, FilePlus2, Loader2, Plus, RefreshCcw } from "lucide-react";
import toast from "react-hot-toast";

import { certApi } from "../../api/certApi";
import {
  brandingOf, emptyCertificateForm, validateCertificateForm, verifyUrl,
  type AdminCertificate, type CertificateForm,
} from "../../api/certificates";
import { downloadCertificatePdf } from "../../certificates/pdf";
import { useSettings } from "../../context/SettingsContext";
import { apiError } from "../auth";
import CertificateFormFields, { FormPreview, type FormErrors } from "./CertificateFormFields";
import { btnGhost, btnNavy, btnPrimary, ConfirmDialog, PageHeader, Spinner } from "./ui";
import { useCertOptions } from "./useOptions";

function GenerateCertificate() {
  const { options, error, loading, reload } = useCertOptions();
  const { settings } = useSettings();
  const [form, setForm] = useState<CertificateForm>(emptyCertificateForm());
  const [errors, setErrors] = useState<FormErrors>({});
  const [saving, setSaving] = useState(false);
  const [issued, setIssued] = useState<AdminCertificate | null>(null);
  const [duplicate, setDuplicate] = useState<{ message: string; ids: string[] } | null>(null);
  const [pdfBusy, setPdfBusy] = useState(false);
  const seeded = useRef(false);
  const top = useRef<HTMLDivElement>(null);

  const defaults = (): CertificateForm => ({
    ...emptyCertificateForm(options?.settings.defaultProgramType ?? "Internship"),
    companyLogoId: options?.logos.find((l) => l.isDefault)?.id ?? null,
    signatoryId: options?.signatories.find((s) => s.isDefault)?.id ?? null,
  });

  // Pre-select the default logo and signatory (and the default program type) once the options arrive.
  useEffect(() => {
    if (!options || seeded.current) return;
    seeded.current = true;
    setForm(defaults());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [options]);

  const branding = useMemo(() => brandingOf(options?.settings), [options]);

  const submit = async (confirmDuplicate = false) => {
    const problem = validateCertificateForm(form);
    if (problem) {
      const map: FormErrors = {};
      if (/student name/i.test(problem)) map.studentName = problem;
      else if (/college/i.test(problem)) map.college = problem;
      else if (/email/i.test(problem)) map.studentEmail = problem;
      else if (/project/i.test(problem)) map.projectId = problem;
      else if (/domain/i.test(problem)) map.domain = problem;
      else if (/technology/i.test(problem)) map.techStack = problem;
      else if (/start/i.test(problem)) map.startDate = problem;
      else if (/end date/i.test(problem)) map.endDate = problem;
      else if (/issue/i.test(problem)) map.issueDate = problem;
      else if (/signatory/i.test(problem)) map.signatoryId = problem;
      setErrors(map);
      toast.error(problem);
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      const cert = await certApi.create(form, confirmDuplicate);
      setDuplicate(null);
      setIssued(cert);
      toast.success(`Certificate ${cert.certificateId} created.`);
      top.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (e) {
      if (axios.isAxiosError(e) && e.response?.status === 409 && e.response.data?.code === "POSSIBLE_DUPLICATE") {
        setDuplicate({ message: e.response.data.message, ids: e.response.data.duplicates ?? [] });
      } else {
        toast.error(apiError(e, "Unable to create the certificate."));
      }
    } finally {
      setSaving(false);
    }
  };

  const another = () => {
    // Keep the common choices (type, logo, project, signatory, dates); clear the person.
    setForm((f) => ({ ...f, studentName: "", studentEmail: "", registrationNumber: "" }));
    setIssued(null);
    setErrors({});
  };

  if (loading && !options) return <Spinner label="Loading logos, projects and signatories…" />;
  if (!options) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-center text-sm font-semibold text-red-700">
        {error}
        <div className="mt-3"><button className={btnGhost} onClick={reload}><RefreshCcw size={14} /> Try again</button></div>
      </div>
    );
  }

  return (
    <div className="space-y-5" ref={top}>
      <PageHeader
        icon={<FilePlus2 size={11} />}
        title="Generate Certificate"
        subtitle="Choose the student, project and signatory. Logos, signature and seal come from your saved Azure assets, so nothing is uploaded again."
      />

      {issued && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5" role="status">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 flex-none text-emerald-600" size={26} />
              <div>
                <h2 className="text-base font-extrabold text-emerald-800">Certificate created for {issued.studentName}</h2>
                <p className="mt-0.5 text-sm text-emerald-900/80">Certificate ID <b>{issued.certificateId}</b>. Anyone can verify it with this ID or the QR code.</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                className={btnNavy}
                disabled={pdfBusy}
                onClick={async () => {
                  setPdfBusy(true);
                  try { await downloadCertificatePdf(issued, { branding, email: settings.email }); }
                  catch (e) { toast.error(e instanceof Error ? e.message : "Unable to build the PDF."); }
                  finally { setPdfBusy(false); }
                }}
              >
                {pdfBusy ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />} Download PDF
              </button>
              <button className={btnGhost} onClick={async () => {
                try { await navigator.clipboard.writeText(verifyUrl(issued.certificateId, branding)); toast.success("Verification link copied."); }
                catch { toast.error("Unable to copy."); }
              }}><Copy size={15} /> Copy link</button>
              <a className={btnGhost} href={verifyUrl(issued.certificateId, branding)} target="_blank" rel="noreferrer"><ExternalLink size={15} /> Open verify page</a>
              <button className={btnPrimary} onClick={another}><Plus size={15} /> Issue another</button>
              <Link className={btnGhost} to="/admin/certificates">All certificates</Link>
            </div>
          </div>
        </div>
      )}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
        <div className="min-w-0 space-y-4">
          <CertificateFormFields form={form} setForm={setForm} options={options} errors={errors} disabled={saving} />
          <div className="sticky bottom-0 z-10 -mx-1 flex flex-wrap items-center justify-end gap-2 rounded-xl border border-slate-200 bg-white/95 p-3 shadow-lg backdrop-blur">
            <button className={btnGhost} disabled={saving} onClick={() => { setForm(defaults()); setErrors({}); setIssued(null); }}>
              Reset form
            </button>
            <button className={btnPrimary} disabled={saving} onClick={() => submit(false)}>
              {saving ? <Loader2 size={16} className="animate-spin" /> : <FilePlus2 size={16} />} Issue certificate
            </button>
          </div>
        </div>

        <div className="min-w-0">
          <div className="xl:sticky xl:top-24">
            <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-600">Live preview</h3>
            <FormPreview form={form} options={options} />
            <p className="mt-1 text-[11px] text-slate-400">The preview uses the same design as the PDF and the public verification page. The final certificate ID and QR code are created when you issue it.</p>
          </div>
        </div>
      </div>

      {duplicate && (
        <ConfirmDialog
          title="Possible duplicate"
          message={<>{duplicate.message}{duplicate.ids.length > 0 && <> Existing: <b>{duplicate.ids.slice(0, 3).join(", ")}</b>.</>} Do you still want to issue another certificate?</>}
          confirmLabel="Issue anyway"
          busy={saving}
          onCancel={() => setDuplicate(null)}
          onConfirm={() => submit(true)}
        />
      )}
    </div>
  );
}

export default GenerateCertificate;
