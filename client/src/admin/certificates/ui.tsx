import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, Loader2, X } from "lucide-react";

import { useAssetUrl } from "../../api/images";
import type { ImageKind } from "../../api/certificates";

/* Shared building blocks for the certificate management pages (navy + gold admin theme). */

export const inputClass =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-navy-950 outline-none transition placeholder:text-slate-400 focus:border-navy-600 focus:ring-2 focus:ring-navy-100 disabled:bg-slate-50 disabled:text-slate-500";

export const btnPrimary =
  "inline-flex items-center justify-center gap-2 rounded-lg bg-gold-500 px-4 py-2 text-sm font-bold text-navy-950 transition hover:bg-gold-400 disabled:cursor-not-allowed disabled:opacity-60";
export const btnNavy =
  "inline-flex items-center justify-center gap-2 rounded-lg bg-navy-900 px-4 py-2 text-sm font-bold text-white transition hover:bg-navy-800 disabled:cursor-not-allowed disabled:opacity-60";
export const btnGhost =
  "inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-bold text-navy-900 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60";
export const btnDanger =
  "inline-flex items-center justify-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-bold text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-60";

export const checker =
  "bg-[linear-gradient(45deg,#e2e8f0_25%,transparent_25%,transparent_75%,#e2e8f0_75%),linear-gradient(45deg,#e2e8f0_25%,transparent_25%,transparent_75%,#e2e8f0_75%)] bg-[length:12px_12px] bg-[position:0_0,6px_6px] bg-white";

export function Field({
  label, hint, error, required, children, className = "",
}: { label: string; hint?: string; error?: string | null; required?: boolean; children: ReactNode; className?: string }) {
  return (
    <div className={className}>
      <label className="block">
        <span className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-600">
          {label}
          {required && <span className="ml-0.5 text-red-500">*</span>}
        </span>
        {children}
      </label>
      {error ? (
        <span role="alert" className="mt-1 block text-[11px] font-semibold text-red-600">{error}</span>
      ) : hint ? (
        <span className="mt-1 block text-[11px] text-slate-400">{hint}</span>
      ) : null}
    </div>
  );
}

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 py-16 text-slate-500" role="status">
      <Loader2 className="animate-spin" size={22} />
      {label && <span className="text-sm font-semibold">{label}</span>}
    </div>
  );
}

export function PageHeader({
  icon, title, subtitle, actions,
}: { icon: ReactNode; title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="relative overflow-hidden rounded-2xl bg-navy-950 p-5 shadow-[0_16px_40px_-20px_rgba(7,20,46,0.4)] sm:p-6">
      <div className="pointer-events-none absolute inset-0 bg-grid opacity-50" />
      <div className="relative flex flex-col items-start justify-between gap-4 lg:flex-row lg:items-center">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.15em] text-white/70">
            <span className="text-gold-400">{icon}</span> Certificates
          </div>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">{title}</h1>
          {subtitle && <p className="mt-2 max-w-2xl text-sm text-white/60">{subtitle}</p>}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
    </div>
  );
}

