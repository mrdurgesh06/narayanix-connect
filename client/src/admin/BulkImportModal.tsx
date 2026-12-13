import { ProfilePicker, type Profile } from "./CertificateSetup";
import { useMemo, useRef, useState } from "react";
import { Download, FileSpreadsheet, Loader2, X } from "lucide-react";
import toast from "react-hot-toast";

import api from "../api/api";
import { apiError } from "./auth";
import { Field, inputClass, loadSigner, saveSigner } from "./CertificateFormModal";
import {
  emptyCertificateInput,
  toIsoDate,
  validateCertificateInput,
  type CertificateInput,
} from "../api/certificates";

/** Excel column titles (the first row of the sheet). Order here = order in the downloaded template. */
const COLUMNS: { key: keyof CertificateInput; title: string; required: boolean; example: string }[] = [
  { key: "programType", title: "Program Type", required: true, example: "Internship" },
  { key: "studentName", title: "Student Name", required: true, example: "Aarav Sharma" },
  { key: "studentEmail", title: "Student Email", required: false, example: "aarav@example.com" },
  { key: "college", title: "College", required: true, example: "ABC Institute of Technology" },
  { key: "domain", title: "Domain", required: true, example: "Full-Stack Development" },
  { key: "techStack", title: "Tech Stack", required: true, example: "React, Node.js, MongoDB" },
  { key: "projectName", title: "Project Name", required: false, example: "SCORAM" },
  { key: "projectDescription", title: "Project Description", required: false, example: "an Education Technology Platform" },
  { key: "startDate", title: "Start Date", required: true, example: "2026-06-01" },
  { key: "endDate", title: "End Date", required: true, example: "2026-08-31" },
  { key: "issueDate", title: "Issue Date", required: false, example: "2026-08-31" },
  { key: "duration", title: "Duration", required: false, example: "" },
  { key: "signerName", title: "Signer Name", required: false, example: "" },
  { key: "signerDesignation", title: "Signer Designation", required: false, example: "" },
  { key: "projectLogoUrl", title: "Project Logo URL", required: false, example: "" },
];

// Other header spellings we accept, all compared in lower case without spaces / symbols.
const ALIASES: Record<string, keyof CertificateInput> = {
  programtype: "programType", type: "programType", program: "programType",
  studentname: "studentName", name: "studentName",
  studentemail: "studentEmail", email: "studentEmail",
  college: "college", institute: "college", institution: "college", collegeinstitute: "college", collegename: "college",
  domain: "domain", course: "domain", internshipdomain: "domain", trainingcourse: "domain",
  techstack: "techStack", technologies: "techStack", tech: "techStack", technology: "techStack",
  projectname: "projectName", project: "projectName",
  projectdescription: "projectDescription", description: "projectDescription",
  startdate: "startDate", from: "startDate", fromdate: "startDate",
  enddate: "endDate", to: "endDate", todate: "endDate",
  issuedate: "issueDate", issued: "issueDate",
  duration: "duration",
  signername: "signerName", signer: "signerName",
  signerdesignation: "signerDesignation", designation: "signerDesignation",
  projectlogourl: "projectLogoUrl", projectlogo: "projectLogoUrl", logourl: "projectLogoUrl", logo: "projectLogoUrl",
};

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** A date cell can be a Date, an Excel serial number or text (yyyy-mm-dd, dd-mm-yyyy, dd/mm/yyyy). */
function cellToIso(value: unknown): string {
  if (value instanceof Date && !isNaN(value.getTime())) {
    const m = String(value.getMonth() + 1).padStart(2, "0");
    const d = String(value.getDate()).padStart(2, "0");
    return `${value.getFullYear()}-${m}-${d}`;
  }
  if (typeof value === "number" && value > 20000 && value < 80000) {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.round(value) * 86_400_000);
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
  }
  return toIsoDate(String(value ?? ""));
}

const DATE_KEYS: (keyof CertificateInput)[] = ["startDate", "endDate", "issueDate"];

type ParsedRow = { excelRow: number; input: CertificateInput; error: string | null };

type Props = { profiles: Profile[]; onClose: () => void; onDone: () => void };

