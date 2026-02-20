import type { Knowledgebase, KBDocument, KBIngestionEvent, LinkedAuthor, TrustSignal } from "@/types";
import { apiClient } from "./apiClient";

export const MOCK_KBS: Knowledgebase[] = [
  {
    kb_id: "kb-001",
    name: "Clinical Oncology Research 2024",
    description: "Curated oncology trials, meta-analyses, and treatment protocols from top journals.",
    owner_id: "u-001",
    owner_name: "Dr. Aisha Kowalski",
    domain: "BioMed / Oncology",
    status: "active",
    trust_score: 91,
    trust_tier: "verified",
    doc_count: 142,
    query_count: 3847,
    tags: ["oncology", "clinical-trials", "meta-analysis", "2024"],
    tenant_id: "t-001",
    created_at: "2024-01-15T09:00:00Z",
    updated_at: "2024-11-28T14:32:00Z",
    last_activity: "2024-11-28T14:32:00Z",
  },
  {
    kb_id: "kb-002",
    name: "Financial Risk Models Q3 2024",
    description: "Quantitative risk frameworks, stress-test models, and regulatory compliance docs.",
    owner_id: "u-002",
    owner_name: "Marcus Chen",
    domain: "Finance / Risk",
    status: "active",
    trust_score: 78,
    trust_tier: "trusted",
    doc_count: 87,
    query_count: 2130,
    tags: ["risk", "finance", "compliance", "quant"],
    tenant_id: "t-001",
    created_at: "2024-03-10T11:00:00Z",
    updated_at: "2024-11-27T10:15:00Z",
    last_activity: "2024-11-27T10:15:00Z",
  },
  {
    kb_id: "kb-003",
    name: "AI Safety & Alignment Papers",
    description: "Curated papers on LLM safety, alignment research, and emergent behavior studies.",
    owner_id: "u-001",
    owner_name: "Dr. Aisha Kowalski",
    domain: "AI / Safety",
    status: "active",
    trust_score: 85,
    trust_tier: "trusted",
    doc_count: 203,
    query_count: 5621,
    tags: ["ai-safety", "alignment", "llm", "research"],
    tenant_id: "t-001",
    created_at: "2024-02-20T08:00:00Z",
    updated_at: "2024-11-28T09:45:00Z",
    last_activity: "2024-11-28T09:45:00Z",
  },
  {
    kb_id: "kb-004",
    name: "Drug Interaction Database v2",
    description: "Comprehensive drug-drug and drug-food interaction dataset from FDA + clinical sources.",
    owner_id: "u-003",
    owner_name: "Priya Nair",
    domain: "BioMed / Pharmacology",
    status: "indexing",
    trust_score: 62,
    trust_tier: "provisional",
    doc_count: 31,
    query_count: 445,
    tags: ["pharmacology", "drug-interactions", "fda"],
    tenant_id: "t-001",
    created_at: "2024-11-20T14:00:00Z",
    updated_at: "2024-11-28T16:00:00Z",
    last_activity: "2024-11-28T16:00:00Z",
  },
  {
    kb_id: "kb-005",
    name: "Legacy Climate Data Archive",
    description: "Climate models and projections from 2010–2020 — partially outdated, under review.",
    owner_id: "u-002",
    owner_name: "Marcus Chen",
    domain: "Science / Climate",
    status: "draft",
    trust_score: 44,
    trust_tier: "contested",
    doc_count: 56,
    query_count: 812,
    tags: ["climate", "archive", "legacy"],
    tenant_id: "t-001",
    created_at: "2023-06-01T10:00:00Z",
    updated_at: "2024-09-15T08:00:00Z",
    last_activity: "2024-09-15T08:00:00Z",
  },
];

