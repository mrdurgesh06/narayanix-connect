import { useState } from "react";
import { Archive, CheckCircle2, FolderKanban, Loader2, PauseCircle, Pencil, Plus, RotateCcw } from "lucide-react";
import toast from "react-hot-toast";

import { projectsApi } from "../../api/certApi";
import type { ProjectItem } from "../../api/certificates";
import { apiError } from "../auth";
import { emptyImage, ImageField, type ImageValue } from "./pickers";
import { MasterBody, MasterToolbar, runAction, stateBadgeTone, useMasterList } from "./masters";
import { Badge, btnGhost, btnPrimary, ConfirmDialog, EmptyState, Field, inputClass, Modal, PageHeader, Thumb } from "./ui";
import { useMaxImageMb } from "./useOptions";

function Projects() {
  const list = useMasterList<ProjectItem>(projectsApi.list, 12);
  const maxMb = useMaxImageMb();
  const [editing, setEditing] = useState<ProjectItem | "new" | null>(null);
  const [confirm, setConfirm] = useState<{ project: ProjectItem; action: "deactivate" | "archive" } | null>(null);
  const [busy, setBusy] = useState(false);

  const act = (p: ProjectItem, action: "activate" | "deactivate" | "archive" | "restore", ok: string) =>
    runAction(() => projectsApi.action(p.id, action), ok, list.reload);

  return (
    <div className="space-y-5">
      <PageHeader
        icon={<FolderKanban size={11} />}
        title="Projects"
        subtitle="The project a student worked on. Choosing a project while generating a certificate fills in its name, description, logo, tech stack and default domain."
        actions={<button className={btnPrimary} onClick={() => setEditing("new")}><Plus size={16} /> Add project</button>}
      />

      <MasterToolbar {...list} onSearch={list.setSearch} onStatus={list.setStatus} onReload={list.reload} placeholder="Search name, code or tech…" />

      <MasterBody
        list={list}
        minCard={320}
        empty={
          <EmptyState
            icon={<FolderKanban size={26} />}
            title={list.search || list.status !== "current" ? "No projects match this filter" : "No projects yet"}
            text="Add the projects your interns and trainees work on. They are then available in the certificate forms and in Excel uploads (by name or code)."
            action={<button className={btnPrimary} onClick={() => setEditing("new")}><Plus size={16} /> Add project</button>}
          />
        }
        render={(p) => {
          const state = stateBadgeTone(p);
          return (
            <article key={p.id} className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-start gap-3">
                <Thumb kind="project" imageKey={p.logoKey} size={56} alt={p.name} />
                <div className="min-w-0 flex-1">
                  <h3 className="truncate text-sm font-extrabold text-navy-950" title={p.name}>{p.name}</h3>
                  <p className="text-[11px] font-bold tracking-wide text-slate-400">{p.code}</p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5"><Badge tone={state.tone}>{state.text}</Badge></div>
                </div>
              </div>
              {p.description && <p className="line-clamp-2 text-xs text-slate-600">{p.description}</p>}
              <dl className="space-y-1 text-xs">
                {p.techStack && <div className="flex gap-2"><dt className="w-14 flex-none font-bold uppercase text-slate-400">Tech</dt><dd className="min-w-0 text-navy-950">{p.techStack}</dd></div>}
                {p.defaultDomain && <div className="flex gap-2"><dt className="w-14 flex-none font-bold uppercase text-slate-400">Domain</dt><dd className="min-w-0 text-navy-950">{p.defaultDomain}</dd></div>}
              </dl>
              <div className="mt-auto flex flex-wrap gap-1.5 pt-1">
                <button className={btnGhost + " !px-2.5 !py-1.5 !text-xs"} onClick={() => setEditing(p)}><Pencil size={13} /> Edit</button>
                {p.isArchived ? (
                  <button className={btnGhost + " !px-2.5 !py-1.5 !text-xs"} onClick={() => act(p, "restore", "Project restored.")}><RotateCcw size={13} /> Restore</button>
                ) : (
                  <>
                    {p.isActive ? (
                      <button className={btnGhost + " !px-2.5 !py-1.5 !text-xs"} onClick={() => setConfirm({ project: p, action: "deactivate" })}><PauseCircle size={13} /> Deactivate</button>
                    ) : (
                      <button className={btnGhost + " !px-2.5 !py-1.5 !text-xs"} onClick={() => act(p, "activate", "Project activated.")}><CheckCircle2 size={13} /> Activate</button>
                    )}
                    <button className={btnGhost + " !px-2.5 !py-1.5 !text-xs"} onClick={() => setConfirm({ project: p, action: "archive" })}><Archive size={13} /> Archive</button>
                  </>
                )}
              </div>
            </article>
          );
        }}
      />

      {editing && (
        <ProjectForm project={editing === "new" ? null : editing} maxMb={maxMb} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); list.reload(); }} />
      )}

      {confirm && (
        <ConfirmDialog
          busy={busy}
          danger
          title={confirm.action === "archive" ? "Archive this project?" : "Deactivate this project?"}
          confirmLabel={confirm.action === "archive" ? "Archive" : "Deactivate"}
          message={<>“{confirm.project.name}” will no longer be offered for new certificates. Certificates already issued keep their project details.</>}
          onCancel={() => setConfirm(null)}
          onConfirm={async () => {
            setBusy(true);
            const done = await act(confirm.project, confirm.action, confirm.action === "archive" ? "Project archived." : "Project deactivated.");
            setBusy(false);
            if (done) setConfirm(null);
          }}
        />
      )}
    </div>
  );
}

