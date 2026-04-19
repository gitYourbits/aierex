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
  askReaderGuide: async (
    query: string,
    sessionId?: string,
  ): Promise<{
    answer: string;
    confidence: number;
    assistant_mode: string;
    session_id: string;
    suggested_kb_ids?: string[];
    metadata?: { llm_used?: boolean; model?: string };
  }> => {
    if (!apiClient.useBackend) {
      throw new Error("Backend mode is required for querying.");
    }
    return apiClient.post("/assistant/reader/ask", {
      query,
      session_id: sessionId,
      options: { assistant_mode: "reader-guide" },
    });
  },
  /** @deprecated Prefer {@link askReaderGuide}; backend merges publisher workspace into the platform assistant for approved publishers. */
  askAuthorGuide: async (
    query: string,
    sessionId?: string,
  ): Promise<{ answer: string; confidence: number; assistant_mode: string; session_id: string; suggested_kb_ids?: string[]; suggested_thread_ids?: string[] }> => {
    if (!apiClient.useBackend) {
      throw new Error("Backend mode is required for querying.");
    }
    return apiClient.post("/assistant/author/ask", {
      query,
      session_id: sessionId,
      options: { assistant_mode: "author-guide" },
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
