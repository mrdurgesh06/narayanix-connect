import { useState } from "react";
import { Archive, Building2, CheckCircle2, Loader2, PauseCircle, Pencil, Plus, RotateCcw, Star } from "lucide-react";
import toast from "react-hot-toast";

import { logosApi } from "../../api/certApi";
import type { LogoItem } from "../../api/certificates";
import { apiError } from "../auth";
import { emptyImage, ImageField, type ImageValue } from "./pickers";
import { MasterBody, MasterToolbar, runAction, stateBadgeTone, useMasterList } from "./masters";
import { Badge, btnGhost, btnPrimary, checker, ConfirmDialog, EmptyState, Field, inputClass, Modal, PageHeader, SecureImage } from "./ui";
import { useMaxImageMb } from "./useOptions";

function CompanyLogos() {
  const list = useMasterList<LogoItem>(logosApi.list, 12);
  const maxMb = useMaxImageMb();
  const [editing, setEditing] = useState<LogoItem | "new" | null>(null);
  const [confirm, setConfirm] = useState<{ logo: LogoItem; action: "deactivate" | "archive" | "default" } | null>(null);
  const [busy, setBusy] = useState(false);

  const act = (logo: LogoItem, action: "activate" | "deactivate" | "archive" | "restore" | "default", ok: string) =>
    runAction(() => logosApi.action(logo.id, action), ok, list.reload);

  return (
    <div className="space-y-5">
      <PageHeader
        icon={<Building2 size={11} />}
        title="Company Logos"
        subtitle="Logos printed in the certificate header. Images are stored in your private Azure container; issued certificates keep the logo they were issued with."
        actions={<button className={btnPrimary} onClick={() => setEditing("new")}><Plus size={16} /> Add company logo</button>}
      />

      <MasterToolbar {...list} onSearch={list.setSearch} onStatus={list.setStatus} onReload={list.reload} placeholder="Search company name…" />

      <MasterBody
        list={list}
        empty={
          <EmptyState
            icon={<Building2 size={26} />}
            title={list.search || list.status !== "current" ? "No logos match this filter" : "No company logos yet"}
            text="Add the logo of your company. The default logo is used whenever a certificate does not pick another one."
            action={<button className={btnPrimary} onClick={() => setEditing("new")}><Plus size={16} /> Add company logo</button>}
          />
        }
        render={(logo) => {
          const state = stateBadgeTone(logo);
          return (
            <article key={logo.id} className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
              <div className={`flex h-36 items-center justify-center border-b border-slate-100 ${checker}`}>
                <SecureImage kind="company" imageKey={logo.imageKey} alt={logo.name} className="h-full w-full p-4" />
              </div>
              <div className="flex flex-1 flex-col gap-3 p-4">
                <div className="min-w-0">
                  <h3 className="truncate text-sm font-extrabold text-navy-950" title={logo.name}>{logo.name}</h3>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {logo.isDefault && <Badge tone="gold"><Star size={10} /> Default</Badge>}
                    <Badge tone={state.tone}>{state.text}</Badge>
                  </div>
                </div>
                <div className="mt-auto flex flex-wrap gap-1.5">
                  <button className={btnGhost + " !px-2.5 !py-1.5 !text-xs"} onClick={() => setEditing(logo)}><Pencil size={13} /> Edit</button>
                  {logo.isArchived ? (
                    <button className={btnGhost + " !px-2.5 !py-1.5 !text-xs"} onClick={() => act(logo, "restore", "Logo restored.")}><RotateCcw size={13} /> Restore</button>
                  ) : (
                    <>
                      {!logo.isDefault && logo.isActive && (
                        <button className={btnGhost + " !px-2.5 !py-1.5 !text-xs"} onClick={() => setConfirm({ logo, action: "default" })}><Star size={13} /> Set default</button>
                      )}
                      {logo.isActive ? (
                        <button className={btnGhost + " !px-2.5 !py-1.5 !text-xs"} disabled={logo.isDefault} title={logo.isDefault ? "Choose another default first" : undefined} onClick={() => setConfirm({ logo, action: "deactivate" })}><PauseCircle size={13} /> Deactivate</button>
                      ) : (
                        <button className={btnGhost + " !px-2.5 !py-1.5 !text-xs"} onClick={() => act(logo, "activate", "Logo activated.")}><CheckCircle2 size={13} /> Activate</button>
                      )}
                      <button className={btnGhost + " !px-2.5 !py-1.5 !text-xs"} disabled={logo.isDefault} title={logo.isDefault ? "Choose another default first" : undefined} onClick={() => setConfirm({ logo, action: "archive" })}><Archive size={13} /> Archive</button>
                    </>
                  )}
                </div>
              </div>
            </article>
          );
        }}
      />

      {editing && (
        <LogoForm
          logo={editing === "new" ? null : editing}
          maxMb={maxMb}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); list.reload(); }}
        />
      )}

      {confirm && (
        <ConfirmDialog
          busy={busy}
          danger={confirm.action !== "default"}
          title={confirm.action === "default" ? "Set as default logo?" : confirm.action === "archive" ? "Archive this logo?" : "Deactivate this logo?"}
          confirmLabel={confirm.action === "default" ? "Set as default" : confirm.action === "archive" ? "Archive" : "Deactivate"}
          message={
            confirm.action === "default"
              ? <>“{confirm.logo.name}” becomes the logo used when no other logo is selected.</>
              : <>“{confirm.logo.name}” will no longer be offered when generating certificates. Certificates already issued with it are not changed.</>
          }
          onCancel={() => setConfirm(null)}
          onConfirm={async () => {
            setBusy(true);
            const done = await act(confirm.logo, confirm.action, confirm.action === "default" ? "Default logo updated." : confirm.action === "archive" ? "Logo archived." : "Logo deactivated.");
            setBusy(false);
            if (done) setConfirm(null);
          }}
        />
      )}
    </div>
  );
}