export function EmptyState({ icon, title, text, action }: { icon: ReactNode; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-navy-50 text-navy-700">{icon}</div>
      <h3 className="mt-4 text-base font-extrabold text-navy-950">{title}</h3>
      {text && <p className="mt-1 max-w-sm text-sm text-slate-500">{text}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

const tones = {
  green: "bg-emerald-100 text-emerald-700",
  red: "bg-red-100 text-red-700",
  amber: "bg-amber-100 text-amber-800",
  slate: "bg-slate-100 text-slate-600",
  sky: "bg-sky-100 text-sky-700",
  violet: "bg-violet-100 text-violet-700",
  gold: "bg-gold-100 text-gold-600",
} as const;

export function Badge({ tone = "slate", children }: { tone?: keyof typeof tones; children: ReactNode }) {
  return <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${tones[tone]}`}>{children}</span>;
}

export function Pagination({
  page, pageSize, total, onPage,
}: { page: number; pageSize: number; total: number; onPage: (page: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (total === 0) return null;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <div className="mt-4 flex flex-col items-center justify-between gap-2 text-sm text-slate-600 sm:flex-row">
      <span>
        Showing <b className="text-navy-950">{from}-{to}</b> of <b className="text-navy-950">{total}</b>
      </span>
      <div className="flex items-center gap-1">
        <button className={btnGhost + " !px-2.5"} disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page">
          <ChevronLeft size={16} />
        </button>
        <span className="px-2 font-semibold text-navy-950">Page {page} / {pages}</span>
        <button className={btnGhost + " !px-2.5"} disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Next page">
          <ChevronRight size={16} />
        </button>
      </div>
    </div>
  );
}

/** Debounced copy of a value (search boxes). */
export function useDebounced<T>(value: T, ms = 350): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/* ---------------- modal ---------------- */

type ModalProps = {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  size?: "sm" | "md" | "lg" | "xl";
  /** Stacked dialogs (confirm, image picker) sit above a form modal. */
  level?: 1 | 2;
  busy?: boolean;
};

const widths = { sm: "max-w-md", md: "max-w-xl", lg: "max-w-3xl", xl: "max-w-5xl" };

export function Modal({ title, onClose, children, footer, size = "md", level = 1, busy }: ModalProps) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    document.body.style.overflow = "hidden";
    panel.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      // Only the last open modal gives the page its scrolling back.
      if (document.querySelectorAll("[data-modal]").length <= 1) document.body.style.overflow = "";
      previous?.focus?.();
    };
  }, [onClose, busy]);

  return createPortal(
    <div
      data-modal
      className={`fixed inset-0 flex items-end justify-center bg-navy-950/60 p-0 backdrop-blur-sm sm:items-center sm:p-4 ${level === 2 ? "z-[70]" : "z-[60]"}`}
      onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}
    >
      <div
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`flex max-h-[100dvh] w-full flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl outline-none sm:max-h-[92vh] sm:rounded-2xl ${widths[size]}`}
      >
        <div className="flex flex-none items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
          <h2 id={titleId} className="truncate text-base font-extrabold text-navy-950">{title}</h2>
          <button onClick={onClose} disabled={busy} aria-label="Close" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 disabled:opacity-40">
            <X size={18} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex flex-none flex-wrap items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3">{footer}</div>}
      </div>
    </div>,
    document.body
  );
}

export function ConfirmDialog({
  title, message, confirmLabel = "Confirm", danger, busy, onConfirm, onCancel, reasonLabel, extra,
}: {
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: (reason: string) => void;
  onCancel: () => void;
  /** Shows an optional text box (e.g. revoke reason). */
  reasonLabel?: string;
  extra?: ReactNode;
}) {
  const [reason, setReason] = useState("");
  return (
    <Modal
      title={title}
      size="sm"
      level={2}
      busy={busy}
      onClose={onCancel}
      footer={
        <>
          <button className={btnGhost} onClick={onCancel} disabled={busy}>Cancel</button>
          <button className={danger ? btnDanger : btnPrimary} onClick={() => onConfirm(reason.trim())} disabled={busy}>
            {busy && <Loader2 size={15} className="animate-spin" />} {confirmLabel}
          </button>
        </>
      }
    >
      <div className="space-y-3 text-sm text-slate-600">
        <div>{message}</div>
        {extra}
        {reasonLabel && (
          <Field label={reasonLabel}>
            <textarea className={inputClass} rows={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
        )}
      </div>
    </Modal>
  );
}

/* ---------------- images ---------------- */

/** An image from the private Azure container, loaded through the authenticated backend. */
export function SecureImage({
  kind, imageKey, alt, className = "", fit = "contain",
}: { kind: ImageKind; imageKey: string | null | undefined; alt: string; className?: string; fit?: "contain" | "cover" }) {
  const { url, loading, failed } = useAssetUrl(kind, imageKey);
  const fitClass = fit === "cover" ? "object-cover" : "object-contain";

  if (!imageKey) {
    return <div className={`flex items-center justify-center text-[10px] font-semibold uppercase tracking-wide text-slate-400 ${className}`}>No image</div>;
  }
  if (loading) return <div className={`animate-pulse bg-slate-200 ${className}`} aria-label="Loading image" />;
  if (failed || !url) {
    return <div title="This image could not be loaded" className={`flex items-center justify-center bg-red-50 text-[10px] font-semibold text-red-500 ${className}`}>Unavailable</div>;
  }
  return <img src={url} alt={alt} className={`${fitClass} ${className}`} loading="lazy" />;
}

/** Small square thumbnail on a checkerboard (so transparent PNGs are visible). */
export function Thumb({ kind, imageKey, size = 40, alt = "" }: { kind: ImageKind; imageKey: string | null | undefined; size?: number; alt?: string }) {
  return (
    <span className={`flex flex-none items-center justify-center overflow-hidden rounded-md border border-slate-200 ${checker}`} style={{ width: size, height: size }}>
      <SecureImage kind={kind} imageKey={imageKey} alt={alt} className="h-full w-full p-0.5" />
    </span>
  );
}
