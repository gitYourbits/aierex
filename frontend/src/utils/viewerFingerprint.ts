/**
 * Stable anonymous viewer id for **public** KB view deduplication.
 * Server maps this to `fp:<sha256…>` (see docs/trust_reputation.md); it never
 * collides with authenticated `uid:<user_id>` keys.
 */
const STORAGE_KEY = "xpert_viewer_fp_v1";
const LEGACY_STORAGE_KEY = "expertease_viewer_fp_v1";

function randomSegment(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 14)}`;
}

/**
 * Returns a persisted string (≥8 chars) for POST `/api/public/knowledgebases/{id}/view`.
 */
export function getOrCreateViewerFingerprint(): string {
  try {
    const existing =
      localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_STORAGE_KEY);
    if (existing && existing.length >= 8 && existing.length <= 512) {
      if (!localStorage.getItem(STORAGE_KEY)) {
        localStorage.setItem(STORAGE_KEY, existing);
      }
      try {
        localStorage.removeItem(LEGACY_STORAGE_KEY);
      } catch {
        // ignore
      }
      return existing;
    }
    const fp = `xwfp-${randomSegment()}`;
    localStorage.setItem(STORAGE_KEY, fp);
    return fp;
  } catch {
    return `ewfp-fb-${randomSegment()}`;
  }
}
