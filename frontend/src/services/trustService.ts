import type { AuthorTrust, KBTrust, ReputationSummary, DriftAlert, Dispute, AuditLogEntry, ActivityItem, DashboardKPI } from "@/types";
import { apiClient } from "./apiClient";

export const MOCK_AUTHOR_TRUST: AuthorTrust[] = [
  { author_id: "a-001", name: "Dr. Sarah Johnson", trust_score: 94, trust_tier: "verified", domain: "Oncology", doc_count: 42, validated_claims: 138, contested_claims: 4, score_history: [{ date: "Nov 1", score: 88 }, { date: "Nov 8", score: 90 }, { date: "Nov 15", score: 92 }, { date: "Nov 22", score: 94 }], trend: 6 },
  { author_id: "a-002", name: "Prof. Li Wei", trust_score: 88, trust_tier: "trusted", domain: "Immunotherapy", doc_count: 28, validated_claims: 94, contested_claims: 8, score_history: [{ date: "Nov 1", score: 87 }, { date: "Nov 8", score: 86 }, { date: "Nov 15", score: 88 }, { date: "Nov 22", score: 88 }], trend: 1 },
  { author_id: "a-003", name: "Dr. Rachel Torres", trust_score: 76, trust_tier: "trusted", domain: "Clinical Trials", doc_count: 17, validated_claims: 54, contested_claims: 12, score_history: [{ date: "Nov 1", score: 82 }, { date: "Nov 8", score: 80 }, { date: "Nov 15", score: 78 }, { date: "Nov 22", score: 76 }], trend: -6 },
  { author_id: "a-004", name: "Marcus Chen", trust_score: 82, trust_tier: "trusted", domain: "Finance / Risk", doc_count: 33, validated_claims: 87, contested_claims: 6, score_history: [{ date: "Nov 1", score: 79 }, { date: "Nov 8", score: 80 }, { date: "Nov 15", score: 81 }, { date: "Nov 22", score: 82 }], trend: 3 },
  { author_id: "a-005", name: "Priya Nair", trust_score: 61, trust_tier: "provisional", domain: "Pharmacology", doc_count: 8, validated_claims: 22, contested_claims: 14, score_history: [{ date: "Nov 1", score: 68 }, { date: "Nov 8", score: 65 }, { date: "Nov 15", score: 63 }, { date: "Nov 22", score: 61 }], trend: -7 },
];

export const MOCK_KB_TRUST: KBTrust[] = [
  { kb_id: "kb-001", kb_name: "Clinical Oncology Research 2024", trust_score: 91, trust_tier: "verified", doc_count: 142, contested_count: 3, drift_alerts: 1, score_history: [{ date: "Nov 1", score: 88 }, { date: "Nov 8", score: 89 }, { date: "Nov 15", score: 90 }, { date: "Nov 22", score: 91 }], trend: 3 },
  { kb_id: "kb-002", kb_name: "Financial Risk Models Q3 2024", trust_score: 78, trust_tier: "trusted", doc_count: 87, contested_count: 5, drift_alerts: 2, score_history: [{ date: "Nov 1", score: 80 }, { date: "Nov 8", score: 79 }, { date: "Nov 15", score: 78 }, { date: "Nov 22", score: 78 }], trend: -2 },
  { kb_id: "kb-003", kb_name: "AI Safety & Alignment Papers", trust_score: 85, trust_tier: "trusted", doc_count: 203, contested_count: 8, drift_alerts: 3, score_history: [{ date: "Nov 1", score: 83 }, { date: "Nov 8", score: 84 }, { date: "Nov 15", score: 85 }, { date: "Nov 22", score: 85 }], trend: 2 },
  { kb_id: "kb-005", kb_name: "Legacy Climate Data Archive", trust_score: 44, trust_tier: "contested", doc_count: 56, contested_count: 18, drift_alerts: 7, score_history: [{ date: "Nov 1", score: 55 }, { date: "Nov 8", score: 52 }, { date: "Nov 15", score: 48 }, { date: "Nov 22", score: 44 }], trend: -11 },
];

export const MOCK_REPUTATION: ReputationSummary[] = [
  { user_id: "u-001", name: "Dr. Aisha Kowalski", role: "admin", trust_tier: "verified", score: 94, trend: 4, accepted: 312, rejected: 18, total_validations: 330, expertise_domains: ["Oncology", "AI Safety"], last_active: "2024-11-28T10:00:00Z" },
  { user_id: "u-002", name: "Marcus Chen", role: "expert", trust_tier: "trusted", score: 82, trend: 2, accepted: 178, rejected: 22, total_validations: 200, expertise_domains: ["Finance", "Risk"], last_active: "2024-11-27T16:00:00Z" },
  { user_id: "u-003", name: "Priya Nair", role: "member", trust_tier: "provisional", score: 61, trend: -5, accepted: 42, rejected: 28, total_validations: 70, expertise_domains: ["Pharmacology"], last_active: "2024-11-26T12:00:00Z" },
];

