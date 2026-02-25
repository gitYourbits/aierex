import type { Knowledgebase, KBDocument, KBIngestionEvent, LinkedAuthor, TrustSignal } from "@/types";
import { apiClient } from "./apiClient";

function ensureBackend(): void {
  if (!apiClient.useBackend) {
    throw new Error("Backend mode is required for this action.");
  }
}

export const knowledgebaseService = {
  list: async (): Promise<Knowledgebase[]> => {
    ensureBackend();
    return apiClient.get<Knowledgebase[]>("/knowledgebases");
  },
  getById: async (kb_id: string): Promise<Knowledgebase | undefined> => {
    ensureBackend();
    return apiClient.get<Knowledgebase>(`/knowledgebases/${kb_id}`);
  },
  getDocuments: async (kb_id: string): Promise<KBDocument[]> => {
    ensureBackend();
    return apiClient.get<KBDocument[]>(`/knowledgebases/${kb_id}/documents`);
  },
  getIngestionHistory: async (kb_id: string): Promise<KBIngestionEvent[]> => {
    ensureBackend();
    return apiClient.get<KBIngestionEvent[]>(`/knowledgebases/${kb_id}/ingestion`);
  },
  getLinkedAuthors: async (kb_id: string): Promise<LinkedAuthor[]> => {
    ensureBackend();
    return apiClient.get<LinkedAuthor[]>(`/knowledgebases/${kb_id}/authors`);
  },
  getTrustSignals: async (kb_id: string): Promise<TrustSignal[]> => {
    ensureBackend();
    return apiClient.get<TrustSignal[]>(`/knowledgebases/${kb_id}/trust-signals`);
  },
  create: async (data: Partial<Knowledgebase>): Promise<Knowledgebase> => {
    ensureBackend();
    return apiClient.post<Knowledgebase>("/knowledgebases", {
      name: data.name,
      description: data.description,
      domain: data.domain,
      tags: data.tags ?? [],
      tenant_id: data.tenant_id ?? "t-001",
    });
  },
  uploadDocument: async (kb_id: string, file: File): Promise<KBDocument> => {
    ensureBackend();
    const form = new FormData();
    form.append("file", file);
    return apiClient.postForm<KBDocument>(`/knowledgebases/${kb_id}/documents`, form);
  },
};