export const MOCK_DOCUMENTS: KBDocument[] = [
  { doc_id: "d-001", kb_id: "kb-001", title: "NEJM Pembrolizumab Trial Results 2024", file_type: "pdf", file_size_kb: 2340, status: "indexed", author: "Johnson et al.", tags: ["pembrolizumab", "trial"], ingested_at: "2024-11-01T10:00:00Z", page_count: 28, chunk_count: 112 },
  { doc_id: "d-002", kb_id: "kb-001", title: "CAR-T Cell Therapy Protocols", file_type: "pdf", file_size_kb: 1820, status: "indexed", author: "Wu et al.", tags: ["CAR-T", "protocol"], ingested_at: "2024-11-05T14:00:00Z", page_count: 22, chunk_count: 88 },
  { doc_id: "d-003", kb_id: "kb-001", title: "Oncology Treatment Guidelines 2024", file_type: "docx", file_size_kb: 980, status: "indexed", author: "ASCO", tags: ["guidelines"], ingested_at: "2024-11-10T09:00:00Z", page_count: 45, chunk_count: 180 },
  { doc_id: "d-004", kb_id: "kb-001", title: "Tumor Microenvironment Analysis", file_type: "pdf", file_size_kb: 3100, status: "indexing", author: "Chen et al.", tags: ["TME", "immunology"], ingested_at: undefined, page_count: 34 },
  { doc_id: "d-005", kb_id: "kb-002", title: "Basel III Risk Framework", file_type: "pdf", file_size_kb: 4200, status: "indexed", author: "BIS", tags: ["basel-iii", "risk"], ingested_at: "2024-10-15T12:00:00Z", page_count: 67, chunk_count: 268 },
];

export const MOCK_INGESTION_EVENTS: KBIngestionEvent[] = [
  { event_id: "e-001", kb_id: "kb-001", doc_id: "d-001", event_type: "upload", message: "Document uploaded by Dr. Aisha Kowalski", created_at: "2024-11-01T10:00:00Z" },
  { event_id: "e-002", kb_id: "kb-001", doc_id: "d-001", event_type: "indexing", message: "Chunking and embedding in progress (112 chunks)", created_at: "2024-11-01T10:01:00Z" },
  { event_id: "e-003", kb_id: "kb-001", doc_id: "d-001", event_type: "completed", message: "Indexing complete. 112 chunks indexed.", created_at: "2024-11-01T10:04:32Z" },
  { event_id: "e-004", kb_id: "kb-001", doc_id: "d-004", event_type: "upload", message: "Document uploaded by Dr. Aisha Kowalski", created_at: "2024-11-28T15:45:00Z" },
  { event_id: "e-005", kb_id: "kb-001", doc_id: "d-004", event_type: "indexing", message: "Chunking in progress...", created_at: "2024-11-28T15:46:00Z" },
];

export const MOCK_LINKED_AUTHORS: LinkedAuthor[] = [
  { author_id: "a-001", name: "Dr. Sarah Johnson", domain: "Oncology", trust_score: 94, trust_tier: "verified", doc_count: 42, last_active: "2024-11-20T00:00:00Z" },
  { author_id: "a-002", name: "Prof. Li Wei", domain: "Immunotherapy", trust_score: 88, trust_tier: "trusted", doc_count: 28, last_active: "2024-11-15T00:00:00Z" },
  { author_id: "a-003", name: "Dr. Rachel Torres", domain: "Clinical Trials", trust_score: 76, trust_tier: "trusted", doc_count: 17, last_active: "2024-10-30T00:00:00Z" },
];

export const MOCK_TRUST_SIGNALS: TrustSignal[] = [
  { signal_id: "ts-001", signal_type: "validation", description: "Claim validated by 8 domain experts", impact: 0.12, created_at: "2024-11-25T10:00:00Z", actor_name: "Expert Panel" },
  { signal_id: "ts-002", signal_type: "endorsement", description: "KB endorsed by ASCO committee", impact: 0.08, created_at: "2024-11-20T14:00:00Z", actor_name: "ASCO" },
  { signal_id: "ts-003", signal_type: "dispute", description: "Contradictory evidence raised in Thread #42", impact: -0.05, created_at: "2024-11-18T09:00:00Z", actor_name: "Marcus Chen" },
];