function LogoForm({ logo, maxMb, onClose, onSaved }: { logo: LogoItem | null; maxMb: number; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(logo?.name ?? "");
  const [image, setImage] = useState<ImageValue>(emptyImage(logo?.imageKey ?? ""));
  const [isDefault, setIsDefault] = useState(false);
  const [errors, setErrors] = useState<{ name?: string; image?: string }>({});
  const [saving, setSaving] = useState(false);

  const save = async () => {
    const next: typeof errors = {};
    if (name.trim().length < 2) next.name = "Please enter the company name.";
    if (!image.file && !image.existingKey) next.image = "Please upload a logo or choose one from Azure.";
    setErrors(next);
    if (Object.keys(next).length) return;

    const form = new FormData();
    form.append("Name", name.trim());
    // Editing: only send an image field when the admin actually changed the image.
    if (image.file) form.append("Image", image.file);
    else if (image.existingKey && image.existingKey !== logo?.imageKey) form.append("ExistingKey", image.existingKey);
    else if (!logo) form.append("ExistingKey", image.existingKey);
    form.append("IsDefault", String(isDefault));

    setSaving(true);
    try {
      if (logo) await logosApi.update(logo.id, form);
      else await logosApi.create(form);
      toast.success(logo ? "Company logo updated." : "Company logo added.");
      onSaved();
    } catch (e) {
      toast.error(apiError(e, "Unable to save the logo."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={logo ? "Edit company logo" : "Add company logo"}
      busy={saving}
      onClose={onClose}
      footer={
        <>
          <button className={btnGhost} onClick={onClose} disabled={saving}>Cancel</button>
          <button className={btnPrimary} onClick={save} disabled={saving}>{saving && <Loader2 size={15} className="animate-spin" />} {logo ? "Save changes" : "Add logo"}</button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Company name" required error={errors.name}>
          <input className={inputClass} value={name} maxLength={150} onChange={(e) => setName(e.target.value)} placeholder="e.g. NarayaniX Connect" autoFocus />
        </Field>
        <ImageField kind="company" label="Logo image" value={image} onChange={(v) => { setImage(v); setErrors((x) => ({ ...x, image: undefined })); }} maxMb={maxMb} error={errors.image}
          hint="A transparent PNG looks best on the certificate. Replacing the image keeps the old file, so already issued certificates are unchanged." />
        {(!logo || (!logo.isDefault && logo.isActive)) && (
          <label className="flex items-center gap-2 text-sm font-semibold text-navy-950">
            <input type="checkbox" className="h-4 w-4 accent-navy-700" checked={isDefault} onChange={(e) => setIsDefault(e.target.checked)} />
            Use as the default logo
          </label>
        )}
      </div>
    </Modal>
  );
}

export default CompanyLogos;
