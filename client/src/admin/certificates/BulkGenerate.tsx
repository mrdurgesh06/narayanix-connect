import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, History, Layers, Loader2, Pencil, RefreshCw, SkipForward, Upload } from "lucide-react";
import toast from "react-hot-toast";

import { certApi, type BulkBody } from "../../api/certApi";
import { brandingOf, type BatchDetail, type BatchItem, type BulkRow, type Paged, type RowCheck } from "../../api/certificates";
import { downloadTemplate, exportValidation, MAX_ROWS, parseSheet } from "../../certificates/excel";
import { useSettings } from "../../context/SettingsContext";
import { useAdminAuth } from "../AdminAuthContext";
import { PERMISSIONS, apiError } from "../auth";
import BatchResults from "./BatchResults";
import { ThumbSelect } from "./pickers";
import { Badge, btnGhost, btnNavy, btnPrimary, EmptyState, Field, inputClass, Modal, PageHeader, Pagination, Spinner } from "./ui";
import { useCertOptions } from "./useOptions";

type Tab = "new" | "history";
type Filter = "all" | "Valid" | "Invalid" | "Duplicate";
const PAGE = 25;

const newKey = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}-${Math.random().toString(16).slice(2)}`);

function BulkGenerate() {
  const { can } = useAdminAuth();
  const [tab, setTab] = useState<Tab>("new");

  return (
    <div className="space-y-5">
      <PageHeader
        icon={<Layers size={11} />}
        title="Bulk Generate"
        subtitle="Issue up to 500 certificates from an Excel or CSV file. Every row is checked before anything is created, and a batch is created all-or-nothing."
      />
      <div className="flex gap-1.5" role="tablist">
        {([["new", "New batch", Upload], ["history", "Batch history", History]] as const).map(([key, label, Icon]) => (
          <button key={key} role="tab" aria-selected={tab === key} onClick={() => setTab(key)}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-bold transition ${tab === key ? "bg-navy-900 text-white" : "bg-white text-navy-900 ring-1 ring-slate-300 hover:bg-slate-50"}`}>
            <Icon size={15} /> {label}
          </button>
        ))}
      </div>
      {tab === "new" ? <NewBatch canIssue={can(PERMISSIONS.certificatesCreate)} onHistory={() => setTab("history")} /> : <BatchHistory />}
    </div>
  );
}

/* ---------------- new batch ---------------- */

