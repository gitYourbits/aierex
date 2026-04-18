import type {
  Knowledgebase,
  KBDocument,
  KBDocumentDetail,
  KBIngestionEvent,
  LinkedAuthor,
  PublicAuthorCard,
  Thread,
  TrustSignal,
} from "@/types";
import { apiClient } from "./apiClient";
import { getOrCreateViewerFingerprint } from "@/utils/viewerFingerprint";

function ensureBackend(): void {
  if (!apiClient.useBackend) {
    throw new Error("Backend mode is required for this action.");
  }
}

export const knowledgebaseService = {
  feed: async (params?: { category?: string }): Promise<Knowledgebase[]> => {
    ensureBackend();
    const c = params?.category?.trim();
    const q = c ? `?category=${encodeURIComponent(c)}` : "";
    return apiClient.get<Knowledgebase[]>(`/feed/knowledgebases${q}`);
  },
  /**
   * Thread feeds: explore (Home, not participated), social (participated), author (your KB-linked), my_ideas (your thread posts).
   */
  feedThreads: async (params?: { category?: string; view?: "explore" | "social" | "author" | "my_ideas" }): Promise<Thread[]> => {
    ensureBackend();
    const sp = new URLSearchParams();
    if (params?.category?.trim()) sp.set("category", params.category.trim());
    if (params?.view) sp.set("view", params.view);
    const q = sp.toString();
    return apiClient.get<Thread[]>(`/feed/threads${q ? `?${q}` : ""}`);
  },
  getPublicLanding: async (): Promise<{ hot_kbs: Knowledgebase[]; hot_authors: LinkedAuthor[]; discussion_topics: { topic: string; score: number }[] }> => {
    ensureBackend();
    return apiClient.get("/public/landing");
  },
  getPublicAuthors: async (): Promise<PublicAuthorCard[]> => {
    ensureBackend();
    return apiClient.get<PublicAuthorCard[]>("/public/authors");
  },
  getPublicKnowledgebases: async (q?: string): Promise<Knowledgebase[]> => {
    ensureBackend();
    const search = q?.trim() ? `?q=${encodeURIComponent(q.trim())}` : "";
    return apiClient.get<Knowledgebase[]>(`/public/knowledgebases${search}`);
  },
  /** List KBs. For publisher workspace pass { scope: "owned" } to get only KBs owned by the current user. */
  list: async (params?: { scope?: "owned" }): Promise<Knowledgebase[]> => {
    ensureBackend();
    const query = params?.scope ? `?scope=${encodeURIComponent(params.scope)}` : "";
    return apiClient.get<Knowledgebase[]>(`/knowledgebases${query}`);
  },
  getById: async (kb_id: string): Promise<Knowledgebase | undefined> => {
    ensureBackend();
    return apiClient.get<Knowledgebase>(`/knowledgebases/${kb_id}`);
  },
  patch: async (
    kb_id: string,
    body: { thumbnail_url?: string; platform_unlisted?: boolean },
  ): Promise<Knowledgebase> => {
    ensureBackend();
    return apiClient.patch<Knowledgebase>(`/knowledgebases/${kb_id}`, body);
  },
  uploadThumbnail: async (kb_id: string, file: File): Promise<Knowledgebase> => {
    ensureBackend();
    const form = new FormData();
    form.append("file", file);
    return apiClient.postForm<Knowledgebase>(`/knowledgebases/${kb_id}/thumbnail`, form);
  },
  /** Record a deduplicated view for the signed-in user (`uid:…` on server). */
  recordView: async (kb_id: string): Promise<{ recorded?: boolean; unique_view_count?: number }> => {
    ensureBackend();
    return apiClient.post(`/knowledgebases/${kb_id}/view`, {});
  },
  /**
   * Public / unauthenticated path: one logical viewer per stored fingerprint (`fp:…` on server).
   * If the browser also sends a Bearer token, the server uses `uid:…` instead (same as recordView).
   */
  recordPublicView: async (
    kb_id: string,
    fingerprint?: string,
  ): Promise<{ recorded?: boolean; unique_view_count?: number }> => {
    ensureBackend();
    const fp = fingerprint ?? getOrCreateViewerFingerprint();
    return apiClient.post(`/public/knowledgebases/${kb_id}/view`, { fingerprint: fp });
  },
  /** Upvote / downvote / neutral (clear). Not counted for KB owner. */
  vote: async (
    kb_id: string,
    value: "up" | "down" | "neutral",
  ): Promise<{
    your_vote: "up" | "down" | null;
    upvote_count: number;
    downvote_count: number;
    trust_score: number;
    trust_value: number;
  }> => {
    ensureBackend();
    return apiClient.post(`/knowledgebases/${kb_id}/vote`, { value });
  },
  getDocuments: async (kb_id: string): Promise<KBDocument[]> => {
    ensureBackend();
    return apiClient.get<KBDocument[]>(`/knowledgebases/${kb_id}/documents`);
  },
  deleteDocument: async (kb_id: string, doc_id: string): Promise<{ ok: boolean; doc_id: string; kb_id: string }> => {
    ensureBackend();
    return apiClient.delete(`/knowledgebases/${encodeURIComponent(kb_id)}/documents/${encodeURIComponent(doc_id)}`);
  },
  /** Full extracted text + KB metadata; same visibility rules as the document list. */
  getDocument: async (kb_id: string, doc_id: string): Promise<KBDocumentDetail> => {
    ensureBackend();
    return apiClient.get<KBDocumentDetail>(
      `/knowledgebases/${encodeURIComponent(kb_id)}/documents/${encodeURIComponent(doc_id)}`,
    );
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
    });
  },
  uploadDocument: async (kb_id: string, file: File): Promise<KBDocument> => {
    ensureBackend();
    const form = new FormData();
    form.append("file", file);
    return apiClient.postForm<KBDocument>(`/knowledgebases/${kb_id}/documents`, form);
  },
  /** Async ingestion job status (`queued` | `processing` | `indexed` | `failed`). */
  getIngestionJob: async (job_id: string): Promise<{
    job_id: string;
    kb_id: string;
    status: string;
    attempts: number;
    last_error: string | null;
  }> => {
    ensureBackend();
    return apiClient.get(`/ingestion/jobs/${encodeURIComponent(job_id)}`);
  },
};
