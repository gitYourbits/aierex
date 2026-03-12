import type { Subscription } from "@/types";
import { apiClient } from "./apiClient";

function ensureBackend(): void {
  if (!apiClient.useBackend) {
    throw new Error("Backend mode is required for subscriptions.");
  }
}

export const subscriptionService = {
  list: async (): Promise<Subscription[]> => {
    ensureBackend();
    return apiClient.get<Subscription[]>("/subscriptions");
  },
  subscribe: async (tenantId: string): Promise<Subscription> => {
    ensureBackend();
    const payload = await apiClient.post<{ status: string; subscription: Subscription }>(`/subscriptions/${tenantId}`);
    return payload.subscription;
  },
  unsubscribe: async (tenantId: string): Promise<void> => {
    ensureBackend();
    await apiClient.delete(`/subscriptions/${tenantId}`);
  },
};
