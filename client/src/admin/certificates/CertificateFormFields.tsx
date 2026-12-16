import { useMemo } from "react";

import {
  brandingOf, calcDuration, todayIso,
  type AdminCertificate, type CertificateForm, type CertOptions, type PublicCertificate,
} from "../../api/certificates";
import { ThumbSelect, type ThumbOption } from "./pickers";
import { Field, inputClass } from "./ui";
import CertificatePreview, { keysOf, type PreviewKeys } from "./Preview";

export type FormErrors = Partial<Record<keyof CertificateForm, string>>;

/** Everything the preview needs, resolved from the selected master records (or, when editing, the saved certificate). */
export function resolveDraft(form: CertificateForm, options: CertOptions, current?: AdminCertificate | null) {
  const project = options.projects.find((p) => p.id === form.projectId) ?? null;
  const signatory = options.signatories.find((s) => s.id === form.signatoryId) ?? null;
  const logo = form.companyLogoId
    ? options.logos.find((l) => l.id === form.companyLogoId) ?? null
    : current ? null : options.logos.find((l) => l.isDefault) ?? null;

  let sealKey: string | null;
  if (form.sealKey === "none") sealKey = null;
  else if (form.sealKey) sealKey = form.sealKey;
  else sealKey = signatory ? signatory.sealKey : current ? current.companySeal : null;

  const keys: PreviewKeys = {
    company: logo ? logo.imageKey : current?.companyLogo ?? null,
    project: project ? project.logoKey : current?.projectLogoUrl ?? null,
    signature: signatory ? signatory.signatureKey : current?.signature ?? null,
    seal: sealKey,
  };

  const cert: PublicCertificate = {
    certificateId: current?.certificateId ?? "NXC-INT-PREVIEW",
    programType: form.programType,
    studentName: form.studentName.trim() || "Student Name",
    college: form.college.trim() || "College / Institute",
    domain: form.domain.trim() || project?.defaultDomain || current?.domain || "Domain",
    techStack: form.techStack.trim() || project?.techStack || current?.techStack || "Technology Stack",
    projectName: project?.name ?? current?.projectName ?? "Project Name",
    projectDescription: project ? project.description : current?.projectDescription ?? null,
    companyLogo: null,
    signature: null,
    projectLogoUrl: null,
    companySeal: null,
    startDate: form.startDate || "2026-01-01",
    endDate: form.endDate || "2026-03-31",
    issueDate: form.issueDate || todayIso(),
    duration: form.duration.trim() || null,
    signerName: signatory?.fullName ?? current?.signerName ?? "Authorized Signatory",
    signerDesignation: signatory?.designation ?? current?.signerDesignation ?? "Designation",
    status: "Active",
  };
  return { cert, keys, project, signatory, logo };
}

type Props = {
  form: CertificateForm;
  setForm: (updater: (f: CertificateForm) => CertificateForm) => void;
  options: CertOptions;
  errors: FormErrors;
  /** When editing, empty branding selects mean "keep what the certificate has". */
  current?: AdminCertificate | null;
  disabled?: boolean;
};

const section = "rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5";
const sectionTitle = "mb-4 flex items-center gap-2 text-sm font-extrabold text-navy-950";
const badge = "flex h-6 w-6 items-center justify-center rounded-full bg-gold-500 text-xs font-black text-navy-950";

