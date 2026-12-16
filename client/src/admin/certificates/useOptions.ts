import { useCallback, useEffect, useState } from "react";

import { certApi } from "../../api/certApi";
import type { CertOptions } from "../../api/certificates";
import { apiError } from "../auth";

/** Active masters + settings for the dropdowns (GET /admin/certificates/options). */
export function useCertOptions() {
  const [options, setOptions] = useState<CertOptions | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      setOptions(await certApi.options());
      setError(null);
    } catch (e) {
      setError(apiError(e, "Unable to load logos, projects and signatories."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  return { options, error, loading, reload };
}

/** Upload size limit from the certificate settings (default 3 MB until it is loaded). */
export function useMaxImageMb(): number {
  const [mb, setMb] = useState(3);
  useEffect(() => {
    certApi.getSettings().then((s) => setMb(s.maxImageMb)).catch(() => undefined);
  }, []);
  return mb;
}
