import { apiClient } from "./apiClient";

export type PublisherApplicationStatus =
  | "pending"
  | "approved"
  | "rejected"
  | "clarification_requested";

export type PublisherApplicationRecord = {
  application_id: string;
  user_id: string;
  tenant_id: string;
  status: PublisherApplicationStatus;
  answers: Record<string, unknown>;
  admin_remarks?: string | null;
  reviewed_by_user_id?: string | null;
  reviewed_at?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  applicant_name?: string | null;
  applicant_email?: string | null;
};

export type PublisherApplicationSubmitPayload = {
  professional_title: string;
  years_experience: string;
  primary_domain: string;
  roles_and_impact: string;
  credentials_or_proof: string;
  personal_learning: string;
  motivation: string;
  leadership_example: string;
  intellectual_honesty_scenario: string;
  integrity_self_rating: number;
  additional_notes?: string;
};

export const publisherApplicationService = {
  submit: (body: PublisherApplicationSubmitPayload) =>
    apiClient.post<PublisherApplicationRecord>("/publisher-applications", body),

  getMine: () =>
    apiClient.get<{ application: PublisherApplicationRecord | null }>("/publisher-applications/me"),

  adminList: () => apiClient.get<PublisherApplicationRecord[]>("/admin/publisher-applications"),

  adminReview: (applicationId: string, action: "approve" | "reject" | "clarify", remarks: string) =>
    apiClient.patch<PublisherApplicationRecord>(`/admin/publisher-applications/${applicationId}`, {
      action,
      remarks,
    }),
};
