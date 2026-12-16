import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown, FolderOpen, ImagePlus, Loader2, Search, X } from "lucide-react";

import { checkImageFile, listAssets, prettyKey } from "../../api/images";
import type { ImageKind } from "../../api/certificates";
import { btnGhost, checker, inputClass, Modal, SecureImage, Thumb } from "./ui";

/* ---------------- searchable dropdown with thumbnails ---------------- */

export type ThumbOption = {
  value: string;
  label: string;
  sublabel?: string;
  badge?: string;
  /** Private Azure image shown as the thumbnail. */
  thumb?: { kind: ImageKind; key: string | null | undefined };
};

export function ThumbSelect({
  options, value, onChange, placeholder = "Select…", emptyLabel, disabled, invalid, searchable = true, id,
}: {
  options: ThumbOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  /** Adds an extra first row that clears the choice (value ""). */
  emptyLabel?: string;
  disabled?: boolean;
  invalid?: boolean;
  searchable?: boolean;
  id?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const selected = options.find((o) => o.value === value);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = q ? options.filter((o) => `${o.label} ${o.sublabel ?? ""}`.toLowerCase().includes(q)) : options;
    return emptyLabel && !q ? [{ value: "", label: emptyLabel } as ThumbOption, ...filtered] : filtered;
  }, [options, query, emptyLabel]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const choose = (o: ThumbOption) => {
    onChange(o.value);
    setOpen(false);
    setQuery("");
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) return setOpen(true);
      setActive((a) => Math.min(rows.length - 1, Math.max(0, a + (e.key === "ArrowDown" ? 1 : -1))));
    } else if (e.key === "Enter" && open && rows[active]) {
      e.preventDefault();
      choose(rows[active]);
    } else if (e.key === "Escape" && open) {
      e.stopPropagation();
      setOpen(false);
    }
  };

  return (
    <div ref={root} className="relative" onKeyDown={onKey}>
      <button
        type="button"
        id={id}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => {
          setOpen((o) => !o);
          setActive(Math.max(0, rows.findIndex((r) => r.value === value)));
        }}
        className={`flex w-full items-center gap-2.5 rounded-lg border bg-white px-2.5 py-1.5 text-left text-sm outline-none transition focus:ring-2 focus:ring-navy-100 disabled:bg-slate-50 ${
          invalid ? "border-red-400" : "border-slate-300 focus:border-navy-600"
        }`}
      >
        {selected?.thumb ? <Thumb kind={selected.thumb.kind} imageKey={selected.thumb.key} size={34} /> : null}
        <span className="min-w-0 flex-1">
          {selected ? (
            <>
              <span className="block truncate font-semibold text-navy-950">{selected.label}</span>
              {selected.sublabel && <span className="block truncate text-[11px] text-slate-500">{selected.sublabel}</span>}
            </>
          ) : (
            <span className="block truncate py-1 text-slate-400">{placeholder}</span>
          )}
        </span>
        <ChevronDown size={16} className={`flex-none text-slate-400 transition ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="absolute left-0 right-0 top-full z-40 mt-1 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
          {searchable && options.length > 6 && (
            <div className="relative border-b border-slate-100 p-2">
              <Search size={14} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                autoFocus
                value={query}
                onChange={(e) => { setQuery(e.target.value); setActive(0); }}
                placeholder="Search…"
                className="w-full rounded-md border border-slate-200 py-1.5 pl-8 pr-2 text-sm outline-none focus:border-navy-600"
              />
            </div>
          )}
          <ul role="listbox" className="max-h-72 overflow-y-auto py-1">
            {rows.length === 0 && <li className="px-3 py-4 text-center text-sm text-slate-500">Nothing found</li>}
            {rows.map((o, i) => (
              <li
                key={o.value || "__empty"}
                role="option"
                aria-selected={o.value === value}
                onMouseEnter={() => setActive(i)}
                onClick={() => choose(o)}
                className={`flex cursor-pointer items-center gap-2.5 px-2.5 py-1.5 ${i === active ? "bg-navy-50" : ""}`}
              >
                {o.thumb ? <Thumb kind={o.thumb.kind} imageKey={o.thumb.key} size={36} /> : <span className="w-0" />}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-navy-950">{o.label}</span>
                  {o.sublabel && <span className="block truncate text-[11px] text-slate-500">{o.sublabel}</span>}
                </span>
                {o.badge && <span className="flex-none rounded-full bg-gold-100 px-2 py-0.5 text-[10px] font-bold text-gold-600">{o.badge}</span>}
                {o.value === value && <Check size={15} className="flex-none text-navy-700" />}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/* ---------------- image field: upload a new file OR pick one already in Azure ---------------- */

export type ImageValue = { file: File | null; existingKey: string };

export const emptyImage = (existingKey = ""): ImageValue => ({ file: null, existingKey });

export function ImageField({
  kind, value, onChange, maxMb, error, hint, label, optional, onRemove, compact,
}: {
  kind: ImageKind;
  value: ImageValue;
  onChange: (v: ImageValue) => void;
  maxMb: number;
  error?: string | null;
  hint?: string;
  label: string;
  optional?: boolean;
  /** Shown when there is an image and the image is optional (e.g. remove the seal). */
  onRemove?: () => void;
  compact?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [picker, setPicker] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);

  useEffect(() => {
    if (!value.file) return setPreview(null);
    const url = URL.createObjectURL(value.file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [value.file]);

  const pick = (file: File | undefined) => {
    if (!file) return;
    const problem = checkImageFile(file, maxMb);
    setLocalError(problem);
    if (!problem) onChange({ file, existingKey: "" });
  };

  const has = Boolean(value.file || value.existingKey);
  const shownError = localError || error;

  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <span className="text-xs font-bold uppercase tracking-wide text-slate-600">
          {label}
          {!optional && <span className="ml-0.5 text-red-500">*</span>}
        </span>
        {optional && <span className="text-[10px] font-semibold uppercase text-slate-400">Optional</span>}
      </div>

      <div className={`flex gap-3 rounded-xl border bg-white p-3 ${shownError ? "border-red-300" : "border-slate-200"} ${compact ? "flex-col sm:flex-row" : "flex-col sm:flex-row"}`}>
        <div className={`flex h-28 w-full flex-none items-center justify-center overflow-hidden rounded-lg border border-slate-200 sm:w-40 ${checker}`}>
          {preview ? (
            <img src={preview} alt={`${label} preview`} className="h-full w-full object-contain p-1.5" />
          ) : value.existingKey ? (
            <SecureImage kind={kind} imageKey={value.existingKey} alt={`${label} preview`} className="h-full w-full p-1.5" />
          ) : (
            <span className="px-2 text-center text-xs font-semibold text-slate-400">No image selected</span>
          )}
        </div>

        <div className="flex min-w-0 flex-1 flex-col justify-between gap-2">
          <div className="min-w-0 text-xs text-slate-500">
            {value.file ? (
              <span className="block truncate"><b className="text-navy-950">{value.file.name}</b> ({Math.round(value.file.size / 1024)} KB), will be uploaded when you save.</span>
            ) : value.existingKey ? (
              <span className="block truncate">Saved image: <b className="text-navy-950">{prettyKey(value.existingKey)}</b></span>
            ) : (
              <span>{hint ?? `PNG, JPG or WebP, up to ${maxMb} MB.`}</span>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={btnGhost} onClick={() => input.current?.click()}>
              <ImagePlus size={15} /> {has ? "Replace" : "Upload"}
            </button>
            <button type="button" className={btnGhost} onClick={() => setPicker(true)}>
              <FolderOpen size={15} /> Choose from Azure
            </button>
            {has && optional && onRemove && (
              <button type="button" className={btnGhost} onClick={() => { onChange(emptyImage()); setLocalError(null); onRemove(); }}>
                <X size={15} /> Remove
              </button>
            )}
          </div>
          <input
            ref={input}
            type="file"
            hidden
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }}
          />
        </div>
      </div>

      {shownError ? (
        <span role="alert" className="mt-1 block text-[11px] font-semibold text-red-600">{shownError}</span>
      ) : hint && has ? (
        <span className="mt-1 block text-[11px] text-slate-400">{hint}</span>
      ) : null}

      {picker && (
        <AzureImagePicker
          kind={kind}
          selected={value.existingKey}
          onClose={() => setPicker(false)}
          onPick={(key) => { onChange({ file: null, existingKey: key }); setLocalError(null); setPicker(false); }}
        />
      )}
    </div>
  );
}

/** Lists the image files already in the Azure folder for this kind and lets the admin reuse one. */
export function AzureImagePicker({
  kind, selected, onPick, onClose,
}: { kind: ImageKind; selected?: string; onPick: (key: string) => void; onClose: () => void }) {
  const [keys, setKeys] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");

  useEffect(() => {
    let cancelled = false;
    listAssets(kind)
      .then((k) => !cancelled && setKeys(k))
      .catch((e) => {
        if (cancelled) return;
        setError(e?.response?.data?.message ?? "Could not list the images stored in Azure.");
      });
    return () => { cancelled = true; };
  }, [kind]);

  const shown = (keys ?? []).filter((k) => !q.trim() || k.toLowerCase().includes(q.trim().toLowerCase()));

  const body: ReactNode = error ? (
    <p className="rounded-lg bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{error}</p>
  ) : keys === null ? (
    <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-500"><Loader2 className="animate-spin" size={18} /> Loading images…</div>
  ) : shown.length === 0 ? (
    <p className="py-10 text-center text-sm text-slate-500">{keys.length === 0 ? "No images are stored in this Azure folder yet." : "No image matches your search."}</p>
  ) : (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
      {shown.map((k) => (
        <li key={k}>
          <button
            type="button"
            onClick={() => onPick(k)}
            className={`group w-full overflow-hidden rounded-xl border text-left transition hover:border-navy-600 hover:shadow ${k === selected ? "border-gold-500 ring-2 ring-gold-300" : "border-slate-200"}`}
          >
            <div className={`flex h-24 items-center justify-center ${checker}`}>
              <SecureImage kind={kind} imageKey={k} alt={prettyKey(k)} className="h-full w-full p-2" />
            </div>
            <div className="truncate border-t border-slate-100 px-2 py-1.5 text-[11px] font-semibold text-navy-950" title={k}>{prettyKey(k)}</div>
          </button>
        </li>
      ))}
    </ul>
  );

  return (
    <Modal title="Choose an image already in Azure" size="lg" level={2} onClose={onClose}>
      <div className="mb-3 relative">
        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input className={inputClass + " pl-9"} placeholder="Search file name…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {body}
    </Modal>
  );
}
