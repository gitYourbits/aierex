import type { QueryResponse, QueryOptions, Citation, ContradictionCluster } from "@/types";
import { apiClient } from "./apiClient";

const MOCK_CITATIONS: Citation[] = [
  { citation_id: "c-001", source_title: "NEJM Pembrolizumab Phase III Trial Results", source_type: "document", author: "Johnson et al.", kb_id: "kb-001", relevance_score: 0.97, excerpt: "Among patients with PD-L1 TPS ≥50%, pembrolizumab demonstrated significantly improved OS (HR 0.63, 95% CI 0.47–0.86, p<0.001) compared to platinum-based chemotherapy.", page: 5, created_at: "2024-11-01T00:00:00Z" },
  { citation_id: "c-002", source_title: "ASCO 2024 Oncology Guidelines", source_type: "document", author: "ASCO Committee", kb_id: "kb-001", relevance_score: 0.91, excerpt: "First-line pembrolizumab monotherapy is recommended for NSCLC patients with PD-L1 TPS ≥50% and no EGFR/ALK alterations.", page: 12, created_at: "2024-11-10T00:00:00Z" },
  { citation_id: "c-003", source_title: "CAR-T Therapy Safety Review 2024", source_type: "document", author: "Wu et al.", kb_id: "kb-001", relevance_score: 0.78, excerpt: "Cytokine release syndrome remains the primary safety concern, occurring in 67% of patients treated with CD19-targeted CAR-T constructs.", page: 8, created_at: "2024-11-05T00:00:00Z" },
  { citation_id: "c-004", source_title: "Thread #42: PD-L1 Threshold Debate", source_type: "thread", relevance_score: 0.65, excerpt: "Expert consensus: TPS ≥50% threshold validated across 3 trials; TPS 1-49% shows heterogeneous response.", created_at: "2024-11-21T00:00:00Z" },
];

const MOCK_CONTRADICTIONS: ContradictionCluster[] = [
  {
    cluster_id: "cc-001",
    summary: "PD-L1 threshold for efficacy is disputed between two landmark trials",
    conflicting_claims: [
      "Pembrolizumab effective in all PD-L1+ patients (KEYNOTE-189)",
      "Efficacy limited to TPS ≥50% in monotherapy setting (KEYNOTE-024)",
    ],
    severity: "high",
    resolution_status: "partially_resolved",
    related_thread_ids: ["th-001"],
  },
];

export const MOCK_QUERY_RESPONSE: QueryResponse = {
  query_id: "q-001",
  action: "answer",
  answer: "Based on current evidence, pembrolizumab (Keytruda) demonstrates significant survival benefit in NSCLC as first-line monotherapy for patients with PD-L1 TPS ≥50% without EGFR/ALK alterations (KEYNOTE-024: HR 0.63, p<0.001). For combination immunochemotherapy, benefit extends to PD-L1 TPS ≥1% (KEYNOTE-189). The 15% OS improvement often cited refers to the combined treatment arms; monotherapy benefit is concentrated in high expressors. Important caveat: efficacy data are based on non-squamous histology populations; squamous NSCLC has separate evidence streams.",
  confidence: 0.87,
  confidence_level: "high",
  citations: MOCK_CITATIONS,
  evidence_bundle: {
    evidence: [
      { evidence_id: "ev-001", atom_id: "atom-001", claim: "Pembrolizumab improves OS in PD-L1 TPS ≥50% NSCLC", support_type: "supporting", citations: [MOCK_CITATIONS[0], MOCK_CITATIONS[1]], confidence: 0.94, source_kb: "Clinical Oncology Research 2024" },
      { evidence_id: "ev-002", atom_id: "atom-002", claim: "Efficacy is limited to high PD-L1 expressors in monotherapy", support_type: "supporting", citations: [MOCK_CITATIONS[1]], confidence: 0.88, source_kb: "Clinical Oncology Research 2024" },
      { evidence_id: "ev-003", atom_id: "atom-003", claim: "CRS is major safety concern", support_type: "neutral", citations: [MOCK_CITATIONS[2]], confidence: 0.72, source_kb: "Clinical Oncology Research 2024" },
    ],
    contradictions: MOCK_CONTRADICTIONS,
    metadata: {
      total_sources: 4,
      kb_ids: ["kb-001"],
      time_range: "2020–2024",
      generated_at: new Date().toISOString(),
    },
  },
  related_thread_ids: ["th-001"],
  human_in_loop: [
    { type: "expert", label: "Consult oncologist", description: "Conflicting PD-L1 threshold evidence warrants expert review before clinical application.", urgency: "medium" },
    { type: "thread", label: "View contested thread", description: "Active discussion on PD-L1 threshold in Thread #42 may provide additional context.", urgency: "low", target_id: "th-001" },
  ],
  validation_summary: { total_validators: 12, accepted: 8, rejected: 3, pending: 1 },
  metadata: {
    model: "expertease-rag-v2",
    kb_ids: ["kb-001"],
    query_time_ms: 1240,
    generated_at: new Date().toISOString(),
    tone: "expert",
    tokens_used: 2841,
  },
};

export const ESCALATE_RESPONSE: QueryResponse = {
  ...MOCK_QUERY_RESPONSE,
  query_id: "q-escalate",
  action: "escalate",
  answer: "This query touches on highly contested clinical territory with low confidence. Multiple expert opinions conflict significantly and active disputes exist. I'm escalating this for human expert review rather than providing a definitive answer.",
  confidence: 0.31,
  confidence_level: "low",
};

export const queryService = {
  ask: async (query: string, options?: QueryOptions): Promise<QueryResponse> => {
    if (apiClient.useBackend) {
      try {
        return await apiClient.post<QueryResponse>("/query/ask", {
          query,
          options: options ?? {},
          user_id: "u-001",
          tenant_id: options?.tenant_id ?? "t-001",
        });
      } catch {
        // Fall through to mock for offline development.
      }
    }
    await delay(1800);
    if (query.toLowerCase().includes("escalate") || query.toLowerCase().includes("disputed")) {
      return {
        ...ESCALATE_RESPONSE,
        metadata: { ...ESCALATE_RESPONSE.metadata, generated_at: new Date().toISOString() },
      };
    }
    return { ...MOCK_QUERY_RESPONSE, metadata: { ...MOCK_QUERY_RESPONSE.metadata, generated_at: new Date().toISOString() } };
  },
  submitFeedback: async (query_id: string, score: number, correction?: string): Promise<void> => {
    if (apiClient.useBackend) {
      try {
        await apiClient.post("/query/feedback", { query_id, score, correction });
        return;
      } catch {
        // Fall through to mock behavior.
      }
    }
    await delay(300);
    console.log("Feedback submitted:", { query_id, score, correction });
  },
};

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
