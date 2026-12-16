import { useEffect, useState } from "react";

import api from "./api";
import type { ImageKind } from "./certificates";

/*
 * The Azure container is private. Admin screens read images through the authenticated backend
 * (GET /admin/certificates/assets/{kind}?key=...), never straight from Azure, so no storage URL or
 * credential ever reaches the browser. Blobs are cached per key: keys are versioned and never overwritten.
 */

const blobs = new Map<string, Promise<Blob>>();
const urls = new Map<string, string>();

const cacheKey = (kind: ImageKind, key: string) => `${kind}|${key}`;

export function fetchAssetBlob(kind: ImageKind, key: string): Promise<Blob> {
  const id = cacheKey(kind, key);
  let pending = blobs.get(id);
  if (!pending) {
    pending = api
      .get(`/admin/certificates/assets/${kind}`, { params: { key }, responseType: "blob", timeout: 30000 })
      .then((res) => res.data as Blob);
    blobs.set(id, pending);
    // A failed request must not be cached, or the image would stay broken until the page is reloaded.
    pending.catch(() => blobs.delete(id));
  }
  return pending;
}

export async function assetObjectUrl(kind: ImageKind, key: string): Promise<string> {
  const id = cacheKey(kind, key);
  const known = urls.get(id);
  if (known) return known;
  const url = URL.createObjectURL(await fetchAssetBlob(kind, key));
  const raced = urls.get(id);
  if (raced) {
    URL.revokeObjectURL(url);
    return raced;
  }
  urls.set(id, url);
  return url;
}

/** Forget a cached image (after an admin replaced it). */
export function forgetAsset(kind: ImageKind, key: string) {
  const id = cacheKey(kind, key);
  blobs.delete(id);
  const url = urls.get(id);
  if (url) URL.revokeObjectURL(url);
  urls.delete(id);
}

export type AssetState = { url: string | null; loading: boolean; failed: boolean };

/** Object URL of a private Azure image (loading / failed states included). `key` empty = nothing to load. */
export function useAssetUrl(kind: ImageKind, key: string | null | undefined): AssetState {
  const wanted = key && /^[a-z]+\//.test(key) ? key : null;
  const [state, setState] = useState<AssetState & { forKey: string | null }>({
    url: null, loading: Boolean(wanted), failed: false, forKey: wanted,
  });

  useEffect(() => {
    if (!wanted) return;
    let cancelled = false;
    assetObjectUrl(kind, wanted)
      .then((url) => !cancelled && setState({ url, loading: false, failed: false, forKey: wanted }))
      .catch(() => !cancelled && setState({ url: null, loading: false, failed: true, forKey: wanted }));
    return () => {
      cancelled = true;
    };
  }, [kind, wanted]);

  if (!wanted) return { url: null, loading: false, failed: false };
  if (state.forKey !== wanted) return { url: null, loading: true, failed: false };
  return { url: state.url, loading: state.loading, failed: state.failed };
}

/** The image files already stored in one Azure folder (for "choose an existing image"). */
export async function listAssets(kind: ImageKind): Promise<string[]> {
  const res = await api.get(`/admin/certificates/assets/${kind}`, { timeout: 30000 });
  return Array.isArray(res.data) ? (res.data as string[]) : [];
}

/** The name part of a blob key: "company/narayanix-logo-v2026...-ab12cd34.png" -> "narayanix-logo". */
export function prettyKey(key: string): string {
  const file = key.split("/").pop() ?? key;
  return file.replace(/\.[a-z0-9]+$/i, "").replace(/-v\d{14}-[0-9a-f]{8}$/i, "").replace(/[-_]+/g, " ");
}

export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"];

/** Client-side pre-check for a chosen file. The server re-checks the real content. Returns an error text or null. */
export function checkImageFile(file: File, maxMb: number): string | null {
  if (!IMAGE_TYPES.includes(file.type)) return "Please choose a PNG, JPG or WebP image.";
  if (file.size > maxMb * 1024 * 1024) return `The image is too large (maximum ${maxMb} MB).`;
  if (file.size < 100) return "The image file looks empty.";
  return null;
}