function NewBatch({ canIssue }: { canIssue: boolean; onHistory: () => void }) {
  const { options, error, loading, reload } = useCertOptions();
  const { settings } = useSettings();
  const [logoId, setLogoId] = useState<number | null>(null);
  const [projectId, setProjectId] = useState<number | null>(null);
  const [signatoryId, setSignatoryId] = useState<number | null>(null);
  const [sealKey, setSealKey] = useState("");
  const [programType, setProgramType] = useState<"Internship" | "Training">("Internship");

  const [fileName, setFileName] = useState("");
  const [rows, setRows] = useState<BulkRow[]>([]);
  const [fileNotes, setFileNotes] = useState<string[]>([]);
  const [checks, setChecks] = useState<RowCheck[] | null>(null);
  const [checking, setChecking] = useState(false);
  const [skipped, setSkipped] = useState<Set<number>>(new Set());
  const [accepted, setAccepted] = useState<Set<number>>(new Set());
  const [filter, setFilter] = useState<Filter>("all");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<BulkRow | null>(null);
  const [creating, setCreating] = useState(false);
  const [blocked, setBlocked] = useState<RowCheck[] | null>(null);
  const [result, setResult] = useState<BatchDetail | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  // One key per attempt: a retry of the same request can never create a second batch. Any change makes a new key.
  const requestKey = useRef<string | null>(null);
  const seeded = useRef(false);
  const checkSeq = useRef(0);

  useEffect(() => {
    if (!options || seeded.current) return;
    seeded.current = true;
    setProgramType(options.settings.defaultProgramType);
    setLogoId(options.logos.find((l) => l.isDefault)?.id ?? null);
    setSignatoryId(options.signatories.find((s) => s.isDefault)?.id ?? null);
  }, [options]);

  const branding = useMemo(() => brandingOf(options?.settings), [options]);
  const signatory = options?.signatories.find((s) => s.id === signatoryId);

  const body = useCallback((): BulkBody => ({
    requestKey: requestKey.current ?? "",
    fileName,
    companyLogoId: logoId,
    defaultProjectId: projectId,
    signatoryId,
    sealKey: sealKey || undefined,
    defaultProgramType: programType,
    rows,
    acceptedDuplicateRows: [...accepted],
    skippedRows: rows.filter((r) => skipped.has(r.rowNumber)).map((r) => ({ rowNumber: r.rowNumber, studentName: r.studentName, reason: "Skipped by admin" })),
  }), [fileName, logoId, projectId, signatoryId, sealKey, programType, rows, accepted, skipped]);

  const validate = useCallback(async (list: BulkRow[]) => {
    if (!signatoryId || list.length === 0) return;
    const mine = ++checkSeq.current;
    setChecking(true);
    try {
      const res = await certApi.bulkValidate({ ...body(), rows: list, requestKey: "validate" });
      if (mine === checkSeq.current) setChecks(res.rows);
    } catch (e) {
      if (mine === checkSeq.current) { setChecks(null); toast.error(apiError(e, "Unable to check the rows.")); }
    } finally {
      if (mine === checkSeq.current) setChecking(false);
    }
  }, [body, signatoryId]);

  // Re-check whenever the common choices change (they decide how project / domain defaults resolve).
  useEffect(() => {
    requestKey.current = null;
    if (rows.length) validate(rows);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [logoId, projectId, signatoryId, sealKey, programType]);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const parsed = await parseSheet(file);
      if (parsed.missingHeaders.length) {
        toast.error(`Missing column(s): ${parsed.missingHeaders.join(", ")}. Download the template for the exact headers.`, { duration: 8000 });
        return;
      }
      if (parsed.rows.length > MAX_ROWS) {
        toast.error(`This file has ${parsed.rows.length} rows. A batch can have at most ${MAX_ROWS}: split the file.`, { duration: 8000 });
        return;
      }
      requestKey.current = null;
      setFileName(file.name);
      setRows(parsed.rows);
      setSkipped(new Set());
      setAccepted(new Set());
      setResult(null);
      setBlocked(null);
      setPage(1);
      setFilter("all");
      setChecks(null);
      setFileNotes(parsed.unknownHeaders.length ? [`Ignored column(s): ${parsed.unknownHeaders.join(", ")}`] : []);
      await validate(parsed.rows);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not read this file. Please use the .xlsx template.");
    }
  };

  const checkByRow = useMemo(() => new Map((checks ?? []).map((c) => [c.row, c])), [checks]);
  const effective = (r: BulkRow) => (skipped.has(r.rowNumber) ? "Skipped" : checkByRow.get(r.rowNumber)?.status ?? "…");
  const counts = useMemo(() => {
    const c = { Valid: 0, Invalid: 0, Duplicate: 0, Skipped: 0 };
    for (const r of rows) {
      const s = effective(r);
      if (s in c) c[s as keyof typeof c]++;
    }
    return c;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, checkByRow, skipped]);

  const dupesUnresolved = rows.filter((r) => !skipped.has(r.rowNumber) && checkByRow.get(r.rowNumber)?.status === "Duplicate" && !accepted.has(r.rowNumber)).length;
  const toIssue = counts.Valid + rows.filter((r) => !skipped.has(r.rowNumber) && checkByRow.get(r.rowNumber)?.status === "Duplicate" && accepted.has(r.rowNumber)).length;
  const ready = Boolean(checks) && !checking && counts.Invalid === 0 && dupesUnresolved === 0 && toIssue > 0 && Boolean(signatoryId);

  const visible = rows.filter((r) => filter === "all" || (filter === "Invalid" ? effective(r) === "Invalid" : effective(r) === filter));
  const pageRows = visible.slice((page - 1) * PAGE, page * PAGE);
  useEffect(() => setPage(1), [filter]);

  const markChanged = () => { requestKey.current = null; setBlocked(null); };

  const toggleSkip = (n: number) => { markChanged(); setSkipped((s) => { const x = new Set(s); if (x.has(n)) x.delete(n); else x.add(n); return x; }); };
  const toggleAccept = (n: number) => { markChanged(); setAccepted((s) => { const x = new Set(s); if (x.has(n)) x.delete(n); else x.add(n); return x; }); };

  const saveRow = (updated: BulkRow) => {
    markChanged();
    const next = rows.map((r) => (r.rowNumber === updated.rowNumber ? updated : r));
    setRows(next);
    setAccepted((s) => { const x = new Set(s); x.delete(updated.rowNumber); return x; });
    setEditing(null);
    validate(next);
  };

  const create = async () => {
    requestKey.current ??= newKey();
    setCreating(true);
    setBlocked(null);
    try {
      const res = await certApi.bulkCreate({ ...body(), requestKey: requestKey.current });
      setResult(res.data);
      toast.success(res.message ?? "Batch created.");
    } catch (e) {
      const data = (e as { response?: { status?: number; data?: { rows?: RowCheck[]; message?: string } } }).response;
      if (data?.status === 422 && data.data?.rows) {
        setBlocked(data.data.rows);
        requestKey.current = null;
        toast.error(data.data.message ?? "Some rows need attention.");
        validate(rows);
      } else {
        // Network trouble: keep the key, so pressing the button again cannot create a duplicate batch.
        toast.error(apiError(e, "The batch could not be created. Nothing was saved; you can safely try again."));
      }
    } finally {
      setCreating(false);
    }
  };

  const reset = () => {
    requestKey.current = null;
    setRows([]); setChecks(null); setFileName(""); setResult(null); setSkipped(new Set()); setAccepted(new Set()); setBlocked(null);
  };

  if (loading && !options) return <Spinner label="Loading logos, projects and signatories…" />;
  if (!options) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-center text-sm font-semibold text-red-700">
        {error}<div className="mt-3"><button className={btnGhost} onClick={reload}><RefreshCw size={14} /> Try again</button></div>
      </div>
    );
  }
  if (!canIssue) return <EmptyState icon={<AlertTriangle size={24} />} title="You cannot create certificates" text="Ask a Super Admin for the “Create certificates” permission. You can still see earlier batches in Batch history." />;

  if (result) {
    return (
      <div className="space-y-4">
        <BatchResults detail={result} branding={branding} email={settings.email} canPdf />
        <button className={btnPrimary} onClick={reset}><Upload size={15} /> Start another batch</button>
      </div>
    );
  }

  const sealOptions = [
    { value: "", label: "Signatory's own seal", sublabel: signatory ? (signatory.sealKey ? undefined : "This signatory has no seal") : undefined, thumb: signatory?.sealKey ? { kind: "seal" as const, key: signatory.sealKey } : undefined },
    { value: "none", label: "No seal" },
    ...options.seals.map((s) => ({ value: s.key, label: s.label, thumb: { kind: "seal" as const, key: s.key } })),
  ];

  return (
    <div className="space-y-5">
      {/* 1. common settings */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <h3 className="mb-4 flex items-center gap-2 text-sm font-extrabold text-navy-950"><span className="flex h-6 w-6 items-center justify-center rounded-full bg-gold-500 text-xs font-black text-navy-950">1</span> Common settings for the whole batch</h3>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <Field label="Company logo" hint="Empty = the default logo.">
            <ThumbSelect
              options={options.logos.map((l) => ({ value: String(l.id), label: l.name, badge: l.isDefault ? "Default" : undefined, thumb: { kind: "company", key: l.imageKey } }))}
              value={logoId ? String(logoId) : ""} onChange={(v) => { setLogoId(v ? Number(v) : null); markChanged(); }} placeholder="Default logo" emptyLabel="Default logo"
            />
          </Field>
          <Field label="Default project" hint="Used for rows whose Project column is empty. Rows can name their own project.">
            <ThumbSelect
              options={options.projects.map((p) => ({ value: String(p.id), label: p.name, sublabel: p.code, thumb: { kind: "project", key: p.logoKey } }))}
              value={projectId ? String(projectId) : ""} onChange={(v) => { setProjectId(v ? Number(v) : null); markChanged(); }} placeholder="None (use the Project column)" emptyLabel="None (use the Project column)"
            />
          </Field>
          <Field label="Authorized signatory" required>
            <ThumbSelect
              options={options.signatories.map((s) => ({ value: String(s.id), label: s.fullName, sublabel: s.designation, badge: s.isDefault ? "Default" : undefined, thumb: { kind: "signature", key: s.signatureKey } }))}
              value={signatoryId ? String(signatoryId) : ""} onChange={(v) => { setSignatoryId(v ? Number(v) : null); setSealKey(""); markChanged(); }} placeholder="Select a signatory"
            />
          </Field>
          <Field label="Company seal">
            <ThumbSelect options={sealOptions} value={sealKey} onChange={(v) => { setSealKey(v); markChanged(); }} searchable={false} />
          </Field>
          <Field label="Default program type" hint="Used when a row has no Program Type.">
            <div className="grid grid-cols-2 gap-2">
              {(["Internship", "Training"] as const).map((t) => (
                <button key={t} type="button" onClick={() => { setProgramType(t); markChanged(); }}
                  className={`rounded-lg border px-3 py-2 text-sm font-bold ${programType === t ? "border-navy-900 bg-navy-900 text-white" : "border-slate-300 bg-white text-navy-900 hover:bg-slate-50"}`}>{t}</button>
              ))}
            </div>
          </Field>
        </div>
        {options.signatories.length === 0 && <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">Add an authorized signatory (Certificates &gt; Authorized Signatories) before creating a batch.</p>}
      </section>

      {/* 2. file */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <h3 className="mb-4 flex items-center gap-2 text-sm font-extrabold text-navy-950"><span className="flex h-6 w-6 items-center justify-center rounded-full bg-gold-500 text-xs font-black text-navy-950">2</span> Upload the Excel / CSV file</h3>
        <div className="flex flex-wrap items-center gap-2">
          <button className={btnGhost} onClick={() => downloadTemplate(options.projects)}><Download size={15} /> Download template (.xlsx)</button>
          <button className={btnNavy} onClick={() => fileInput.current?.click()} disabled={!signatoryId}><FileSpreadsheet size={15} /> {fileName ? "Choose another file" : "Choose .xlsx / .csv file"}</button>
          <input ref={fileInput} type="file" hidden accept=".xlsx,.xls,.csv" onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
          {fileName && <span className="text-sm font-semibold text-navy-950">{fileName} · {rows.length} row(s)</span>}
          {!signatoryId && <span className="text-xs font-semibold text-amber-700">Select a signatory first.</span>}
        </div>
        <p className="mt-2 text-xs text-slate-500">Maximum {MAX_ROWS} rows. Project can be a saved project name or code. Domain and tech stack are taken from the project when left empty.</p>
        {fileNotes.map((n) => <p key={n} className="mt-1 text-xs text-slate-500">{n}</p>)}
      </section>

      {/* 3. review */}
      {rows.length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          <h3 className="mb-4 flex items-center gap-2 text-sm font-extrabold text-navy-950"><span className="flex h-6 w-6 items-center justify-center rounded-full bg-gold-500 text-xs font-black text-navy-950">3</span> Review before issuing {checking && <Loader2 size={14} className="animate-spin text-slate-400" />}</h3>

          <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
            {([["all", "Total", rows.length, "text-navy-950"], ["Valid", "Valid", counts.Valid, "text-emerald-700"], ["Invalid", "Invalid", counts.Invalid, "text-red-600"], ["Duplicate", "Duplicates", counts.Duplicate, "text-amber-700"]] as const).map(([key, label, value, color]) => (
              <button key={key} onClick={() => setFilter(key)} className={`rounded-xl border px-3 py-2 text-center ${filter === key ? "border-navy-900 bg-navy-50" : "border-slate-200 hover:bg-slate-50"}`}>
                <div className={`text-xl font-extrabold ${color}`}>{value}</div><div className="text-[11px] font-semibold text-slate-500">{label}</div>
              </button>
            ))}
            <div className="rounded-xl border border-slate-200 px-3 py-2 text-center"><div className="text-xl font-extrabold text-slate-600">{counts.Skipped}</div><div className="text-[11px] font-semibold text-slate-500">Skipped</div></div>
          </div>

          {blocked && <p role="alert" className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">The server found rows that still need attention. They are marked below.</p>}

          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full min-w-[860px] text-left text-sm">
              <thead className="bg-slate-100 text-[11px] uppercase tracking-wide text-slate-600">
                <tr><th className="px-3 py-2">Row</th><th className="px-3 py-2">Status</th><th className="px-3 py-2">Student</th><th className="px-3 py-2">Project</th><th className="px-3 py-2">Dates</th><th className="px-3 py-2">Problems</th><th className="px-3 py-2 text-right">Actions</th></tr>
              </thead>
              <tbody>
                {pageRows.map((r) => {
                  const c = checkByRow.get(r.rowNumber);
                  const isSkipped = skipped.has(r.rowNumber);
                  const status = effective(r);
                  return (
                    <tr key={r.rowNumber} className={`border-t border-slate-100 align-top ${isSkipped ? "bg-slate-50 text-slate-400" : status === "Invalid" ? "bg-red-50/40" : ""}`}>
                      <td className="px-3 py-2 text-slate-500">{r.rowNumber}</td>
                      <td className="px-3 py-2">
                        {isSkipped ? <Badge tone="slate"><SkipForward size={10} /> Skipped</Badge> : status === "Valid" ? <Badge tone="green"><CheckCircle2 size={10} /> Valid</Badge> : status === "Invalid" ? <Badge tone="red">Invalid</Badge> : status === "Duplicate" ? <Badge tone="amber">Duplicate</Badge> : <Badge>…</Badge>}
                      </td>
                      <td className="px-3 py-2"><div className="font-semibold text-navy-950">{r.studentName || "—"}</div><div className="text-xs text-slate-500">{r.college}</div></td>
                      <td className="px-3 py-2 text-xs">{c?.projectName ?? (r.project || <span className="text-slate-400">—</span>)}</td>
                      <td className="px-3 py-2 text-xs text-slate-600">{r.startDate || "—"} → {r.endDate || "—"}</td>
                      <td className="px-3 py-2 text-xs">
                        {!isSkipped && c?.errors.map((e) => <div key={e} className="text-red-600">{e}</div>)}
                        {!isSkipped && c?.duplicates.map((d) => <div key={d} className="text-amber-700">{d}</div>)}
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex flex-wrap justify-end gap-1.5">
                          {status === "Duplicate" && !isSkipped && (
                            <label className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700"><input type="checkbox" className="accent-amber-600" checked={accepted.has(r.rowNumber)} onChange={() => toggleAccept(r.rowNumber)} /> Issue anyway</label>
                          )}
                          <button className={btnGhost + " !px-2 !py-1 !text-xs"} onClick={() => setEditing(r)} disabled={isSkipped}><Pencil size={12} /> Fix</button>
                          <button className={btnGhost + " !px-2 !py-1 !text-xs"} onClick={() => toggleSkip(r.rowNumber)}>{isSkipped ? "Include" : "Skip"}</button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pagination page={page} pageSize={PAGE} total={visible.length} onPage={setPage} />

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 p-3">
            <div className="text-sm text-slate-600">
              {counts.Invalid > 0 ? <b className="text-red-600">{counts.Invalid} row(s) are invalid: fix or skip them.</b>
                : dupesUnresolved > 0 ? <b className="text-amber-700">{dupesUnresolved} duplicate row(s): tick “Issue anyway” or skip them.</b>
                : toIssue > 0 ? <>Ready: <b className="text-navy-950">{toIssue}</b> certificate(s) will be created{counts.Skipped ? `, ${counts.Skipped} skipped` : ""}.</>
                : "Nothing to issue."}
            </div>
            <div className="flex flex-wrap gap-2">
              <button className={btnGhost} onClick={() => checks && exportValidation(rows, checks)} disabled={!checks}><Download size={15} /> Validation report</button>
              <button className={btnPrimary} onClick={create} disabled={!ready || creating}>
                {creating ? <Loader2 size={16} className="animate-spin" /> : <Layers size={16} />} {creating ? "Creating…" : `Create ${toIssue || ""} certificate${toIssue === 1 ? "" : "s"}`}
              </button>
            </div>
          </div>
        </section>
      )}

      {editing && <RowEditor row={editing} projects={options.projects} onClose={() => setEditing(null)} onSave={saveRow} />}
    </div>
  );
}

function RowEditor({ row, projects, onClose, onSave }: { row: BulkRow; projects: { code: string; name: string }[]; onClose: () => void; onSave: (r: BulkRow) => void }) {
  const [r, setR] = useState(row);
  const set = (k: keyof BulkRow, v: string) => setR((x) => ({ ...x, [k]: v }));
  const text = (k: keyof BulkRow, label: string, extra?: { type?: string; list?: string; hint?: string }) => (
    <Field label={label} hint={extra?.hint}>
      <input className={inputClass} type={extra?.type ?? "text"} list={extra?.list} value={String(r[k] ?? "")} onChange={(e) => set(k, e.target.value)} />
    </Field>
  );
  return (
    <Modal title={`Fix row ${row.rowNumber}`} size="lg" onClose={onClose}
      footer={<><button className={btnGhost} onClick={onClose}>Cancel</button><button className={btnPrimary} onClick={() => onSave(r)}>Save and re-check</button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        {text("studentName", "Student name")}
        {text("studentEmail", "Student email")}
        {text("college", "College")}
        {text("registrationNumber", "Registration number")}
        <Field label="Program type"><select className={inputClass} value={r.programType} onChange={(e) => set("programType", e.target.value)}><option value="">Batch default</option><option>Internship</option><option>Training</option></select></Field>
        <Field label="Project (name or code)">
          <input className={inputClass} list="bulk-projects" value={r.project} onChange={(e) => set("project", e.target.value)} />
          <datalist id="bulk-projects">{projects.map((p) => <option key={p.code} value={p.code}>{p.name}</option>)}</datalist>
        </Field>
        {text("domain", "Domain")}
        {text("techStack", "Tech stack")}
        {text("startDate", "Start date", { type: "date" })}
        {text("endDate", "End date", { type: "date" })}
        {text("issueDate", "Issue date", { type: "date" })}
        {text("duration", "Duration", { hint: "Empty = calculated" })}
      </div>
    </Modal>
  );
}

/* ---------------- history ---------------- */

function BatchHistory() {
  const { can } = useAdminAuth();
  const { settings } = useSettings();
  const { options } = useCertOptions();
  const [data, setData] = useState<Paged<BatchItem> | null>(null);
  const [page, setPage] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState<BatchDetail | null>(null);
  const [opening, setOpening] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try { setData(await certApi.batches(page, 15)); setError(null); }
    catch (e) { setError(apiError(e, "Unable to load the batch history.")); }
    finally { setLoading(false); }
  }, [page]);
  useEffect(() => { load(); }, [load]);

  const show = async (b: BatchItem) => {
    setOpening(b.id);
    try { setOpen(await certApi.batch(b.id)); }
    catch (e) { toast.error(apiError(e, "Unable to open the batch.")); }
    finally { setOpening(null); }
  };

  if (open) {
    return (
      <div className="space-y-4">
        <button className={btnGhost} onClick={() => setOpen(null)}>← Back to history</button>
        <BatchResults detail={open} branding={brandingOf(options?.settings)} email={settings.email} canPdf={can(PERMISSIONS.certificatesCreate) || can(PERMISSIONS.certificatesEdit)} />
      </div>
    );
  }
  if (loading && !data) return <Spinner label="Loading batches…" />;
  if (error && !data) return <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-center text-sm font-semibold text-red-700">{error} <button className="underline" onClick={load}>Retry</button></div>;
  if (!data || data.total === 0) return <EmptyState icon={<History size={24} />} title="No batches yet" text="Batches you create from an Excel file appear here, with their PDFs and reports." />;

  return (
    <div>
      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="bg-slate-100 text-[11px] uppercase tracking-wide text-slate-600">
            <tr><th className="px-3 py-2.5">Batch</th><th className="px-3 py-2.5">File</th><th className="px-3 py-2.5">Created</th><th className="px-3 py-2.5">Rows</th><th className="px-3 py-2.5">By</th><th className="px-3 py-2.5 text-right">Open</th></tr>
          </thead>
          <tbody>
            {data.items.map((b) => (
              <tr key={b.id} className="border-t border-slate-100">
                <td className="px-3 py-2.5"><div className="font-bold text-navy-950">{b.batchCode}</div><Badge tone={b.status === "Completed" ? "green" : "amber"}>{b.status === "CompletedWithSkips" ? "Completed (with skips)" : b.status}</Badge></td>
                <td className="px-3 py-2.5 text-xs text-slate-600">{b.fileName ?? "—"}</td>
                <td className="px-3 py-2.5 text-xs text-slate-600">{new Date(b.createdAt).toLocaleString()}</td>
                <td className="px-3 py-2.5 text-xs"><b className="text-navy-950">{b.createdCount}</b> issued{b.skippedRows ? <>, {b.skippedRows} skipped</> : null} <span className="text-slate-400">of {b.totalRows}</span></td>
                <td className="px-3 py-2.5 text-xs text-slate-600">{b.createdBy ?? "—"}</td>
                <td className="px-3 py-2.5 text-right"><button className={btnGhost + " !px-2.5 !py-1.5 !text-xs"} onClick={() => show(b)} disabled={opening === b.id}>{opening === b.id && <Loader2 size={12} className="animate-spin" />} Open</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pagination page={page} pageSize={data.pageSize} total={data.total} onPage={setPage} />
    </div>
  );
}

export default BulkGenerate;