function ProjectForm({ project, maxMb, onClose, onSaved }: { project: ProjectItem | null; maxMb: number; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({
    name: project?.name ?? "",
    code: project?.code ?? "",
    description: project?.description ?? "",
    techStack: project?.techStack ?? "",
    defaultDomain: project?.defaultDomain ?? "",
    isActive: project?.isActive ?? true,
  });
  const [image, setImage] = useState<ImageValue>(emptyImage(project?.logoKey ?? ""));
  const [removeLogo, setRemoveLogo] = useState(false);
  const [errors, setErrors] = useState<{ name?: string; code?: string }>({});
  const [saving, setSaving] = useState(false);
  const set = (k: keyof typeof f, v: string | boolean) => setF((x) => ({ ...x, [k]: v }));

  const save = async () => {
    const next: typeof errors = {};
    if (f.name.trim().length < 2) next.name = "Please enter the project name.";
    if (f.code.trim() && !/^[A-Za-z0-9][A-Za-z0-9-]{1,29}$/.test(f.code.trim())) next.code = "Use 2-30 letters, digits or dashes.";
    setErrors(next);
    if (Object.keys(next).length) return;

    const form = new FormData();
    form.append("Name", f.name.trim());
    if (f.code.trim()) form.append("Code", f.code.trim().toUpperCase());
    form.append("Description", f.description.trim());
    form.append("TechStack", f.techStack.trim());
    form.append("DefaultDomain", f.defaultDomain.trim());
    form.append("IsActive", String(f.isActive));
    if (image.file) form.append("Image", image.file);
    else if (image.existingKey && image.existingKey !== project?.logoKey) form.append("ExistingKey", image.existingKey);
    if (removeLogo && !image.file && !image.existingKey) form.append("RemoveLogo", "true");

    setSaving(true);
    try {
      if (project) await projectsApi.update(project.id, form);
      else await projectsApi.create(form);
      toast.success(project ? "Project updated." : "Project added.");
      onSaved();
    } catch (e) {
      toast.error(apiError(e, "Unable to save the project."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={project ? "Edit project" : "Add project"}
      size="lg"
      busy={saving}
      onClose={onClose}
      footer={
        <>
          <button className={btnGhost} onClick={onClose} disabled={saving}>Cancel</button>
          <button className={btnPrimary} onClick={save} disabled={saving}>{saving && <Loader2 size={15} className="animate-spin" />} {project ? "Save changes" : "Add project"}</button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Project name" required error={errors.name}>
          <input className={inputClass} value={f.name} maxLength={150} onChange={(e) => set("name", e.target.value)} autoFocus />
        </Field>
        <Field label="Project code" error={errors.code} hint={project ? undefined : "Optional. Generated from the name when empty. Used in Excel uploads."}>
          <input className={inputClass + " uppercase"} value={f.code} maxLength={30} onChange={(e) => set("code", e.target.value)} />
        </Field>
        <Field label="Description" className="sm:col-span-2" hint="Printed after the project name, e.g. “an Education Technology Platform”.">
          <input className={inputClass} value={f.description} maxLength={200} onChange={(e) => set("description", e.target.value)} />
        </Field>
        <Field label="Technology stack" hint="e.g. React, Node.js, MongoDB">
          <input className={inputClass} value={f.techStack} maxLength={300} onChange={(e) => set("techStack", e.target.value)} />
        </Field>
        <Field label="Default internship domain" hint="e.g. Full-Stack Development">
          <input className={inputClass} value={f.defaultDomain} maxLength={150} onChange={(e) => set("defaultDomain", e.target.value)} />
        </Field>
        <div className="sm:col-span-2">
          <ImageField
            kind="project"
            label="Project logo"
            optional
            value={image}
            maxMb={maxMb}
            onChange={(v) => { setImage(v); setRemoveLogo(false); }}
            onRemove={() => setRemoveLogo(true)}
            hint="Shown in the certificate header and, depending on the settings, as the watermark."
          />
        </div>
        <label className="flex items-center gap-2 text-sm font-semibold text-navy-950 sm:col-span-2">
          <input type="checkbox" className="h-4 w-4 accent-navy-700" checked={f.isActive} onChange={(e) => set("isActive", e.target.checked)} />
          Active (available when generating certificates)
        </label>
      </div>
    </Modal>
  );
}

export default Projects;
