import type { Knowledgebase } from "@/types";
import { apiClient } from "./apiClient";

function ensureBackend(): void {
  if (!apiClient.useBackend) {
    throw new Error("Backend mode is required for likes.");
  }
}

export const likesService = {
  list: async (): Promise<Knowledgebase[]> => {
    ensureBackend();
    return apiClient.get<Knowledgebase[]>("/likes");
  },
  like: async (kbId: string): Promise<void> => {
    ensureBackend();
    await apiClient.post<{ status: string; kb_id: string }>(`/likes/${kbId}`, {});
  },
  unlike: async (kbId: string): Promise<void> => {
    ensureBackend();
    await apiClient.delete(`/likes/${kbId}`);
  },
};
