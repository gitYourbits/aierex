import type { CategoryOption } from "@/types";
import { apiClient } from "./apiClient";

function ensureBackend(): void {
  if (!apiClient.useBackend) {
    throw new Error("Backend mode is required for categories.");
  }
}

/** Trending category row served by `/categories/trending` — extends the public
 *  category shape with a normalized score field that callers can ignore unless
 *  they want to show "weight" badges in the future. */
export interface TrendingCategoryOption extends CategoryOption {
  score?: number;
}

export const categoryService = {
  list: async (): Promise<CategoryOption[]> => {
    ensureBackend();
    return apiClient.get<CategoryOption[]>("/categories");
  },
  /**
   * Real trending categories, derived from the same daily trend snapshot that
   * powers the "Trending today" KB badges. Empty array on cold-start days is
   * the *expected* state when no KB has crossed the trend threshold yet.
   */
  listTrending: async (limit = 8): Promise<TrendingCategoryOption[]> => {
    ensureBackend();
    const safeLimit = Math.max(1, Math.min(24, Math.floor(limit) || 8));
    return apiClient.get<TrendingCategoryOption[]>(
      `/categories/trending?limit=${safeLimit}`,
    );
  },
};
