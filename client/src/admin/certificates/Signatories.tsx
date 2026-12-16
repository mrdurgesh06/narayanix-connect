import { useState } from "react";
import { Archive, CheckCircle2, Loader2, PauseCircle, Pencil, PenLine, Plus, RotateCcw, ShieldCheck, Star } from "lucide-react";
import toast from "react-hot-toast";

import { signatoriesApi } from "../../api/certApi";
import type { SignatoryItem } from "../../api/certificates";
import { apiError } from "../auth";
import { emptyImage, ImageField, type ImageValue } from "./pickers";
import { MasterBody, MasterToolbar, runAction, stateBadgeTone, useMasterList } from "./masters";
import { Badge, btnGhost, btnPrimary, checker, ConfirmDialog, EmptyState, Field, inputClass, Modal, PageHeader, SecureImage } from "./ui";
import { useMaxImageMb } from "./useOptions";

function Signatories() {
  const list = useMasterList<SignatoryItem>(signatoriesApi.list, 12);
  const maxMb = useMaxImageMb();
  const [editing, setEditing] = useState<SignatoryItem | "new" | null>(null);
  const [confirm, setConfirm] = useState<{ s: SignatoryItem; action: "deactivate" | "archive" | "default" } | null>(null);
  const [busy, setBusy] = useState(false);

  const act = (s: SignatoryItem, action: "activate" | "deactivate" | "archive" | "restore" | "default", ok: string) =>
    runAction(() => signatoriesApi.action(s.id, action), ok, list.reload);

  return (
    <div className="space-y-5">
      <PageHeader
        icon={<PenLine size={11} />}
        title="Authorized Signatories"
        subtitle="People who sign certificates. Their signature image (and optional company seal) is added automatically when you select them. Restricted to authorized admins."
        actions={<button className={btnPrimary} onClick={() => setEditing("new")}><Plus size={16} /> Add signatory</button>}
      />

      <div className="flex items-start gap-2.5 rounded-xl border border-gold-300 bg-gold-100/60 px-4 py-3 text-xs text-navy-950">
        <ShieldCheck size={16} className="mt-0.5 flex-none text-gold-600" />
        <span>Signature images are sensitive. They are stored in a private container, shown only to admins with this permission, and never exposed by a public link.</span>
      </div>

      <MasterToolbar {...list} onSearch={list.setSearch} onStatus={list.setStatus} onReload={list.reload} placeholder="Search name or designation…" />

      <MasterBody
        list={list}
        minCard={300}
        empty={
          <EmptyState
            icon={<PenLine size={26} />}
            title={list.search || list.status !== "current" ? "No signatories match this filter" : "No authorized signatories yet"}
            text="Add the person who signs your certificates, with a transparent PNG of their signature."
            action={<button className={btnPrimary} onClick={() => setEditing("new")}><Plus size={16} /> Add signatory</button>}
          />
        }
        render={(s) => {
          const state = stateBadgeTone(s);
          return (
            <article key={s.id} className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
              <div className={`grid h-28 grid-cols-[1fr_auto] items-center gap-2 border-b border-slate-100 px-3 ${checker}`}>
                <SecureImage kind="signature" imageKey={s.signatureKey} alt={`${s.fullName} signature`} className="h-24 w-full" />
                {s.sealKey && <SecureImage kind="seal" imageKey={s.sealKey} alt={`${s.fullName} seal`} className="h-20 w-20" />}
              </div>
              <div className="flex flex-1 flex-col gap-3 p-4">
                <div className="min-w-0">
                  <h3 className="truncate text-sm font-extrabold text-navy-950" title={s.fullName}>{s.fullName}</h3>
                  <p className="truncate text-xs text-slate-500">{s.designation}</p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {s.isDefault && <Badge tone="gold"><Star size={10} /> Default</Badge>}
                    <Badge tone={state.tone}>{state.text}</Badge>
                    {s.sealKey && <Badge tone="sky">Has seal</Badge>}
                  </div>
                </div>
                <div className="mt-auto flex flex-wrap gap-1.5">
                  <button className={btnGhost + " !px-2.5 !py-1.5 !text-xs"} onClick={() => setEditing(s)}><Pencil size={13} /> Edit</button>
                  {s.isArchived ? (
                    <button className={btnGhost + " !px-2.5 !py-1.5 !text-xs"} onClick={() => act(s, "restore", "Signatory restored.")}><RotateCcw size={13} /> Restore</button>
                  ) : (
                    <>
                      {!s.isDefault && s.isActive && (
                        <button className={btnGhost + " !px-2.5 !py-1.5 !text-xs"} onClick={() => setConfirm({ s, action: "default" })}><Star size={13} /> Set default</button>
                      )}
                      {s.isActive ? (
                        <button className={btnGhost + " !px-2.5 !py-1.5 !text-xs"} disabled={s.isDefault} title={s.isDefault ? "Choose another default first" : undefined} onClick={() => setConfirm({ s, action: "deactivate" })}><PauseCircle size={13} /> Deactivate</button>
                      ) : (
                        <button className={btnGhost + " !px-2.5 !py-1.5 !text-xs"} onClick={() => act(s, "activate", "Signatory activated.")}><CheckCircle2 size={13} /> Activate</button>
                      )}
                      <button className={btnGhost + " !px-2.5 !py-1.5 !text-xs"} disabled={s.isDefault} title={s.isDefault ? "Choose another default first" : undefined} onClick={() => setConfirm({ s, action: "archive" })}><Archive size={13} /> Archive</button>
                    </>
                  )}
                </div>
              </div>
            </article>
          );
        }}
      />

      {editing && (
        <SignatoryForm s={editing === "new" ? null : editing} maxMb={maxMb} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); list.reload(); }} />
      )}

      {confirm && (
        <ConfirmDialog
          busy={busy}
          danger={confirm.action !== "default"}
          title={confirm.action === "default" ? "Set as default signatory?" : confirm.action === "archive" ? "Archive this signatory?" : "Deactivate this signatory?"}
          confirmLabel={confirm.action === "default" ? "Set as default" : confirm.action === "archive" ? "Archive" : "Deactivate"}
          message={
            confirm.action === "default"
              ? <>“{confirm.s.fullName}” will be pre-selected on the certificate forms.</>
              : <>“{confirm.s.fullName}” will no longer be offered for new certificates. Certificates already issued keep their signature.</>
          }
          onCancel={() => setConfirm(null)}
          onConfirm={async () => {
            setBusy(true);
            const done = await act(confirm.s, confirm.action, confirm.action === "default" ? "Default signatory updated." : confirm.action === "archive" ? "Signatory archived." : "Signatory deactivated.");
            setBusy(false);
            if (done) setConfirm(null);
          }}
        />
      )}
    </div>
  );
}

