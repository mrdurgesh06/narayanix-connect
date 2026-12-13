import { useState, useRef, useEffect } from "react";
import { ImagePlus, Loader2 } from "lucide-react";
import toast from "react-hot-toast";
import api from "../api/api";
import { apiError } from "./auth";
const inputClass = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-navy-950";
export function LogoUpload({
  kind = "project",
  track,
  url,
  onUploaded,
  onClear,
}: {
  track: (delta: number) => void;
  kind?: "project" | "company" | "signature";
  url: string;
  onUploaded: (url: string) => void;
  onClear: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const endpoint = "/admin/certificates/assets/" + kind;
  const [keys, setKeys] = useState<string[]>([]);
  const [preview, setPreview] = useState("");
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    api.get<string[]>(endpoint, { timeout: 60000 })
      .then(r => { if (live) setKeys(r.data); })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [endpoint]);

  useEffect(() => {
    let objectUrl = "";
    let live = true;
    setPreview("");
    if (url.startsWith(kind + "/")) {
      api.get(endpoint, { params: { key: url }, responseType: "blob", timeout: 60000 })
        .then(r => {
          if (!live) return;
          objectUrl = URL.createObjectURL(r.data);
          setPreview(objectUrl);
        }).catch(() => { if (live) toast.error("Cannot preview this image."); });
    } else if (/^https?:/i.test(url)) setPreview(url);
    return () => { live = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [endpoint, kind, url]);

  const upload = async (file: File) => {
    const form = new FormData();
    form.append("image", file);
    track(1);
    setBusy(true);
    try {
      const res = await api.post(endpoint, form, {
        headers: { "Content-Type": "multipart/form-data" },
        timeout: 60000,
      });
      setKeys(old => [...old, res.data.image]);
      onUploaded(res.data.image);
    } catch (error) {
      toast.error(apiError(error, "Unable to upload the logo."));
    } finally {
      track(-1);
      setBusy(false);
    }
  };

  return (
    <div className="flex items-center gap-3">
      <div className="flex h-14 w-24 flex-none items-center justify-center overflow-hidden rounded-lg border border-dashed border-slate-300 bg-slate-50">
        {preview ? <img src={preview} alt={kind} className="max-h-full max-w-full object-contain" /> : <ImagePlus size={20} className="text-slate-400" />}
      </div>
      <div className="flex min-w-0 flex-1 flex-wrap gap-2">
        <select aria-label={kind + " image"} disabled={busy} className={inputClass + " min-w-0"} value={url}
          onChange={e => onUploaded(e.target.value)}>
          <option value="">{kind === "company" ? "Default NarayaniX logo" : "Choose " + kind + " image"}</option>
          {Array.from(new Set([...keys, url])).filter(Boolean).map(k =>
            <option key={k} value={k}>{k.startsWith(kind + "/") ? k.slice(kind.length+1).replace(/-([a-f0-9]{6})[a-f0-9]{26}([.])/, " · $1$2") : "Existing URL"}</option>)}
        </select>
        {failed && <span className="text-xs text-red-700">Azure unavailable. Check storage settings.</span>}
        <button
          type="button"
          disabled={busy}
          onClick={() => input.current?.click()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-bold text-navy-900 hover:bg-slate-50 disabled:opacity-60"
        >
          {busy && <Loader2 size={12} className="animate-spin" />}
          Add to Azure
        </button>
        {url && (
          <button type="button" onClick={onClear} className="rounded-lg px-3 py-1.5 text-xs font-bold text-red-600 hover:bg-red-50">
            Remove
          </button>
        )}
      </div>
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) upload(file);
        }}
      />
    </div>
  );
}

export type Kind = "company" | "project" | "signature";
export type Profile = {id:string; kind:Kind; name:string; detail:string; key:string; active:boolean};
type Catalog = { items:Profile[]; version:string };
const labels = {company:"Company logo", project:"Project", signature:"Authorised signer"};
const endpoint = "/admin/certificates/setup";
const blank = (kind:Kind):Profile => ({kind, id:"", name:"", detail:"", key:"", active:true});

export function useCatalog(enabled:boolean) {
  const [data, update] = useState<Catalog>({items:[], version:""});
  const [status, setStatus] = useState("Loading certificate setup…");
  async function reload() {
    try {
      const result = await api.get<Catalog>(endpoint,{timeout:60000});
      update(result.data);
      setStatus("");
    } catch (e) { setStatus(apiError(e,"Setup unavailable. Check Azure and API deployment.")); }
  }
  useEffect(() => { if (enabled) void reload(); },[enabled]);
  return {data, update, status, reload};
}

function Thumbnail({asset}:{asset:string}) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    let current = true, url = "";
    if (/^https?:/i.test(asset)) { setSrc(asset); return; }
    api.get("/admin/certificates/assets/" + asset.split("/")[0], {params:{key:asset},responseType:"blob",timeout:60000})
      .then(r => { if (current) { url = URL.createObjectURL(r.data); setSrc(url); } })
      .catch(() => { if (current) setSrc("error"); });
    return () => {current=false; if(url) URL.revokeObjectURL(url);};
  },[asset]);
  if (src==="error") return <small className="text-red-600">Image unavailable</small>;
  return src ? <img className="h-12 w-24 shrink-0 rounded-md bg-white object-contain" src={src} alt="Selected image"/> : <Loader2 className="animate-spin" size={16}/>;
}

