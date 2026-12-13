import { CertificateSetup, useCatalog } from "./CertificateSetup";
import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { Award, ExternalLink, FileSpreadsheet, Link2, Pencil, Plus, RefreshCw, Search, Trash2, Undo2, Ban } from "lucide-react";
import toast from "react-hot-toast";

import api from "../api/api";
import { useAdminAuth } from "./AdminAuthContext";
import { PERMISSIONS, apiError } from "./auth";
import CertificateFormModal from "./CertificateFormModal";
import BulkImportModal from "./BulkImportModal";
import { durationOf, formatDate, verifyUrl, type AdminCertificate } from "../api/certificates";

const fadeUp = (delay = 0) => ({
  initial: { opacity: 0, y: 12 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.45, delay, ease: [0.16, 1, 0.3, 1] as const },
});

function Certificates() {
  const { can } = useAdminAuth();
  const manage = can(PERMISSIONS.certificatesCreate) || can(PERMISSIONS.certificatesEdit);
  const catalog = useCatalog(manage);
  const [items, setItems] = useState<AdminCertificate[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [type, setType] = useState("all");
  const [status, setStatus] = useState("all");
  const [editing, setEditing] = useState<AdminCertificate | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [showBulk, setShowBulk] = useState(false);

  const load = async () => {
    try {
      const res = await api.get("/admin/certificates");
      setItems(res.data);
    } catch (error) {
      toast.error(apiError(error, "Unable to load certificates."));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const filtered = useMemo(() => {
    const k = search.trim().toLowerCase();
    return items.filter(
      (c) =>
        (type === "all" || c.programType === type) &&
        (status === "all" || c.status === status) &&
        (!k ||
          c.certificateId.toLowerCase().includes(k) ||
          c.studentName.toLowerCase().includes(k) ||
          c.college.toLowerCase().includes(k) ||
          c.projectName.toLowerCase().includes(k) ||
          c.techStack.toLowerCase().includes(k) ||
          c.domain.toLowerCase().includes(k) ||
          (c.studentEmail ?? "").toLowerCase().includes(k))
    );
  }, [items, search, type, status]);

  const copyLink = async (c: AdminCertificate) => {
    try {
      await navigator.clipboard.writeText(verifyUrl(c.certificateId));
      toast.success("Verification link copied.");
    } catch {
      toast.error("Unable to copy.");
    }
  };

  const revoke = async (c: AdminCertificate) => {
    const reason = window.prompt(`Revoke ${c.certificateId} (${c.studentName})?\nReason (optional):`);
    if (reason === null) return;
    try {
      await api.post(`/admin/certificates/${c.id}/revoke`, { reason });
      toast.success("Certificate revoked.");
      load();
    } catch (error) {
      toast.error(apiError(error, "Unable to revoke."));
    }
  };

  const restore = async (c: AdminCertificate) => {
    try {
      await api.post(`/admin/certificates/${c.id}/restore`);
      toast.success("Certificate restored.");
      load();
    } catch (error) {
      toast.error(apiError(error, "Unable to restore."));
    }
  };

  const remove = async (c: AdminCertificate) => {
    if (!window.confirm(`Delete ${c.certificateId} (${c.studentName}) permanently?\nIts QR code / link will stop working. To keep a record, use Revoke instead.`)) return;
    try {
      await api.delete(`/admin/certificates/${c.id}`);
      toast.success("Certificate deleted.");
      load();
    } catch (error) {
      toast.error(apiError(error, "Unable to delete."));
    }
  };

  const select = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-navy-950 outline-none focus:border-navy-600";

  if (loading) {
    return (
      <div className="flex h-[70vh] items-center justify-center">
        <div className="text-center">
          <div className="mx-auto h-12 w-12 animate-spin rounded-full border-4 border-navy-100 border-t-navy-700" />
          <h2 className="mt-5 text-xl font-bold text-navy-950">Loading Certificates...</h2>
        </div>
      </div>
    );
  }

  const count = (fn: (c: AdminCertificate) => boolean) => items.filter(fn).length;

  return (
    <div className="space-y-5">
      <motion.div {...fadeUp(0)} className="relative overflow-hidden rounded-2xl bg-navy-950 p-5 shadow-[0_16px_40px_-20px_rgba(7,20,46,0.4)] sm:p-6">
        <div className="pointer-events-none absolute inset-0 bg-grid opacity-50" />
        <div className="relative flex flex-col items-start justify-between gap-5 lg:flex-row lg:items-center">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.15em] text-white/70">
              <Award size={11} className="text-gold-400" /> Certificate Management
            </div>
            <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
              Internship &amp; Training <span className="text-gradient-gold">Certificates</span>
            </h1>
            <p className="mt-2 max-w-xl text-sm text-white/60">
              Issue certificates one by one or from an Excel sheet. Anyone can verify them on the website with the ID or QR code.
            </p>
          </div>

          <div className="grid grid-cols-4 gap-2 text-center">
            {[
              ["Total", items.length],
              ["Internship", count((c) => c.programType === "Internship")],
              ["Training", count((c) => c.programType === "Training")],
              ["Revoked", count((c) => c.status === "Revoked")],
            ].map(([label, value]) => (
              <div key={label as string} className="rounded-xl border border-white/10 bg-white/[0.06] px-4 py-3">
                <div className="text-xl font-extrabold text-white">{value}</div>
                <div className="text-[10px] text-white/50">{label}</div>
              </div>
            ))}
          </div>
        </div>
      </motion.div>

      {manage && <CertificateSetup catalog={catalog} />}
      <motion.div {...fadeUp(0.05)} className="rounded-xl border border-navy-950/5 bg-white p-5 shadow-sm">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-1 flex-wrap items-center gap-2">
            <div className="relative min-w-[220px] flex-1 lg:max-w-sm">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search ID, student, college, project, tech..."
                className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm outline-none focus:border-navy-600"
              />
            </div>
            <select className={select} value={type} onChange={(e) => setType(e.target.value)}>
              <option value="all">All programs</option>
              <option value="Internship">Internship</option>
              <option value="Training">Training</option>
            </select>
            <select className={select} value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="all">All status</option>
              <option value="Active">Active</option>
              <option value="Revoked">Revoked</option>
            </select>
            <button onClick={load} aria-label="Refresh" className="rounded-lg border border-slate-300 p-2 text-slate-600 hover:bg-slate-50">
              <RefreshCw size={16} />
            </button>
          </div>

          {can(PERMISSIONS.certificatesCreate) && (
            <div className="flex flex-wrap gap-2">
              <button onClick={() => setShowBulk(true)} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-4 py-2 text-sm font-bold text-navy-900 hover:bg-slate-50">
                <FileSpreadsheet size={15} /> Bulk import (Excel)
              </button>
              <button
                onClick={() => {
                  setEditing(null);
                  setShowForm(true);
                }}
                className="inline-flex items-center gap-2 rounded-lg bg-gold-500 px-4 py-2 text-sm font-bold text-navy-950 hover:bg-gold-400"
              >
                <Plus size={15} /> New certificate
              </button>
            </div>
          )}
        </div>

        <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead className="bg-slate-100 text-[11px] uppercase tracking-wide text-slate-600">
              <tr>
                <th className="px-3 py-2.5">Certificate</th>
                <th className="px-3 py-2.5">Student</th>
                <th className="px-3 py-2.5">Program</th>
                <th className="px-3 py-2.5">Project / Tech</th>
                <th className="px-3 py-2.5">Duration</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-3 py-10 text-center text-slate-500">
                    {items.length === 0 ? "No certificates yet. Create one or import an Excel sheet." : "Nothing matches your search."}
                  </td>
                </tr>
              )}
              {filtered.map((c) => (
                <tr key={c.id} className="border-t border-slate-100 align-top">
                  <td className="px-3 py-3">
                    <div className="font-bold text-navy-950">{c.certificateId}</div>
                    <div className="text-xs text-slate-500">Issued {formatDate(c.issueDate)}</div>
                  </td>
                  <td className="px-3 py-3">
                    <div className="font-semibold text-navy-950">{c.studentName}</div>
                    <div className="text-xs text-slate-500">{c.college}</div>
                    {c.studentEmail && <div className="text-xs text-slate-400">{c.studentEmail}</div>}
                  </td>
                  <td className="px-3 py-3">
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${c.programType === "Training" ? "bg-violet-100 text-violet-700" : "bg-sky-100 text-sky-700"}`}>
                      {c.programType}
                    </span>
                    <div className="mt-1 text-xs text-slate-600">{c.domain}</div>
                  </td>
                  <td className="px-3 py-3">
                    <div className="font-semibold text-navy-950">{c.projectName}</div>
                    <div className="text-xs text-slate-500">{c.techStack}</div>
                  </td>
                  <td className="px-3 py-3 text-xs text-slate-600">
                    <div className="font-semibold">{durationOf(c)}</div>
                    <div>{formatDate(c.startDate)} – {formatDate(c.endDate)}</div>
                  </td>
                  <td className="px-3 py-3">
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${c.status === "Active" ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-700"}`}>
                      {c.status}
                    </span>
                    {c.revokedReason && <div className="mt-1 max-w-[180px] text-[11px] text-slate-500">{c.revokedReason}</div>}
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex justify-end gap-1">
                      <a href={`/verify/${encodeURIComponent(c.certificateId)}`} target="_blank" rel="noreferrer" title="Open certificate / verify page" className="rounded-lg p-2 text-slate-600 hover:bg-slate-100">
                        <ExternalLink size={16} />
                      </a>
                      <button onClick={() => copyLink(c)} title="Copy verification link" className="rounded-lg p-2 text-slate-600 hover:bg-slate-100">
                        <Link2 size={16} />
                      </button>
                      {can(PERMISSIONS.certificatesEdit) && (
                        <>
                          <button
                            onClick={() => {
                              setEditing(c);
                              setShowForm(true);
                            }}
                            title="Edit"
                            className="rounded-lg p-2 text-slate-600 hover:bg-slate-100"
                          >
                            <Pencil size={16} />
                          </button>
                          {c.status === "Active" ? (
                            <button onClick={() => revoke(c)} title="Revoke" className="rounded-lg p-2 text-amber-600 hover:bg-amber-50">
                              <Ban size={16} />
                            </button>
                          ) : (
                            <button onClick={() => restore(c)} title="Restore" className="rounded-lg p-2 text-emerald-600 hover:bg-emerald-50">
                              <Undo2 size={16} />
                            </button>
                          )}
                        </>
                      )}
                      {can(PERMISSIONS.certificatesDelete) && (
                        <button onClick={() => remove(c)} title="Delete" className="rounded-lg p-2 text-red-600 hover:bg-red-50">
                          <Trash2 size={16} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </motion.div>

      {showForm && (
        <CertificateFormModal profiles={catalog.data.items}
          certificate={editing}
          onClose={() => setShowForm(false)}
          onSaved={() => {
            setShowForm(false);
            load();
          }}
        />
      )}

      {showBulk && (
        <BulkImportModal profiles={catalog.data.items}
          onClose={() => setShowBulk(false)}
          onDone={() => {
            setShowBulk(false);
            load();
          }}
        />
      )}
    </div>
  );
}

export default Certificates;
