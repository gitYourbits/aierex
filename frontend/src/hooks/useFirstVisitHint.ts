import { useCallback, useState } from "react";

/**
 * One-time (per browser) hint dismissal via localStorage. Fails open: shows hint if storage is unavailable.
 */
export function useFirstVisitHint(storageKey: string) {
  const [show, setShow] = useState(() => {
    if (typeof window === "undefined") return false;
    try {
      return localStorage.getItem(storageKey) !== "1";
    } catch {
      return true;
    }
  });

  const dismiss = useCallback(() => {
    try {
      localStorage.setItem(storageKey, "1");
    } catch {
      /* ignore */
    }
    setShow(false);
  }, [storageKey]);

  return { show, dismiss };
}