export function ProfilePicker({profiles,kind,value,name,onPick}:{profiles:Profile[];kind:Kind;value:string;name?:string;onPick:(profile?:Profile)=>void}) {
  const options = profiles.filter(p => p.kind===kind && p.active);
  const selected = options.find(p => p.key===value && (name===undefined || p.name===name));
  return <div className="min-w-0 rounded-xl border border-slate-200 bg-slate-50 p-3">
    <div className="mb-2 text-xs font-bold uppercase text-slate-600">{labels[kind]}</div>
    <select aria-label={labels[kind]} className={inputClass} value={selected?.id || (value?"saved":"")}
      onChange={e => onPick(options.find(p => p.id===e.target.value))}>
      <option value="">{kind==="company"?"Default NarayaniX logo":kind==="project"?"Manual / Excel project":"No signature"}</option>
      {value && !selected && <option value="saved">Current certificate image</option>}
      {options.map(p => <option key={p.id} value={p.id}>{p.name}{kind==="signature"?" · "+p.detail:""}</option>)}
    </select>
    {value && <div className="mt-2 flex items-center gap-3 text-xs text-slate-600"><Thumbnail key={value} asset={value}/><span className="break-words">{selected?.detail}</span></div>}
    {!options.length && <p className="mt-1 text-xs text-slate-500">Add entries in Certificate setup.</p>}
  </div>;
}

export function CertificateSetup({catalog}:{catalog:ReturnType<typeof useCatalog>}) {
  const {data,update,status,reload}=catalog;
  const [open,toggle]=useState(false);
  const [draft,set]=useState(blank("company"));
  const [pending,track]=useState(0);
  const [saving,busy]=useState(false);
  const kind=draft.kind;
  const rows=data.items.filter(p=>p.kind===kind);
  async function save(profile:Profile) {
    busy(true);
    try {
      const r=await api.post<Catalog>(endpoint,{profile,version:data.version},{timeout:60000});
      update(r.data);
      set(blank(kind));
      toast.success("Certificate setup saved");
    } catch(e) { toast.error(apiError(e,"Unable to save profile.")); }
    finally {busy(false);}
  }
  return <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="font-extrabold text-navy-950">Certificate setup</h2>
        <p className="mt-1 text-xs text-slate-500">Save logos, projects and signers once for individual and Excel certificates.</p></div>
      <button className="rounded-lg bg-navy-950 px-4 py-2 text-sm font-bold text-white" onClick={()=>toggle(!open)}>{open?"Close setup":"Manage setup"}</button>
    </div>
    {status && <p className="mt-3 text-sm text-amber-800">{status} <button onClick={reload} className="underline">Retry</button></p>}
    {open && !status && <fieldset disabled={saving || pending>0} className="mt-4 min-w-0">
      <div className="flex flex-wrap gap-2">{(["company","project","signature"] as Kind[]).map(k=>
        <button key={k} onClick={()=>set(blank(k))} className={"rounded-full px-4 py-2 text-xs font-bold "+(k===kind?"bg-gold-400 text-navy-950":"bg-slate-100")}>{labels[k]} · {data.items.filter(p=>p.kind===k && p.active).length}</button>)}</div>
      <div className="mt-4 grid gap-5 lg:grid-cols-2">
        <form className="min-w-0 space-y-3 rounded-xl bg-slate-50 p-4" onSubmit={e=>{e.preventDefault();if(!pending && !saving) void save(draft);}}>
          <h3 className="font-bold">{draft.id?"Edit":"Add"} {labels[kind].toLowerCase()}</h3>
          <label className="block text-xs font-semibold">{kind==="signature"?"Full name":kind==="company"?"Logo label":"Project name"}
            <input required maxLength={kind==="signature"?100:150} className={inputClass} value={draft.name} onChange={e=>set({...draft,name:e.target.value})}/></label>
          {kind!=="company" && <label className="block text-xs font-semibold">{kind==="project"?"Description (optional)":"Designation"}
            <input required={kind==="signature"} maxLength={kind==="signature"?100:200} className={inputClass} value={draft.detail} onChange={e=>set({...draft,detail:e.target.value})}/></label>}
          <p className="text-xs text-slate-500">{kind==="signature"?"Signature visible on verified certificates. Use transparent PNG.":"Choose a saved image or upload a new one."} PNG, JPG or WebP · 3 MB max.</p>
          <LogoUpload key={kind} kind={kind} track={n=>track(v=>v+n)} url={draft.key} onUploaded={key=>set(d=>({...d,key}))} onClear={()=>set({...draft,key:""})}/>
          <button disabled={!draft.key || !draft.name.trim()} className="rounded-lg bg-navy-900 px-4 py-2 text-sm font-bold text-white disabled:opacity-40">Save profile</button>
          <button type="button" className="ml-3 text-sm" onClick={()=>set(blank(kind))}>Reset</button>
        </form>
        <div className="max-h-96 overflow-auto">
          {!rows.length && <p className="p-4 text-sm text-slate-500">No profiles yet. Choose an image and save your first profile.</p>}
          {rows.map(p=><div key={p.id} className="flex flex-wrap items-center gap-3 border-b border-slate-100 py-3 text-sm">
            <Thumbnail key={p.key} asset={p.key}/>
            <div className="min-w-0 flex-1 break-words"><b>{p.name}</b><p className="text-xs text-slate-500">{p.detail}</p></div>
            <button className="font-bold text-navy-900" onClick={()=>set(p)}>Edit</button>
            <button className="text-slate-600" onClick={()=>save({...p,active:!p.active})}>{p.active?"Archive":"Restore"}</button>
          </div>)}
          <p className="mt-3 text-xs text-slate-500">Changes apply to future selections. Issued certificates keep their original images.</p>
        </div>
      </div>
    </fieldset>}
  </section>;
}
