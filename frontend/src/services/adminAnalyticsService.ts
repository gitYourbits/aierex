import { apiClient } from "./apiClient";
import type { AdminAnalyticsResponse } from "@/types";

const q = (days: number) => `?days=${Math.max(1, Math.min(365, Math.floor(days || 30)))}`;

export const adminAnalyticsService = {
  overview: (days = 30) => apiClient.get<AdminAnalyticsResponse>(`/admin/analytics/overview${q(days)}`),
  traffic: (days = 30) => apiClient.get<AdminAnalyticsResponse>(`/admin/analytics/traffic${q(days)}`),
  users: (days = 30) => apiClient.get<AdminAnalyticsResponse>(`/admin/analytics/users${q(days)}`),
  content: (days = 30) => apiClient.get<AdminAnalyticsResponse>(`/admin/analytics/content${q(days)}`),
  assistant: (days = 30) => apiClient.get<AdminAnalyticsResponse>(`/admin/analytics/assistant${q(days)}`),
  revenue: (days = 30) => apiClient.get<AdminAnalyticsResponse>(`/admin/analytics/revenue${q(days)}`),
  funnels: (days = 30) => apiClient.get<AdminAnalyticsResponse>(`/admin/analytics/funnels${q(days)}`),
};

