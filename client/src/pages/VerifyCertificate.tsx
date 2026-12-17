import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { BadgeCheck, Download, Search, ShieldAlert, ShieldX } from "lucide-react";
import axios from "axios";

import api from "../api/api";
import CertificateView from "../components/CertificateView";
import { formatDate, durationOf, DEFAULT_BRANDING, type Branding, type PublicCertificate } from "../api/certificates";

type State =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "found"; cert: PublicCertificate; branding: Branding }
  | { kind: "missing" }
  | { kind: "error"; message: string };

/** Public page: /verify  and  /verify/:id  (the QR code on every certificate points here). */
function VerifyCertificate() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [input, setInput] = useState(id ?? "");
  const [state, setState] = useState<State>(id ? { kind: "loading" } : { kind: "idle" });

  useEffect(() => {
    if (!id) {
      setState({ kind: "idle" });
      return;
    }

    let cancelled = false;
    setInput(id);
    setState({ kind: "loading" });

    api
      .get(`/certificates/verify/${encodeURIComponent(id)}`)
      .then((res) => {
        if (!cancelled) setState({ kind: "found", cert: res.data.data as PublicCertificate, branding: { ...DEFAULT_BRANDING, ...(res.data.branding ?? {}) } });
      })
      .catch((error) => {
        if (cancelled) return;
        if (axios.isAxiosError(error) && error.response?.status === 404) {
          setState({ kind: "missing" });
        } else if (axios.isAxiosError(error) && error.response?.status === 429) {
          setState({ kind: "error", message: "Too many attempts. Please wait a few minutes and try again." });
        } else {
          setState({ kind: "error", message: "Unable to verify right now. Please try again." });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [id]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const value = input.trim().toUpperCase();
    if (value) navigate(`/verify/${encodeURIComponent(value)}`);
  };

  return (
    <section className="bg-slate-50 py-14 sm:py-20">
      <div className="mx-auto max-w-5xl px-4">
        <div className="text-center">
          <h1 className="text-3xl font-extrabold tracking-tight text-navy-950 sm:text-4xl">
            Verify a Certificate
          </h1>
          <p className="mx-auto mt-3 max-w-xl text-sm text-slate-600 sm:text-base">
            Enter the Certificate ID printed on an internship or training certificate issued by Narayanix
            Connect, or scan the QR code on it.
          </p>
        </div>

        <form onSubmit={submit} className="mx-auto mt-8 flex max-w-xl gap-2">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="e.g. NXC-INT-2026-7K9Q2M"
            maxLength={40}
            aria-label="Certificate ID"
            className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold uppercase tracking-wide text-navy-950 outline-none focus:border-navy-600 focus:ring-2 focus:ring-navy-100"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-2 rounded-xl bg-gold-500 px-5 py-3 text-sm font-bold text-navy-950 transition hover:bg-gold-400"
          >
            <Search size={16} /> Verify
          </button>
        </form>

        <div className="mt-10">
          {state.kind === "loading" && (
            <p className="text-center text-sm font-semibold text-slate-500">Checking certificate…</p>
          )}

          {state.kind === "missing" && (
            <div className="mx-auto max-w-xl rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
              <ShieldX className="mx-auto text-red-600" size={36} />
              <h2 className="mt-3 text-lg font-extrabold text-red-700">Certificate not found</h2>
              <p className="mt-1 text-sm text-red-700/80">
                No certificate matches this ID. Please check the ID and try again. If you still think it is
                genuine, contact Narayanix Connect.
              </p>
            </div>
          )}

          {state.kind === "error" && (
            <div className="mx-auto max-w-xl rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center text-sm font-semibold text-amber-800">
              {state.message}
            </div>
          )}

          {state.kind === "found" && <Result cert={state.cert} branding={state.branding} />}

          {state.kind === "idle" && (
            <div className="mx-auto max-w-3xl rounded-2xl border border-navy-950/5 bg-white p-6 sm:p-8">
              <h2 className="text-lg font-extrabold text-navy-950">How certificate verification works</h2>
              <ol className="mt-4 list-decimal space-y-2 pl-5 text-sm leading-6 text-slate-600">
                <li>Find the Certificate ID printed on the certificate (for example NXC-INT-2026-7K9Q2M), or scan its QR code.</li>
                <li>Enter the ID above and press Verify. The QR code opens the same check directly.</li>
                <li>
                  You will see whether the certificate was issued by Narayanix Connect and whether it is still valid, along with the
                  holder's name, programme and dates. A withdrawn certificate is clearly marked as no longer valid.
                </li>
              </ol>
              <p className="mt-4 text-sm text-slate-500">
                Results for individual certificates are private to the person who checks them and are not listed on search engines. Need help?{" "}
                <Link to="/contact" className="font-semibold text-navy-700 underline-offset-4 hover:text-gold-600 hover:underline">
                  Contact Narayanix Connect
                </Link>
                .
              </p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function Result({ cert, branding }: { cert: PublicCertificate; branding: Branding }) {
  const revoked = cert.status === "Revoked";

  return (
    <div className="space-y-6">
      <div
        className={`mx-auto max-w-3xl rounded-2xl border p-5 sm:p-6 ${
          revoked ? "border-red-200 bg-red-50" : "border-emerald-200 bg-emerald-50"
        }`}
      >
        <div className="flex items-start gap-3">
          {revoked ? (
            <ShieldAlert className="mt-0.5 flex-none text-red-600" size={28} />
          ) : (
            <BadgeCheck className="mt-0.5 flex-none text-emerald-600" size={28} />
          )}
          <div>
            <h2 className={`text-lg font-extrabold ${revoked ? "text-red-700" : "text-emerald-700"}`}>
              {revoked ? "This certificate has been revoked" : "Verified — this certificate is genuine"}
            </h2>
            <p className={`mt-1 text-sm ${revoked ? "text-red-700/80" : "text-emerald-800/80"}`}>
              {revoked
                ? "Narayanix Connect has withdrawn this certificate. It is no longer valid."
                : "Issued by Narayanix Connect. The details below match our records."}
            </p>
          </div>
        </div>

        <dl className="mt-5 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
          <Item label="Name" value={cert.studentName} />
          <Item label="College / Institute" value={cert.college} />
          <Item label="Program" value={`${cert.programType} — ${cert.domain}`} />
          <Item label="Project" value={cert.projectName} />
          <Item label="Tech stack" value={cert.techStack} />
          <Item label="Duration" value={`${durationOf(cert)} (${formatDate(cert.startDate)} to ${formatDate(cert.endDate)})`} />
          <Item label="Certificate ID" value={cert.certificateId} />
          <Item label="Issue date" value={formatDate(cert.issueDate)} />
        </dl>
      </div>

      <div className="mx-auto max-w-5xl overflow-hidden rounded-xl border border-slate-200 bg-white p-2 shadow-sm sm:p-3">
        <CertificateView cert={cert} branding={branding} />
      </div>

      {!revoked && (
        <div className="text-center">
          <button
            onClick={async () => {
              // Wait for fonts and every certificate image before the print dialog opens.
              if (document.fonts?.ready) await document.fonts.ready;
              const images = Array.from(document.querySelectorAll<HTMLImageElement>(".nxc-cert img"));
              await Promise.allSettled(images.map(img => img.decode()));
              if (images.some(img => !img.naturalWidth) &&
                !window.confirm("Some certificate images are unavailable. Print without them?")) return;
              window.print();
            }}
            className="inline-flex items-center gap-2 rounded-xl bg-navy-900 px-5 py-3 text-sm font-bold text-white transition hover:bg-navy-800"
          >
            <Download size={16} /> Download / Print PDF
          </button>
          <p className="mt-2 text-xs text-slate-500">
            In the print window choose &ldquo;Save as PDF&rdquo; (paper: A4, landscape, margins: none).
          </p>
        </div>
      )}
    </div>
  );
}

function Item({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{label}</dt>
      <dd className="font-semibold text-navy-950">{value}</dd>
    </div>
  );
}

export default VerifyCertificate;
