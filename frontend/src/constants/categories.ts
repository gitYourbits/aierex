import type { CategoryOption } from "@/types";

/** Mirrors backend `BUILTIN_SLUG_TO_LABEL` when API is unavailable (offline/tests). */
export const BUILTIN_CATEGORY_FALLBACK: CategoryOption[] = [
  { slug: "career", label: "Career", builtin: true },
  { slug: "relationships", label: "Relationships", builtin: true },
  { slug: "health", label: "Health", builtin: true },
  { slug: "money", label: "Money", builtin: true },
  { slug: "education", label: "Education", builtin: true },
  { slug: "immigration", label: "Immigration", builtin: true },
  { slug: "technology", label: "Technology", builtin: true },
  { slug: "business", label: "Business", builtin: true },
  { slug: "information", label: "Information", builtin: true },
];
