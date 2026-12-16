import { Loader2 } from "lucide-react";

import CertificateView from "../../components/CertificateView";
import { useAssetUrl } from "../../api/images";
import type { Branding, PublicCertificate } from "../../api/certificates";

export type PreviewKeys = {
  company?: string | null;
  project?: string | null;
  signature?: string | null;
  seal?: string | null;
};

/** Keys of a saved certificate (admin API returns the real blob keys). */
export const keysOf = (c: Pick<PublicCertificate, "companyLogo" | "projectLogoUrl" | "signature" | "companySeal">): PreviewKeys => ({
  company: c.companyLogo,
  project: c.projectLogoUrl,
  signature: c.signature,
  seal: c.companySeal,
});

/**
 * The real certificate design, scaled to its container, with the images read from the private Azure container
 * through the authenticated backend. Used for the live preview, the saved-certificate preview and repairs.
 */
export default function CertificatePreview({ cert, keys, branding }: { cert: PublicCertificate; keys: PreviewKeys; branding: Branding }) {
  const company = useAssetUrl("company", keys.company);
  const projectIsAsset = Boolean(keys.project && /^project\//.test(keys.project));
  const project = useAssetUrl("project", projectIsAsset ? keys.project : null);
  const signature = useAssetUrl("signature", keys.signature);
  const seal = useAssetUrl("seal", keys.seal);

  const loading = company.loading || project.loading || signature.loading || seal.loading;
  const failed = [company, project, signature, seal].some((s) => s.failed);

  return (
    <div>
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
        <CertificateView
          cert={cert}
          branding={branding}
          images={{
            company: company.url,
            project: projectIsAsset ? project.url : keys.project && /^https?:\/\//i.test(keys.project) ? keys.project : null,
            signature: signature.url,
            seal: seal.url,
          }}
        />
      </div>
      <div className="mt-1.5 min-h-4 text-[11px]">
        {loading ? (
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-500"><Loader2 size={12} className="animate-spin" /> Loading images…</span>
        ) : failed ? (
          <span className="font-semibold text-amber-700">Some images could not be loaded (check Azure, or you may not have permission to view signatures).</span>
        ) : null}
      </div>
    </div>
  );
}
