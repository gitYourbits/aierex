import type { Knowledgebase } from "@/types";
import { apiClient } from "./apiClient";

function ensureBackend(): void {
  if (!apiClient.useBackend) {
    throw new Error("Backend mode is required for saved items.");
  }
}

export const savedService = {
  list: async (): Promise<Knowledgebase[]> => {
    ensureBackend();
    return apiClient.get<Knowledgebase[]>("/saved");
  },
  save: async (kbId: string): Promise<void> => {
    ensureBackend();
    await apiClient.post<{ status: string; kb_id: string }>(`/saved/${kbId}`, {});
  },
  unsave: async (kbId: string): Promise<void> => {
    ensureBackend();
    await apiClient.delete(`/saved/${kbId}`);
  },
};
