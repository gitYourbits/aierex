import type {
  AuthorTrust,
  KBTrust,
  ReputationSummary,
  DriftAlert,
  Dispute,
  AuditLogEntry,
  ActivityItem,
  DashboardKPI,
  AuthorAnalytics,
} from "@/types";
import { apiClient } from "./apiClient";

function ensureBackend(): void {
  if (!apiClient.useBackend) {
    throw new Error("Backend mode is required for this action.");
  }
}

export const trustService = {
  /** @param discovery When true, lists authors platform-wide (Home feed). Omit/false for publisher workspace (your row only). */
  getAuthorTrust: async (opts?: { discovery?: boolean }): Promise<AuthorTrust[]> => {
    ensureBackend();
    const q = opts?.discovery ? "?discovery=true" : "";
    return apiClient.get<AuthorTrust[]>(`/trust/authors${q}`);
  },
  getKBTrust: async (): Promise<KBTrust[]> => {
    ensureBackend();
    return apiClient.get<KBTrust[]>("/trust/kbs");
  },
  /** @param discovery When true, full author list (dashboard). Omit/false for publisher workspace (your row only if you are an author). */
  getReputation: async (opts?: { discovery?: boolean }): Promise<ReputationSummary[]> => {
    ensureBackend();
    const q = opts?.discovery ? "?discovery=true" : "";
    return apiClient.get<ReputationSummary[]>(`/trust/users${q}`);
  },
  getAuthorAnalytics: async (): Promise<AuthorAnalytics> => {
    ensureBackend();
    return apiClient.get<AuthorAnalytics>("/trust/author-analytics");
  },
  getDriftAlerts: async (): Promise<DriftAlert[]> => {
    ensureBackend();
    return apiClient.get<DriftAlert[]>("/trust/drift-alerts");
  },
  getDisputes: async (): Promise<Dispute[]> => {
    ensureBackend();
    return apiClient.get<Dispute[]>("/trust/disputes");
  },
  getAuditLog: async (): Promise<AuditLogEntry[]> => {
    ensureBackend();
    return apiClient.get<AuditLogEntry[]>("/trust/audit-log");
  },
  getDashboardKPIs: async (): Promise<DashboardKPI[]> => {
    ensureBackend();
    return apiClient.get<DashboardKPI[]>("/trust/dashboard/kpis");
  },
  getActivity: async (): Promise<ActivityItem[]> => {
    ensureBackend();
    return apiClient.get<ActivityItem[]>("/trust/dashboard/activity");
  },
  acknowledgeAlert: async (alert_id: string): Promise<void> => {
    ensureBackend();
    await apiClient.post(`/trust/drift-alerts/${alert_id}/ack`);
  },
};
