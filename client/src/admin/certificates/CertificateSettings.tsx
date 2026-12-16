import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Cloud, Download, Loader2, Settings2, XCircle } from "lucide-react";
import toast from "react-hot-toast";

import { certApi, type ImportResult, type StorageStatus } from "../../api/certApi";
import type { CertSettings, WatermarkMode } from "../../api/certificates";
import { apiError } from "../auth";
import { Badge, btnGhost, btnNavy, btnPrimary, ConfirmDialog, Field, inputClass, PageHeader, Spinner } from "./ui";

const card = "rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5";

function CertificateSettings() {
  const [settings, setSettings] = useState<CertSettings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<keyof CertSettings, string>>>({});

  useEffect(() => {
    certApi.getSettings().then(setSettings).catch((e) => setError(apiError(e, "Unable to load the settings.")));
  }, []);

  const set = <K extends keyof CertSettings>(k: K, v: CertSettings[K]) => setSettings((s) => (s ? { ...s, [k]: v } : s));

  const save = async () => {
    if (!settings) return;
    const next: typeof errors = {};
    if (settings.organizationName.trim().length < 2) next.organizationName = "Enter the organization name.";
    if (!/^https:\/\/[^\s/]+\/?\S*$/i.test(settings.verifyBaseUrl.trim()) && !/^http:\/\/localhost/i.test(settings.verifyBaseUrl.trim())) next.verifyBaseUrl = "Use a full https:// address, e.g. https://narayanixconnect.in/verify";
    setErrors(next);
    if (Object.keys(next).length) return;
    setSaving(true);
    try {
      setSettings(await certApi.saveSettings({ ...settings, organizationName: settings.organizationName.trim(), websiteText: settings.websiteText.trim(), verifyBaseUrl: settings.verifyBaseUrl.trim() }));
      toast.success("Certificate settings saved.");
    } catch (e) {
      toast.error(apiError(e, "Unable to save the settings."));
    } finally {
      setSaving(false);
    }
  };

  if (!settings && !error) return <Spinner label="Loading settings…" />;
  if (!settings) return <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-center text-sm font-semibold text-red-700">{error}</div>;

  return (
    <div className="space-y-5">
      <PageHeader icon={<Settings2 size={11} />} title="Certificate Settings" subtitle="Organization text, the verification link printed in every QR code, the watermark and upload limits. Applied to previews, PDFs and the public verification page." />

      <section className={card}>
        <h2 className="mb-4 text-sm font-extrabold text-navy-950">Branding &amp; verification</h2>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Organization name" required error={errors.organizationName} hint="Printed in the header and the body text.">
            <input className={inputClass} value={settings.organizationName} maxLength={150} onChange={(e) => set("organizationName", e.target.value)} />
          </Field>
          <Field label="Website text" hint="Shown in the certificate footer.">
            <input className={inputClass} value={settings.websiteText} maxLength={150} onChange={(e) => set("websiteText", e.target.value)} />
          </Field>
          <Field label="Verification base URL" required error={errors.verifyBaseUrl} hint={`The QR code opens ${settings.verifyBaseUrl.replace(/\/+$/, "")}/<certificate ID>`} className="md:col-span-2">
            <input className={inputClass} value={settings.verifyBaseUrl} maxLength={300} onChange={(e) => set("verifyBaseUrl", e.target.value)} />
          </Field>
          <Field label="Watermark">
            <select className={inputClass} value={settings.watermarkMode} onChange={(e) => set("watermarkMode", e.target.value as WatermarkMode)}>
              <option value="project">Project logo (company logo if the project has none)</option>
              <option value="company">Company logo</option>
              <option value="none">No watermark</option>
            </select>
          </Field>
          <Field label="Default program type">
            <select className={inputClass} value={settings.defaultProgramType} onChange={(e) => set("defaultProgramType", e.target.value as CertSettings["defaultProgramType"])}>
              <option>Internship</option><option>Training</option>
            </select>
          </Field>
          <Field label="Maximum image size (MB)" hint="For logos, project logos, signatures and seals. 1 to 5.">
            <input type="number" min={1} max={5} className={inputClass} value={settings.maxImageMb} onChange={(e) => set("maxImageMb", Math.min(5, Math.max(1, Number(e.target.value) || 1)))} />
          </Field>
        </div>
        <div className="mt-5 flex justify-end">
          <button className={btnPrimary} onClick={save} disabled={saving}>{saving && <Loader2 size={15} className="animate-spin" />} Save settings</button>
        </div>
      </section>

      <StoragePanel />
      <ImportPanel />
    </div>
  );
}