export const MOCK_DRIFT_ALERTS: DriftAlert[] = [
  { alert_id: "da-001", kb_id: "kb-001", kb_name: "Clinical Oncology Research 2024", claim_summary: "Pembrolizumab OS benefit in all NSCLC patients", drift_type: "contradiction", severity: "high", detected_at: "2024-11-25T09:00:00Z", status: "active", confidence_delta: -0.18, related_thread_ids: ["th-001"] },
  { alert_id: "da-002", kb_id: "kb-002", kb_name: "Financial Risk Models Q3 2024", claim_summary: "Tier 1 capital ratio sufficiency for systemic risk", drift_type: "source_conflict", severity: "medium", detected_at: "2024-11-24T14:00:00Z", status: "acknowledged", confidence_delta: -0.09, related_thread_ids: ["th-002"] },
  { alert_id: "da-003", kb_id: "kb-003", kb_name: "AI Safety & Alignment Papers", claim_summary: "RLHF alignment guarantees at GPT-4 scale", drift_type: "staleness", severity: "medium", detected_at: "2024-11-22T11:00:00Z", status: "active", confidence_delta: -0.12, related_thread_ids: ["th-003"] },
  { alert_id: "da-004", kb_id: "kb-005", kb_name: "Legacy Climate Data Archive", claim_summary: "RCP 8.5 as primary emissions scenario", drift_type: "staleness", severity: "high", detected_at: "2024-11-20T08:00:00Z", status: "active", confidence_delta: -0.25, related_thread_ids: ["th-005"] },
];

export const MOCK_DISPUTES: Dispute[] = [
  { dispute_id: "dp-001", thread_id: "th-001", title: "Misleading pembrolizumab efficacy claim in KB-001", status: "under_review", severity: "high", raised_by: "u-002", raised_by_name: "Marcus Chen", assigned_to: "u-001", created_at: "2024-11-22T10:00:00Z", updated_at: "2024-11-28T09:00:00Z", description: "The primary claim overstates survival benefit by not scoping to PD-L1 TPS ≥50%.", tags: ["oncology", "pembrolizumab"] },
  { dispute_id: "dp-002", thread_id: "th-002", title: "Basel III stress test assumptions outdated", status: "open", severity: "medium", raised_by: "u-003", raised_by_name: "Priya Nair", created_at: "2024-11-24T14:00:00Z", updated_at: "2024-11-27T16:00:00Z", description: "Capital ratio calculations predate SVB failure learnings.", tags: ["finance", "risk"] },
  { dispute_id: "dp-003", thread_id: "th-004", title: "Metformin CKD contraindication — RESOLVED", status: "resolved", severity: "critical", raised_by: "u-001", raised_by_name: "Dr. Aisha Kowalski", created_at: "2024-11-01T11:00:00Z", updated_at: "2024-11-10T16:00:00Z", description: "Clinical safety concern on CKD stage 3 dosing.", resolution: "Consensus: dose reduction for eGFR 30-45, contraindicated below 30.", tags: ["pharmacology", "clinical-safety"] },
];

export const MOCK_AUDIT_LOG: AuditLogEntry[] = [
  { log_id: "al-001", action: "thread.resolved", actor_id: "u-001", actor_name: "Dr. Aisha Kowalski", target_type: "thread", target_id: "th-004", details: "Thread resolved with consensus note", ip_address: "192.168.1.1", created_at: "2024-11-10T16:00:00Z" },
  { log_id: "al-002", action: "kb.document.upload", actor_id: "u-001", actor_name: "Dr. Aisha Kowalski", target_type: "knowledgebase", target_id: "kb-001", details: "Uploaded 'Tumor Microenvironment Analysis' (3.1MB)", ip_address: "192.168.1.1", created_at: "2024-11-28T15:45:00Z" },
  { log_id: "al-003", action: "validation.rejected", actor_id: "u-001", actor_name: "Dr. Aisha Kowalski", target_type: "atom", target_id: "atom-001", details: "Claim validation rejected: PD-L1 scoping required", ip_address: "192.168.1.1", created_at: "2024-11-21T09:00:00Z" },
  { log_id: "al-004", action: "dispute.raised", actor_id: "u-002", actor_name: "Marcus Chen", target_type: "dispute", target_id: "dp-001", details: "Dispute raised against KB-001 primary claim", ip_address: "192.168.1.2", created_at: "2024-11-22T10:00:00Z" },
  { log_id: "al-005", action: "user.role.changed", actor_id: "u-001", actor_name: "Dr. Aisha Kowalski", target_type: "user", target_id: "u-003", details: "Role changed from member to expert", ip_address: "192.168.1.1", created_at: "2024-11-15T14:00:00Z" },
];

