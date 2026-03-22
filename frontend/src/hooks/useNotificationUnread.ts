import { useEffect, useState } from "react";
import { apiClient } from "@/services/apiClient";

/**
 * Polls unread notification count for the TopBar badge (backend mode only).
 */
export function useNotificationUnread(pollMs = 45000): number {
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (!apiClient.useBackend) {
      return;
    }
    let cancelled = false;
    const load = () => {
      apiClient
        .get<{ unread_count: number }>("/notifications/unread-count")
        .then((r) => {
          if (!cancelled) setCount(Math.min(99, Math.max(0, r.unread_count ?? 0)));
        })
        .catch(() => {
          /* ignore */
        });
    };
    load();
    const id = window.setInterval(load, pollMs);
    const onFocus = () => load();
    window.addEventListener("focus", onFocus);
    return () => {
      cancelled = true;
      window.clearInterval(id);
      window.removeEventListener("focus", onFocus);
    };
  }, [pollMs]);

  return count;
}
