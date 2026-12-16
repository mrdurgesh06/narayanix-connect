import type { AdminCertificate } from "../api/certificates";
import { certificatePdfBytes, loadCertificateAssets, pdfFileName, saveBlob, type PdfOptions } from "./pdf";

export type ZipProgress = { done: number; total: number; failed: string[] };

const tick = () => new Promise<void>((r) => setTimeout(r, 0));

/**
 * Builds every certificate PDF in the browser (one at a time, so the page stays responsive) and packs them into one ZIP.
 * Images are downloaded once and reused for the whole batch. A certificate that fails is listed, the others still go in.
 */
export async function buildCertificatesZip(
  certs: AdminCertificate[], opts: PdfOptions, onProgress: (p: ZipProgress) => void, signal?: AbortSignal
): Promise<{ blob: Blob | null; failed: string[] }> {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  const failed: string[] = [];
  const used = new Set<string>();

  for (let i = 0; i < certs.length; i++) {
    if (signal?.aborted) return { blob: null, failed };
    const cert = certs[i];
    try {
      const bytes = await certificatePdfBytes(cert, opts, await loadCertificateAssets(cert));
      let name = pdfFileName(cert);
      for (let n = 2; used.has(name); n++) name = name.replace(/\.pdf$/, `-${n}.pdf`);
      used.add(name);
      zip.file(name, bytes, { compression: "STORE" });
    } catch {
      failed.push(cert.certificateId);
    }
    onProgress({ done: i + 1, total: certs.length, failed: [...failed] });
    await tick();
  }
  if (failed.length === certs.length) return { blob: null, failed };
  return { blob: await zip.generateAsync({ type: "blob", compression: "STORE" }), failed };
}

export async function downloadCertificatesZip(
  certs: AdminCertificate[], opts: PdfOptions, fileName: string, onProgress: (p: ZipProgress) => void, signal?: AbortSignal
) {
  const { blob, failed } = await buildCertificatesZip(certs, opts, onProgress, signal);
  if (blob) saveBlob(blob, fileName);
  return failed;
}