function SignatoryForm({ s, maxMb, onClose, onSaved }: { s: SignatoryItem | null; maxMb: number; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(s?.fullName ?? "");
  const [designation, setDesignation] = useState(s?.designation ?? "");
  const [sig, setSig] = useState<ImageValue>(emptyImage(s?.signatureKey ?? ""));
  const [seal, setSeal] = useState<ImageValue>(emptyImage(s?.sealKey ?? ""));
  const [removeSeal, setRemoveSeal] = useState(false);
  const [isDefault, setIsDefault] = useState(false);
  const [errors, setErrors] = useState<{ name?: string; designation?: string; sig?: string }>({});
  const [saving, setSaving] = useState(false);

  const save = async () => {
    const next: typeof errors = {};
    if (name.trim().length < 2) next.name = "Please enter the full name.";
    if (designation.trim().length < 2) next.designation = "Please enter the designation.";
    if (!sig.file && !sig.existingKey) next.sig = "Please upload the signature or choose one from Azure.";
    setErrors(next);
    if (Object.keys(next).length) return;

    const form = new FormData();
    form.append("FullName", name.trim());
    form.append("Designation", designation.trim());
    if (sig.file) form.append("Signature", sig.file);
    else if (sig.existingKey && sig.existingKey !== s?.signatureKey) form.append("ExistingSignatureKey", sig.existingKey);
    else if (!s) form.append("ExistingSignatureKey", sig.existingKey);
    if (seal.file) form.append("Seal", seal.file);
    else if (seal.existingKey && seal.existingKey !== s?.sealKey) form.append("ExistingSealKey", seal.existingKey);
    if (removeSeal && !seal.file && !seal.existingKey) form.append("RemoveSeal", "true");
    form.append("IsDefault", String(isDefault));

    setSaving(true);
    try {
      if (s) await signatoriesApi.update(s.id, form);
      else await signatoriesApi.create(form);
      toast.success(s ? "Signatory updated." : "Signatory added.");
      onSaved();
    } catch (e) {
      toast.error(apiError(e, "Unable to save the signatory."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={s ? "Edit authorized signatory" : "Add authorized signatory"}
      size="lg"
      busy={saving}
      onClose={onClose}
      footer={
        <>
          <button className={btnGhost} onClick={onClose} disabled={saving}>Cancel</button>
          <button className={btnPrimary} onClick={save} disabled={saving}>{saving && <Loader2 size={15} className="animate-spin" />} {s ? "Save changes" : "Add signatory"}</button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Full name" required error={errors.name}>
          <input className={inputClass} value={name} maxLength={100} onChange={(e) => setName(e.target.value)} autoFocus />
        </Field>
        <Field label="Designation" required error={errors.designation} hint="e.g. Founder & CEO">
          <input className={inputClass} value={designation} maxLength={100} onChange={(e) => setDesignation(e.target.value)} />
        </Field>
        <div className="sm:col-span-2">
          <ImageField kind="signature" label="Signature image" value={sig} maxMb={maxMb} error={errors.sig}
            onChange={(v) => { setSig(v); setErrors((x) => ({ ...x, sig: undefined })); }}
            hint="Use a PNG with a transparent background so the signature sits cleanly on the line." />
        </div>
        <div className="sm:col-span-2">
          <ImageField kind="seal" label="Company seal" optional value={seal} maxMb={maxMb}
            onChange={(v) => { setSeal(v); setRemoveSeal(false); }} onRemove={() => setRemoveSeal(true)}
            hint="Optional. Printed between the QR code and the signature when this signatory is selected." />
        </div>
        {(!s || (!s.isDefault && s.isActive)) && (
          <label className="flex items-center gap-2 text-sm font-semibold text-navy-950 sm:col-span-2">
            <input type="checkbox" className="h-4 w-4 accent-navy-700" checked={isDefault} onChange={(e) => setIsDefault(e.target.checked)} />
            Use as the default signatory
          </label>
        )}
      </div>
    </Modal>
  );
}

export default Signatories;