export const DASHBOARD_KPIS: DashboardKPI[] = [
  { label: "Active KBs", value: 5, delta: 1, delta_label: "this week", trend: "up", icon: "database" },
  { label: "Answers Today", value: 284, delta: 12, delta_label: "vs yesterday", trend: "up", icon: "zap" },
  { label: "Contested Threads", value: 3, delta: -1, delta_label: "vs last week", trend: "down", icon: "alert-triangle" },
  { label: "Drift Alerts", value: 4, delta: 2, delta_label: "new today", trend: "up", icon: "activity" },
  { label: "Avg Trust Score", value: "78.4", delta: 1.2, delta_label: "this month", trend: "up", icon: "shield" },
  { label: "Validations", value: 47, delta: 8, delta_label: "today", trend: "up", icon: "check-circle" },
];

export const MOCK_ACTIVITY: ActivityItem[] = [
  { activity_id: "ac-001", type: "thread", description: "Contested thread resolved: Metformin CKD dosing", actor_name: "Dr. Aisha Kowalski", created_at: "2024-11-28T16:00:00Z" },
  { activity_id: "ac-002", type: "upload", description: "New document indexed: Tumor Microenvironment Analysis (34 pages)", actor_name: "Dr. Aisha Kowalski", created_at: "2024-11-28T15:45:00Z" },
  { activity_id: "ac-003", type: "query", description: "284 queries processed across 5 KBs today", actor_name: "System", created_at: "2024-11-28T15:00:00Z" },
  { activity_id: "ac-004", type: "validation", description: "8 expert validations submitted for KB-001 claims", actor_name: "Expert Panel", created_at: "2024-11-28T14:30:00Z" },
  { activity_id: "ac-005", type: "dispute", description: "Dispute raised: Basel III stress test assumptions outdated", actor_name: "Priya Nair", created_at: "2024-11-28T13:00:00Z" },
  { activity_id: "ac-006", type: "resolution", description: "Drift alert acknowledged: RLHF alignment claims in KB-003", actor_name: "Marcus Chen", created_at: "2024-11-28T11:00:00Z" },
  { activity_id: "ac-007", type: "thread", description: "New contested thread opened: Pembrolizumab efficacy scope", actor_name: "Marcus Chen", created_at: "2024-11-28T09:30:00Z" },
];

export const trustService = {
  getAuthorTrust: async (): Promise<AuthorTrust[]> => {
    if (apiClient.useBackend) {
      try {
        return await apiClient.get<AuthorTrust[]>("/trust/authors");
      } catch {
        // Fall through to seeded mocks.
      }
    }
    await delay(400);
    return MOCK_AUTHOR_TRUST;
  },
  getKBTrust: async (): Promise<KBTrust[]> => {
    if (apiClient.useBackend) {
      try {
        return await apiClient.get<KBTrust[]>("/trust/kbs");
      } catch {
        // Fall through to seeded mocks.
      }
    }
    await delay(350);
    return MOCK_KB_TRUST;
  },
  getReputation: async (): Promise<ReputationSummary[]> => {
    if (apiClient.useBackend) {
      try {
        return await apiClient.get<ReputationSummary[]>("/trust/users");
      } catch {
        // Fall through to seeded mocks.
      }
    }
    await delay(300);
    return MOCK_REPUTATION;
  },
  getDriftAlerts: async (): Promise<DriftAlert[]> => {
    if (apiClient.useBackend) {
      try {
        return await apiClient.get<DriftAlert[]>("/trust/drift-alerts");
      } catch {
        // Fall through to seeded mocks.
      }
    }
    await delay(250);
    return MOCK_DRIFT_ALERTS;
  },
  getDisputes: async (): Promise<Dispute[]> => {
    if (apiClient.useBackend) {
      try {
        return await apiClient.get<Dispute[]>("/trust/disputes");
      } catch {
        // Fall through to seeded mocks.
      }
    }
    await delay(400);
    return MOCK_DISPUTES;
  },
  getAuditLog: async (): Promise<AuditLogEntry[]> => {
    if (apiClient.useBackend) {
      try {
        return await apiClient.get<AuditLogEntry[]>("/trust/audit-log");
      } catch {
        // Fall through to seeded mocks.
      }
    }
    await delay(350);
    return MOCK_AUDIT_LOG;
  },
  getDashboardKPIs: async (): Promise<DashboardKPI[]> => {
    if (apiClient.useBackend) {
      try {
        return await apiClient.get<DashboardKPI[]>("/trust/dashboard/kpis");
      } catch {
        // Fall through to seeded mocks.
      }
    }
    await delay(200);
    return DASHBOARD_KPIS;
  },
  getActivity: async (): Promise<ActivityItem[]> => {
    if (apiClient.useBackend) {
      try {
        return await apiClient.get<ActivityItem[]>("/trust/dashboard/activity");
      } catch {
        // Fall through to seeded mocks.
      }
    }
    await delay(300);
    return MOCK_ACTIVITY;
  },
  acknowledgeAlert: async (alert_id: string): Promise<void> => {
    if (apiClient.useBackend) {
      try {
        await apiClient.post(`/trust/drift-alerts/${alert_id}/ack`);
        return;
      } catch {
        // Fall through to seeded mocks.
      }
    }
    await delay(300);
    const alert = MOCK_DRIFT_ALERTS.find((a) => a.alert_id === alert_id);
    if (alert) alert.status = "acknowledged";
  },
};

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
