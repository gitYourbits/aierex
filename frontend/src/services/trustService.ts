import type { AuthorTrust, KBTrust, ReputationSummary, DriftAlert, Dispute, AuditLogEntry, ActivityItem, DashboardKPI } from "@/types";
import { apiClient } from "./apiClient";

function ensureBackend(): void {
  if (!apiClient.useBackend) {
    throw new Error("Backend mode is required for this action.");
  }
}

export const trustService = {
  getAuthorTrust: async (): Promise<AuthorTrust[]> => {
    ensureBackend();
    return apiClient.get<AuthorTrust[]>("/trust/authors");
  },
  getKBTrust: async (): Promise<KBTrust[]> => {
    ensureBackend();
    return apiClient.get<KBTrust[]>("/trust/kbs");
  },
  getReputation: async (): Promise<ReputationSummary[]> => {
    ensureBackend();
    return apiClient.get<ReputationSummary[]>("/trust/users");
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