function BulkImportModal({ profiles, onClose, onDone }: Props) {
  const signer = loadSigner();
  const [signerName, setSignerName] = useState(signer.name);
  const [signerDesignation, setSignerDesignation] = useState(signer.designation);
  const [company, setCompany] = useState("");
  const [signature, setSignature] = useState("");
  const [project, setProject] = useState<Profile>();
  const [fileName, setFileName] = useState("");
  //const [rows, setRows] = useState<ParsedRow[]>([]);
  const [rawRows, setRawRows] = useState<Record<string, unknown>[]>([]);

  const [importing, setImporting] = useState(false);
  const [serverErrors, setServerErrors] = useState<string[]>([]);
  const picker = useRef<HTMLInputElement>(null);

  /** Turns the raw sheet rows into certificate inputs, applying the defaults chosen above. */
  const build = (source: Record<string, unknown>[]): ParsedRow[] =>
    source.map((raw, i) => {
      const input = emptyCertificateInput();
      input.programType = "";

      for (const [header, value] of Object.entries(raw)) {
        const key = ALIASES[norm(header)];
        if (!key) continue;
        input[key] = DATE_KEYS.includes(key) ? cellToIso(value) : String(value ?? "").trim();
      }

      // Defaults for anything left empty in the sheet.
      if (!input.signerName) input.signerName = signerName.trim();
      if (!input.signerDesignation) input.signerDesignation = signerDesignation.trim();
      input.companyLogo = company;
      input.signature = signature;
      if (signature && (input.signerName !== signerName.trim() || input.signerDesignation !== signerDesignation.trim()))
        return { excelRow: i + 2, input, error: "Signature requires a matching batch signer and designation." };
      const projectName = input.projectName || project?.name || "";
      const match = profiles.find(p => p.active && p.kind === "project" && p.name.toLowerCase() === projectName.toLowerCase());
      if (match) {
        input.projectName = match.name;
        input.projectDescription ||= match.detail;
        input.projectLogoUrl = match.key;
      } else if (project || profiles.some(p => p.active && p.kind === "project")) {
        return {excelRow:i+2, input, error:"Unknown project. Check spelling or save it in Certificate setup."};
      }

      return { excelRow: i + 2, input, error: validateCertificateInput(input) };
    });

  // Re-apply defaults whenever the signer / logo fields change.
  const parsed = useMemo(() => build(rawRows), [rawRows, signerName, signerDesignation, project, profiles, company, signature]); // eslint-disable-line react-hooks/exhaustive-deps
  const errorCount = parsed.filter((r) => r.error).length;

  const downloadTemplate = async () => {
    const XLSX = await import("xlsx");
    const header = COLUMNS.map((c) => (c.required ? `${c.title} *` : c.title));
    const example = COLUMNS.map((c) => c.example);

    const sheet = XLSX.utils.aoa_to_sheet([header, example]);
    sheet["!cols"] = COLUMNS.map((c) => ({ wch: Math.max(c.title.length + 4, 18) }));

    const help = XLSX.utils.aoa_to_sheet([
      ["How to fill this sheet"],
      ["1. One row = one certificate. Delete the example row (row 2) before you upload."],
      ["2. Columns marked * are required."],
      ["3. Program Type must be Internship or Training."],
      ["4. Dates: write them as yyyy-mm-dd (2026-06-01) or dd-mm-yyyy (01-06-2026). Excel date cells also work."],
      ["5. Duration is optional: when empty it is calculated from the dates (e.g. 3 Months)."],
      ["6. Use a saved Project Name or leave blank for the batch project. Saved logos override Excel URLs."],
      ["Use one batch signer. Leave signer columns blank or match the selected signer."],
      ["7. Student Email is optional and is never shown on the public verify page."],
    ]);
    help["!cols"] = [{ wch: 110 }];

    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, "Certificates");
    XLSX.utils.book_append_sheet(book, help, "Help");
    XLSX.writeFile(book, "NarayaniX_Certificates_Template.xlsx");
  };

  const readFile = async (file: File) => {
    setServerErrors([]);
    try {
      const XLSX = await import("xlsx");
      const book = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: true });
      const sheet = book.Sheets[book.SheetNames[0]];
      const data = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "", raw: true });

      // Ignore completely empty rows.
      const filled = data.filter((r) => Object.values(r).some((v) => String(v ?? "").trim() !== ""));

      if (filled.length === 0) {
        toast.error("No rows found in the first sheet.");
        return;
      }
      if (filled.length > 500) {
        toast.error("Please upload at most 500 rows at a time.");
        return;
      }

      setFileName(file.name);
      setRawRows(filled);
    } catch (error) {
      console.error(error);
      toast.error("Could not read this file. Please use the .xlsx template.");
    }
  };

  const doImport = async () => {
    if (parsed.length === 0 || errorCount > 0) return;

    if (!signature && !window.confirm("Generate this batch without signatures?")) return;
    setImporting(true);
    setServerErrors([]);
    try {
      await api.post("/admin/certificates/bulk", { rows: parsed.map((r) => r.input) }, { timeout: 120000 });
      saveSigner(signerName.trim(), signerDesignation.trim());
      toast.success(`${parsed.length} certificates created.`);
      onDone();
    } catch (error: unknown) {
      const data = (error as { response?: { data?: { errors?: { index: number; message: string }[] } } }).response?.data;
      if (data?.errors?.length) {
        setServerErrors(data.errors.map((e) => `Row ${e.index + 2}: ${e.message}`));
      }
      toast.error(apiError(error, "Import failed."));
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-navy-950/60 p-4 backdrop-blur-sm">
      <div className="my-6 w-full max-w-5xl rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-lg font-extrabold text-navy-950">Bulk Import from Excel</h2>
            <p className="text-xs text-slate-500">Upload one sheet: every row becomes one certificate.</p>
          </div>
          <button onClick={onClose} aria-label="Close" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100">
            <X size={18} />
          </button>
        </div>

        <div className="space-y-6 px-6 py-5">
          {/* Step 1 */}
          <section>
            <h3 className="text-sm font-extrabold text-navy-950">1. Download the template</h3>
            <button onClick={downloadTemplate} className="mt-2 inline-flex items-center gap-2 rounded-lg border border-slate-300 px-4 py-2 text-sm font-bold text-navy-900 hover:bg-slate-50">
              <Download size={15} /> Excel template (.xlsx)
            </button>
          </section>

          {/* Step 2 */}
          <section>
            <h3 className="text-sm font-extrabold text-navy-950">2. Common details (used for rows that leave them empty)</h3>
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              <ProfilePicker profiles={profiles} kind="company" value={company} onPick={p=>setCompany(p?.key??"")} />
              <ProfilePicker profiles={profiles} kind="project" value={project?.key??""} name={project?.name} onPick={setProject}/>
              <p className="sm:col-span-2 text-xs text-slate-600">Excel project names select their saved logos. Empty project cells use the batch project above.</p>
              <div className="sm:col-span-2"><ProfilePicker profiles={profiles} kind="signature" value={signature} name={signerName}
                onPick={p=>{setSignature(p?.key??"");setSignerName(p?.name??"");setSignerDesignation(p?.detail??"");}}/></div>
              <Field label="Signer name">
                <input className={inputClass} value={signerName} maxLength={100} onChange={e=>{setSignature("");setSignerName(e.target.value)}} />
              </Field>
              <Field label="Signer designation">
                <input className={inputClass} value={signerDesignation} maxLength={100} onChange={e=>{setSignature("");setSignerDesignation(e.target.value)}} />
              </Field>
            </div>
          </section>

          {/* Step 3 */}
          <section>
            <h3 className="text-sm font-extrabold text-navy-950">3. Upload the filled sheet</h3>
            <button onClick={() => picker.current?.click()} className="mt-2 inline-flex items-center gap-2 rounded-lg bg-gold-500 px-4 py-2 text-sm font-bold text-navy-950 hover:bg-gold-400">
              <FileSpreadsheet size={15} /> {fileName ? "Choose another file" : "Choose .xlsx / .csv file"}
            </button>
            {fileName && <span className="ml-3 text-sm font-semibold text-slate-600">{fileName}</span>}
            <input
              ref={picker}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) readFile(file);
              }}
            />
          </section>

          {/* Preview */}
          {parsed.length > 0 && (
            <section>
              <h3 className="text-sm font-extrabold text-navy-950">
                4. Check the preview{" "}
                <span className={errorCount ? "text-red-600" : "text-emerald-600"}>
                  ({parsed.length} rows, {errorCount ? `${errorCount} with problems` : "all OK"})
                </span>
              </h3>

              <div className="mt-2 max-h-72 overflow-auto rounded-lg border border-slate-200">
                <table className="w-full min-w-[800px] text-left text-xs">
                  <thead className="sticky top-0 bg-slate-100 text-[11px] uppercase tracking-wide text-slate-600">
                    <tr>
                      <th className="px-3 py-2">Row</th>
                      <th className="px-3 py-2">Student</th>
                      <th className="px-3 py-2">Program</th>
                      <th className="px-3 py-2">Project / Tech</th>
                      <th className="px-3 py-2">Dates</th>
                      <th className="px-3 py-2">Check</th>
                    </tr>
                  </thead>
                  <tbody>
                    {parsed.map((r) => (
                      <tr key={r.excelRow} className={`border-t border-slate-100 ${r.error ? "bg-red-50" : ""}`}>
                        <td className="px-3 py-2 font-semibold">{r.excelRow}</td>
                        <td className="px-3 py-2">
                          <div className="font-semibold text-navy-950">{r.input.studentName || "—"}</div>
                          <div className="text-slate-500">{r.input.college}</div>
                        </td>
                        <td className="px-3 py-2">{r.input.programType} · {r.input.domain}</td>
                        <td className="px-3 py-2">{r.input.projectName} · {r.input.techStack}</td>
                        <td className="px-3 py-2 whitespace-nowrap">{r.input.startDate} → {r.input.endDate}</td>
                        <td className={`px-3 py-2 font-semibold ${r.error ? "text-red-600" : "text-emerald-600"}`}>{r.error ?? "OK"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {serverErrors.length > 0 && (
                <ul className="mt-3 list-disc space-y-0.5 rounded-lg bg-red-50 p-3 pl-7 text-xs font-semibold text-red-700">
                  {serverErrors.map((m) => (
                    <li key={m}>{m}</li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-slate-200 px-6 py-4">
          <p className="text-xs text-slate-500">If any row has a problem, nothing is imported. Fix the sheet and upload it again.</p>
          <div className="flex gap-2">
            <button onClick={onClose} className="rounded-lg px-4 py-2 text-sm font-bold text-slate-600 hover:bg-slate-100">Cancel</button>
            <button
              onClick={doImport}
              disabled={importing || parsed.length === 0 || errorCount > 0}
              className="inline-flex items-center gap-2 rounded-lg bg-navy-900 px-5 py-2 text-sm font-bold text-white hover:bg-navy-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {importing && <Loader2 size={14} className="animate-spin" />}
              Create {parsed.length > 0 ? parsed.length : ""} certificates
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default BulkImportModal;
