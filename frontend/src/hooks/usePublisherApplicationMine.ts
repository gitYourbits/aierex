import { useCallback, useEffect, useState } from "react";
import {
  publisherApplicationService,
  type PublisherApplicationRecord,
} from "@/services/publisherApplicationService";

/**
 * Current user's publisher application (one row per user). Undefined = not loaded yet.
 */
export function usePublisherApplicationMine(enabled: boolean) {
  const [application, setApplication] = useState<PublisherApplicationRecord | null | undefined>(undefined);
  const [loading, setLoading] = useState(Boolean(enabled));

  /** Silent background refetch (does not toggle loading) — use for polling on status pages. */
  const refetch = useCallback(async () => {
    if (!enabled) return null;
    try {
      const r = await publisherApplicationService.getMine();
      const next = r.application ?? null;
      setApplication(next);
      return next;
    } catch {
      return null;
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) {
      setApplication(undefined);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    publisherApplicationService
      .getMine()
      .then((r) => {
        if (!cancelled) setApplication(r.application ?? null);
      })
      .catch(() => {
        if (!cancelled) setApplication(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [enabled]);

  return { application, loading, refetch };
}