export default function CertificateFormFields({ form, setForm, options, errors, current, disabled }: Props) {
  const set = <K extends keyof CertificateForm>(key: K, value: CertificateForm[K]) => setForm((f) => ({ ...f, [key]: value }));
  const editing = Boolean(current);
  const autoDuration = calcDuration(form.startDate, form.endDate);

  const logoOptions = useMemo<ThumbOption[]>(
    () => options.logos.map((l) => ({ value: String(l.id), label: l.name, badge: l.isDefault ? "Default" : undefined, thumb: { kind: "company", key: l.imageKey } })),
    [options.logos]
  );
  const projectOptions = useMemo<ThumbOption[]>(
    () => options.projects.map((p) => ({ value: String(p.id), label: p.name, sublabel: [p.code, p.techStack].filter(Boolean).join(" · "), thumb: { kind: "project", key: p.logoKey } })),
    [options.projects]
  );
  const signatoryOptions = useMemo<ThumbOption[]>(
    () => options.signatories.map((s) => ({ value: String(s.id), label: s.fullName, sublabel: s.designation, badge: s.isDefault ? "Default" : undefined, thumb: { kind: "signature", key: s.signatureKey } })),
    [options.signatories]
  );
  const signatory = options.signatories.find((s) => s.id === form.signatoryId);
  const sealOptions = useMemo<ThumbOption[]>(
    () => [
      {
        value: "",
        label: editing && !signatory ? "Keep the certificate's current seal" : "Signatory's own seal",
        sublabel: signatory ? (signatory.sealKey ? "Added automatically with the signatory" : "This signatory has no seal") : undefined,
        thumb: signatory?.sealKey ? { kind: "seal", key: signatory.sealKey } : undefined,
      },
      { value: "none", label: "No seal" },
      ...options.seals.map((s) => ({ value: s.key, label: s.label, thumb: { kind: "seal" as const, key: s.key } })),
    ],
    [options.seals, signatory, editing]
  );

  const selectProject = (value: string) => {
    const id = value ? Number(value) : null;
    const project = options.projects.find((p) => p.id === id);
    // Selecting a project fills in its default domain and tech stack (both stay editable).
    setForm((f) => ({
      ...f,
      projectId: id,
      domain: project?.defaultDomain || f.domain,
      techStack: project?.techStack || f.techStack,
    }));
  };

  const selectSignatory = (value: string) => setForm((f) => ({ ...f, signatoryId: value ? Number(value) : null, sealKey: "" }));

  return (
    <div className="space-y-4">
      {/* A - student */}
      <section className={section} aria-labelledby="sec-a">
        <h3 id="sec-a" className={sectionTitle}><span className={badge}>A</span> Student details</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Student name" required error={errors.studentName}>
            <input className={inputClass} disabled={disabled} value={form.studentName} maxLength={150} onChange={(e) => set("studentName", e.target.value)} placeholder="As it should appear on the certificate" />
          </Field>
          <Field label="Student email" error={errors.studentEmail} hint="Private: never shown on the public verification page.">
            <input type="email" className={inputClass} disabled={disabled} value={form.studentEmail} maxLength={200} onChange={(e) => set("studentEmail", e.target.value)} />
          </Field>
          <Field label="College / institute" required error={errors.college}>
            <input className={inputClass} disabled={disabled} value={form.college} maxLength={200} onChange={(e) => set("college", e.target.value)} />
          </Field>
          <Field label="Registration / roll number" error={errors.registrationNumber} hint="Optional.">
            <input className={inputClass} disabled={disabled} value={form.registrationNumber} maxLength={60} onChange={(e) => set("registrationNumber", e.target.value)} />
          </Field>
        </div>
      </section>

      {/* B - program */}
      <section className={section} aria-labelledby="sec-b">
        <h3 id="sec-b" className={sectionTitle}><span className={badge}>B</span> Program details</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Program type" required>
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Program type">
              {(["Internship", "Training"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  role="radio"
                  aria-checked={form.programType === t}
                  disabled={disabled}
                  onClick={() => set("programType", t)}
                  className={`rounded-lg border px-3 py-2 text-sm font-bold transition ${form.programType === t ? "border-navy-900 bg-navy-900 text-white" : "border-slate-300 bg-white text-navy-900 hover:bg-slate-50"}`}
                >
                  {t}
                </button>
              ))}
            </div>
          </Field>
          <Field label="Domain" required error={errors.domain} hint={form.programType === "Training" ? "Course / domain of the training." : "Filled from the project's default domain; you can change it."}>
            <input className={inputClass} disabled={disabled} value={form.domain} maxLength={150} onChange={(e) => set("domain", e.target.value)} />
          </Field>
          <Field label="Technology stack" required error={errors.techStack} className="sm:col-span-2" hint="Filled from the project; you can change it.">
            <input className={inputClass} disabled={disabled} value={form.techStack} maxLength={300} onChange={(e) => set("techStack", e.target.value)} />
          </Field>
          <Field label="Start date" required error={errors.startDate}>
            <input type="date" className={inputClass} disabled={disabled} value={form.startDate} onChange={(e) => set("startDate", e.target.value)} />
          </Field>
          <Field label="End date" required error={errors.endDate}>
            <input type="date" className={inputClass} disabled={disabled} value={form.endDate} min={form.startDate || undefined} onChange={(e) => set("endDate", e.target.value)} />
          </Field>
          <Field label="Issue date" error={errors.issueDate} hint="Empty = today.">
            <input type="date" className={inputClass} disabled={disabled} value={form.issueDate} onChange={(e) => set("issueDate", e.target.value)} />
          </Field>
          <Field label="Duration" hint={autoDuration ? `Calculated: ${autoDuration}. Type here only to override.` : "Calculated from the dates."}>
            <input className={inputClass} disabled={disabled} value={form.duration} maxLength={50} placeholder={autoDuration || "Auto"} onChange={(e) => set("duration", e.target.value)} />
          </Field>
        </div>
      </section>

      {/* C - branding */}
      <section className={section} aria-labelledby="sec-c">
        <h3 id="sec-c" className={sectionTitle}><span className={badge}>C</span> Branding &amp; signature</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Company logo" error={errors.companyLogoId} hint={editing ? "Leave empty to keep the logo already on the certificate." : "Empty = the default logo."}>
            <ThumbSelect
              options={logoOptions}
              value={form.companyLogoId ? String(form.companyLogoId) : ""}
              onChange={(v) => set("companyLogoId", v ? Number(v) : null)}
              placeholder={editing ? "Keep current logo" : options.logos.length ? "Default logo" : "No logos saved yet"}
              emptyLabel={editing ? "Keep current logo" : "Default logo"}
              disabled={disabled}
            />
          </Field>
          <Field label="Project" required={!editing} error={errors.projectId} hint={editing ? "Choose to replace the project (name, description, logo)." : "Fills the project name, description, logo, tech stack and domain."}>
            <ThumbSelect
              options={projectOptions}
              value={form.projectId ? String(form.projectId) : ""}
              onChange={selectProject}
              placeholder={options.projects.length ? (editing ? "Keep current project" : "Select a project") : "No projects saved yet"}
              emptyLabel={editing ? "Keep current project" : undefined}
              invalid={Boolean(errors.projectId)}
              disabled={disabled}
            />
          </Field>
          <Field label="Authorized signatory" required={!editing} error={errors.signatoryId} hint={editing ? "Choose to replace the signer, signature and seal." : "Fills the signer name, designation, signature and seal."}>
            <ThumbSelect
              options={signatoryOptions}
              value={form.signatoryId ? String(form.signatoryId) : ""}
              onChange={selectSignatory}
              placeholder={options.signatories.length ? (editing ? "Keep current signatory" : "Select a signatory") : "No signatories saved yet"}
              emptyLabel={editing ? "Keep current signatory" : undefined}
              invalid={Boolean(errors.signatoryId)}
              disabled={disabled}
            />
          </Field>
          <Field label="Company seal" hint="Optional.">
            <ThumbSelect options={sealOptions} value={form.sealKey} onChange={(v) => set("sealKey", v)} disabled={disabled} searchable={false} />
          </Field>
        </div>
        {(options.logos.length === 0 || options.projects.length === 0 || options.signatories.length === 0) && (
          <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
            {[
              options.logos.length === 0 && "Add a company logo (Certificates > Company Logos)",
              options.projects.length === 0 && "add a project (Certificates > Projects)",
              options.signatories.length === 0 && "add an authorized signatory (Certificates > Authorized Signatories)",
            ].filter(Boolean).join(", ")}
            {" "}before issuing certificates.
          </p>
        )}
      </section>
    </div>
  );
}

/** Live preview of the form (same design as the PDF and the public page). */
export function FormPreview({ form, options, current }: { form: CertificateForm; options: CertOptions; current?: AdminCertificate | null }) {
  const { cert, keys } = useMemo(() => resolveDraft(form, options, current), [form, options, current]);
  return <CertificatePreview cert={cert} keys={keys} branding={brandingOf(options.settings)} />;
}

export { keysOf };
