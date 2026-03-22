import type { CategoryOption } from "@/types";
import { apiClient } from "./apiClient";

function ensureBackend(): void {
  if (!apiClient.useBackend) {
    throw new Error("Backend mode is required for categories.");
  }
}

export const categoryService = {
  list: async (): Promise<CategoryOption[]> => {
    ensureBackend();
    return apiClient.get<CategoryOption[]>("/categories");
  },
};
