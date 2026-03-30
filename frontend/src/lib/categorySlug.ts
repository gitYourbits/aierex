/**
 * Client-side slug for category URL/query params.
 * Must stay aligned with `expertease.category_normalize.slugify_category` in the backend (Python package name unchanged).
 */
export function categorySlug(text: string): string {
  const t = text
    .normalize("NFKC")
    .trim()
    .replace(/^#+/u, "")
    .trim();
  if (!t) return "general";
  let s = t.replace(/[\s_]+/gu, "-").toLowerCase();
  s = s.replace(/[^\p{L}\p{N}\-]+/gu, "");
  s = s.replace(/-+/g, "-").replace(/^-|-$/g, "");
  return s || "general";
}

/** True if a KB tag or domain label matches the selected category slug. */
export function kbMatchesCategorySlug(
  tags: string[] | undefined,
  domain: string | undefined,
  selectedSlug: string,
): boolean {
  const want = selectedSlug.trim().toLowerCase();
  if (!want || want === "all") return true;
  const dom = (domain ?? "").trim();
  if (dom && categorySlug(dom) === want) return true;
  for (const tag of tags ?? []) {
    if (categorySlug(String(tag)) === want) return true;
  }
  return false;
}