export const knowledgebaseService = {
  list: async (): Promise<Knowledgebase[]> => {
    if (apiClient.useBackend) {
      try {
        return await apiClient.get<Knowledgebase[]>("/knowledgebases");
      } catch {
        // Fall through to seeded mocks.
      }
    }
    await delay(400);
    return MOCK_KBS;
  },
  getById: async (kb_id: string): Promise<Knowledgebase | undefined> => {
    if (apiClient.useBackend) {
      try {
        return await apiClient.get<Knowledgebase>(`/knowledgebases/${kb_id}`);
      } catch {
        // Fall through to seeded mocks.
      }
    }
    await delay(300);
    return MOCK_KBS.find((kb) => kb.kb_id === kb_id);
  },
  getDocuments: async (kb_id: string): Promise<KBDocument[]> => {
    if (apiClient.useBackend) {
      try {
        return await apiClient.get<KBDocument[]>(`/knowledgebases/${kb_id}/documents`);
      } catch {
        // Fall through to seeded mocks.
      }
    }
    await delay(350);
    return MOCK_DOCUMENTS.filter((d) => d.kb_id === kb_id);
  },
  getIngestionHistory: async (kb_id: string): Promise<KBIngestionEvent[]> => {
    if (apiClient.useBackend) {
      try {
        return await apiClient.get<KBIngestionEvent[]>(`/knowledgebases/${kb_id}/ingestion`);
      } catch {
        // Fall through to seeded mocks.
      }
    }
    await delay(250);
    return MOCK_INGESTION_EVENTS.filter((e) => e.kb_id === kb_id);
  },
  getLinkedAuthors: async (): Promise<LinkedAuthor[]> => {
    if (apiClient.useBackend) {
      try {
        return await apiClient.get<LinkedAuthor[]>("/knowledgebases/kb-001/authors");
      } catch {
        // Fall through to seeded mocks.
      }
    }
    await delay(200);
    return MOCK_LINKED_AUTHORS;
  },
  getTrustSignals: async (kb_id: string): Promise<TrustSignal[]> => {
    if (apiClient.useBackend) {
      try {
        return await apiClient.get<TrustSignal[]>(`/knowledgebases/${kb_id}/trust-signals`);
      } catch {
        // Fall through to seeded mocks.
      }
    }
    await delay(200);
    return MOCK_TRUST_SIGNALS;
  },
  create: async (data: Partial<Knowledgebase>): Promise<Knowledgebase> => {
    if (apiClient.useBackend) {
      try {
        return await apiClient.post<Knowledgebase>("/knowledgebases", {
          name: data.name,
          description: data.description,
          domain: data.domain,
          tags: data.tags ?? [],
          tenant_id: data.tenant_id ?? "t-001",
        });
      } catch {
        // Fall through to seeded mocks.
      }
    }
    await delay(800);
    const newKB: Knowledgebase = {
      kb_id: `kb-${Date.now()}`,
      name: data.name ?? "New Knowledgebase",
      description: data.description ?? "",
      owner_id: "u-001",
      owner_name: "Dr. Aisha Kowalski",
      domain: data.domain ?? "General",
      status: "draft",
      trust_score: 50,
      trust_tier: "provisional",
      doc_count: 0,
      query_count: 0,
      tags: data.tags ?? [],
      tenant_id: "t-001",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      last_activity: new Date().toISOString(),
    };
    MOCK_KBS.unshift(newKB);
    return newKB;
  },
  uploadDocument: async (kb_id: string, file: File): Promise<KBDocument> => {
    if (apiClient.useBackend) {
      try {
        const form = new FormData();
        form.append("file", file);
        return await apiClient.postForm<KBDocument>(`/knowledgebases/${kb_id}/documents`, form);
      } catch {
        // Fall through to seeded mocks.
      }
    }
    await delay(1500);
    return {
      doc_id: `d-${Date.now()}`,
      kb_id,
      title: file.name.replace(/\.[^/.]+$/, ""),
      file_type: file.name.split(".").pop() ?? "pdf",
      file_size_kb: Math.round(file.size / 1024),
      status: "indexing",
      tags: [],
      ingested_at: new Date().toISOString(),
    };
  },
};

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
