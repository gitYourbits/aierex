import type { QueryResponse, QueryOptions } from "@/types";
import { apiClient } from "./apiClient";

export const queryService = {
  askPublicGuide: async (query: string): Promise<{ answer: string; confidence: number; assistant_mode: string }> => {
    if (!apiClient.useBackend) {
      throw new Error("Backend mode is required for querying.");
    }
    return apiClient.post<{ answer: string; confidence: number; assistant_mode: string }>("/public/assistant/ask", {
      query,
      options: { assistant_mode: "public-guide" },
    });
  },
  ask: async (query: string, options?: QueryOptions): Promise<QueryResponse> => {
    if (!apiClient.useBackend) {
      throw new Error("Backend mode is required for querying.");
    }
    return apiClient.post<QueryResponse>("/query/ask", {
      query,
      options: options ?? {},
      tenant_id: options?.tenant_id,
    });
  },
  submitFeedback: async (query_id: string, score: number, correction?: string): Promise<void> => {
    if (!apiClient.useBackend) {
      throw new Error("Backend mode is required for feedback.");
    }
    await apiClient.post("/query/feedback", { query_id, score, correction });
  },
};
