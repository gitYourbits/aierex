import { apiClient } from "./apiClient";
import type { TrustTier } from "@/types";

export type PublicAuthorStats = {
  knowledgebases: number;
  documents: number;
  queries: number;
  /** Distinct users subscribed to a workspace that hosts this author's KBs (excludes self). */
  subscribers: number;
};

export type PublicAuthorProfile = {
  user_id: string;
  name: string;
  bio: string;
  location: string;
  trust_tier: TrustTier;
  reputation_score: number;
  created_at: string;
  author_opted_in: boolean;
  avatar_url: string;
  stats: PublicAuthorStats;
};

export const publicAuthorService = {
  getById: (userId: string) => apiClient.get<PublicAuthorProfile>(`/public/authors/${userId}`),
};
