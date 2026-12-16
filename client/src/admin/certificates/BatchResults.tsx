import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, Download, FileArchive, FileSpreadsheet, Loader2, SkipForward, X } from "lucide-react";
import toast from "react-hot-toast";

import type { AdminCertificate, BatchDetail, Branding } from "../../api/certificates";
import { exportBatchReport } from "../../certificates/excel";
import { downloadCertificatePdf, type PdfOptions } from "../../certificates/pdf";
import { downloadCertificatesZip, type ZipProgress } from "../../certificates/zip";
import { Badge, btnGhost, btnNavy } from "./ui";

/** Outcome of a batch: summary, per-certificate PDFs, all-PDFs ZIP and the Excel report. Used right after creating and from the history. */
export default function BatchResults({ detail, branding, email, canPdf }: { detail: BatchDetail; branding: Branding; email: string; canPdf: boolean }) {
  const { batch, certificates, report } = detail;
  const opts: PdfOptions = { branding, email };
  const [zip, setZip] = useState<ZipProgress | null>(null);
  const [pdfFor, setPdfFor] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);

  const certByRow = new Map<string, AdminCertificate>(certificates.map((c) => [c.certificateId, c]));

  const runZip = async () => {
    abort.current = new AbortController();
    setZip({ done: 0, total: certificates.length, failed: [] });
    try {
      const failed = await downloadCertificatesZip(certificates, opts, `${batch.batchCode}-certificates.zip`, setZip, abort.current.signal);
      if (abort.current.signal.aborted) toast("ZIP cancelled.");
      else if (failed.length) toast.error(`${failed.length} certificate(s) could not be built: ${failed.slice(0, 3).join(", ")}${failed.length > 3 ? "…" : ""}`, { duration: 8000 });
      else toast.success("ZIP downloaded.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Unable to build the ZIP.");
    } finally {
      setZip(null);
    }
  };

  const single = async (c: AdminCertificate) => {
    setPdfFor(c.certificateId);
    try { await downloadCertificatePdf(c, opts); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Unable to build the PDF."); }
    finally { setPdfFor(null); }
  };

  const pct = zip ? Math.round((zip.done / Math.max(1, zip.total)) * 100) : 0;

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 flex-none text-emerald-600" size={26} />
            <div>
              <h2 className="text-base font-extrabold text-emerald-800">
                {detail.replayed ? "This batch had already been created" : "Batch created"}: {batch.batchCode}
              </h2>
              <p className="text-sm text-emerald-900/80">
                {batch.createdCount} certificate(s) issued{batch.skippedRows ? `, ${batch.skippedRows} row(s) skipped` : ""}
                {detail.replayed ? ". Nothing new was issued." : "."}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {canPdf && (
              <button className={btnNavy} onClick={runZip} disabled={Boolean(zip) || certificates.length === 0}>
                {zip ? <Loader2 size={15} className="animate-spin" /> : <FileArchive size={15} />} All PDFs (ZIP)
              </button>
            )}
            <button className={btnGhost} onClick={() => exportBatchReport(batch.batchCode, report)}><FileSpreadsheet size={15} /> Excel report</button>
            <Link className={btnGhost} to={`/admin/certificates?batch=${batch.id}`}>Open in All Certificates</Link>
          </div>
        </div>

        {zip && (
          <div className="mt-4" role="status" aria-live="polite">
            <div className="mb-1 flex items-center justify-between text-xs font-semibold text-emerald-900">
              <span>Building PDFs in your browser: {zip.done} / {zip.total}{zip.failed.length ? ` (${zip.failed.length} failed)` : ""}</span>
              <button className="inline-flex items-center gap-1 underline" onClick={() => abort.current?.abort()}><X size={12} /> Cancel</button>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-emerald-200"><div className="h-full bg-emerald-600 transition-all" style={{ width: `${pct}%` }} /></div>
            <p className="mt-1 text-[11px] text-emerald-900/70">Keep this tab open until the download starts.</p>
          </div>
        )}
      </div>

      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="bg-slate-100 text-[11px] uppercase tracking-wide text-slate-600">
            <tr><th className="px-3 py-2.5">Excel row</th><th className="px-3 py-2.5">Student</th><th className="px-3 py-2.5">Certificate ID</th><th className="px-3 py-2.5">Result</th><th className="px-3 py-2.5 text-right">PDF</th></tr>
          </thead>
          <tbody>
            {report.map((r) => {
              const cert = r.certificateId ? certByRow.get(r.certificateId) : undefined;
              return (
                <tr key={r.row} className="border-t border-slate-100">
                  <td className="px-3 py-2.5 text-slate-500">{r.row}</td>
                  <td className="px-3 py-2.5 font-semibold text-navy-950">{r.studentName ?? "—"}</td>
                  <td className="px-3 py-2.5 font-mono text-xs">{r.certificateId ?? "—"}</td>
                  <td className="px-3 py-2.5">
                    {r.status === "Created" ? <Badge tone="green">Created</Badge> : <Badge tone="amber"><SkipForward size={10} /> Skipped</Badge>}
                    {r.message && <span className="ml-2 text-xs text-slate-500">{r.message}</span>}
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    {cert && canPdf && (
                      <button className={btnGhost + " !px-2 !py-1.5 !text-xs"} onClick={() => single(cert)} disabled={pdfFor === cert.certificateId}>
                        {pdfFor === cert.certificateId ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />} PDF
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
