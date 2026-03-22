import type { AppNotification } from "@/types";
import { apiClient } from "./apiClient";

function ensureBackend(): void {
  if (!apiClient.useBackend) {
    throw new Error("Backend mode is required for notifications.");
  }
}

export const notificationService = {
  list: async (params?: { limit?: number; unreadOnly?: boolean }): Promise<AppNotification[]> => {
    ensureBackend();
    const sp = new URLSearchParams();
    if (params?.limit) sp.set("limit", String(params.limit));
    if (params?.unreadOnly) sp.set("unread_only", "true");
    const q = sp.toString();
    return apiClient.get<AppNotification[]>(`/notifications${q ? `?${q}` : ""}`);
  },

  unreadCount: async (): Promise<number> => {
    ensureBackend();
    const r = await apiClient.get<{ unread_count: number }>("/notifications/unread-count");
    return r.unread_count ?? 0;
  },

  markRead: async (notificationId: string): Promise<boolean> => {
    ensureBackend();
    const r = await apiClient.patch<{ updated: boolean }>(`/notifications/${encodeURIComponent(notificationId)}`, {
      read: true,
    });
    return Boolean(r.updated);
  },

  markAllRead: async (): Promise<number> => {
    ensureBackend();
    const r = await apiClient.post<{ marked: number }>("/notifications/read-all", {});
    return r.marked ?? 0;
  },
};
