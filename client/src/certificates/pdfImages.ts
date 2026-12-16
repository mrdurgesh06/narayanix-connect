import logoFull from "../assets/logo-full.png";
import { fetchAssetBlob } from "../api/images";
import type { ImageKind } from "../api/certificates";

/** An image ready for jsPDF: a data URL plus its pixel size. */
export type PdfImage = { data: string; format: "PNG" | "JPEG"; width: number; height: number };

const MAX_SIDE = 1000; // plenty for print at certificate size; keeps 500 PDFs small
const cache = new Map<string, Promise<PdfImage | null>>();

async function decode(blob: Blob): Promise<PdfImage> {
  const bitmap = await createImageBitmap(blob);
  try {
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas is not available in this browser.");
    // JPEG sources have no alpha: keep them as JPEG (small). PNG / WebP may be transparent: keep alpha as PNG.
    const jpeg = blob.type === "image/jpeg";
    if (jpeg) {
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, width, height);
    }
    ctx.drawImage(bitmap, 0, 0, width, height);
    return {
      data: canvas.toDataURL(jpeg ? "image/jpeg" : "image/png", 0.92),
      format: jpeg ? "JPEG" : "PNG",
      width,
      height,
    };
  } finally {
    bitmap.close();
  }
}

/** Private Azure image (through the authenticated backend). Resolves null when it cannot be loaded. */
export function loadAssetForPdf(kind: ImageKind, key: string | null | undefined): Promise<PdfImage | null> {
  if (!key || !/^[a-z]+\//.test(key)) return Promise.resolve(null);
  const id = `${kind}|${key}`;
  let p = cache.get(id);
  if (!p) {
    p = fetchAssetBlob(kind, key).then(decode).catch(() => null);
    cache.set(id, p);
    p.then((v) => v === null && cache.delete(id)); // failures are retried next time
  }
  return p;
}

let fallbackLogo: Promise<PdfImage | null> | null = null;

/** The bundled NarayaniX logo, printed when a certificate has no company logo of its own. */
export function loadFallbackLogo(): Promise<PdfImage | null> {
  fallbackLogo ??= fetch(logoFull).then((r) => r.blob()).then(decode).catch(() => null);
  return fallbackLogo;
}

export function clearPdfImageCache() {
  cache.clear();
}