function StoragePanel() {
  const [status, setStatus] = useState<StorageStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const check = useCallback(async () => {
    setBusy(true);
    try { setStatus(await certApi.storageStatus()); }
    catch (e) { toast.error(apiError(e, "Unable to check the storage.")); }
    finally { setBusy(false); }
  }, []);

  const row = (ok: boolean | null, label: string, detail?: string) => (
    <li className="flex items-start gap-2 text-sm">
      {ok === null ? <span className="mt-0.5 h-4 w-4 flex-none rounded-full bg-slate-300" /> : ok ? <CheckCircle2 size={16} className="mt-0.5 flex-none text-emerald-600" /> : <XCircle size={16} className="mt-0.5 flex-none text-red-500" />}
      <span><b className="text-navy-950">{label}</b>{detail && <span className="text-slate-500"> · {detail}</span>}</span>
    </li>
  );

  return (
    <section className={card}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-extrabold text-navy-950"><Cloud size={16} /> Azure Blob storage</h2>
        <button className={btnGhost} onClick={check} disabled={busy}>{busy && <Loader2 size={14} className="animate-spin" />} Check connection</button>
      </div>
      <p className="mb-3 text-xs text-slate-500">Reads <code>AzureBlob__ConnectionString</code> and <code>AzureBlob__Container</code> on the server. Credentials never reach the browser; images are served through the authenticated API.</p>
      {status ? (
        <ul className="space-y-2">
          {row(status.configured, "Configured", status.configured ? `container “${status.container}”` : "AzureBlob__ConnectionString is not set on the server")}
          {status.configured && row(status.reachable, "Reachable", status.reachable ? undefined : status.problem ?? "Could not reach the container")}
          {status.configured && status.reachable && row(status.access === "private", "Container is private", status.access === "private" ? "no public access" : `public access: ${status.access}. Set the container's access level to Private.`)}
          {status.configured && status.reachable && row(status.writable, "Uploads work", status.writable === null ? "not tested" : status.writable ? "write test passed" : status.problem ?? "write test failed")}
        </ul>
      ) : <p className="text-sm text-slate-500">Press “Check connection” to test the storage.</p>}
    </section>
  );
}

function ImportPanel() {
  const [result, setResult] = useState<ImportResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);

  const scan = async () => {
    setBusy(true);
    try { setResult(await certApi.importProfiles(true)); }
    catch (e) { toast.error(apiError(e, "Unable to read the saved profiles from Azure.")); }
    finally { setBusy(false); }
  };

  const doImport = async () => {
    setBusy(true);
    try {
      const res = await certApi.importProfiles(false);
      setResult(res);
      toast.success(`${res.imported.length} profile(s) imported.`);
      setConfirm(false);
    } catch (e) {
      toast.error(apiError(e, "Import failed."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={card}>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-extrabold text-navy-950"><Download size={16} /> Import earlier saved profiles (setup/profiles.json)</h2>
        <button className={btnGhost} onClick={scan} disabled={busy}>{busy && <Loader2 size={14} className="animate-spin" />} Preview import</button>
      </div>
      <p className="mb-3 text-xs text-slate-500">
        Profiles saved by the old setup panel live in <code>setup/profiles.json</code> in Azure. This copies them into the Company Logos, Projects and Authorized Signatories lists. The file itself is never changed or deleted, and importing twice does not create duplicates.
      </p>
      {result && (
        <div className="space-y-3">
          <p className="text-sm text-slate-600">
            Found <b className="text-navy-950">{result.found}</b> profile(s): <b className="text-emerald-700">{result.imported.length}</b> {result.dryRun ? "can be imported" : "imported"}, <b>{result.skipped.length}</b> skipped.
          </p>
          {result.imported.length > 0 && (
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm">
              {result.imported.map((i) => <li key={i.key} className="flex items-center justify-between gap-2 px-3 py-2"><span className="font-semibold text-navy-950">{i.name}</span><Badge tone="sky">{i.kind}</Badge></li>)}
            </ul>
          )}
          {result.skipped.length > 0 && (
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-500">
              {result.skipped.map((s, i) => <li key={i} className="px-3 py-1.5">{s.name || "(no name)"} · {s.kind} · {s.reason}</li>)}
            </ul>
          )}
          {result.dryRun && result.imported.length > 0 && <button className={btnNavy} onClick={() => setConfirm(true)}>Import {result.imported.length} profile(s)</button>}
        </div>
      )}
      {confirm && (
        <ConfirmDialog title="Import profiles?" busy={busy} confirmLabel="Import" onCancel={() => setConfirm(false)} onConfirm={doImport}
          message={<>This adds {result?.imported.length} record(s) to the database. Existing records are not changed.</>} />
      )}
    </section>
  );
}

export default CertificateSettings;
