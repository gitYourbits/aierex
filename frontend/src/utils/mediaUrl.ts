/**
 * Resolve stored avatar/thumbnail paths for <img src>.
 * Relative `/api/uploads/...` works when the dev server proxies `/api` to the backend.
 * When `VITE_API_BASE_URL` is an absolute URL, use that API origin so images load in split dev setups
 * (same behavior as `apiClient` JSON calls: they hit the API host; images must match that host when not same-origin).
 *
 * Legacy: some paths were stored as `/uploads/...` while static files are mounted at `/api/uploads/...` — normalize.
 */
export function resolveMediaUrl(stored: string | undefined | null): string {
  let s = (stored ?? "").trim();
  if (!s) return "";
  if (s.startsWith("http://") || s.startsWith("https://")) return s;
  // Files live under repo `uploads/` but are served at `/api/uploads/...`
  if (s.startsWith("/uploads/") && !s.startsWith("/api/uploads/")) {
    s = `/api${s}`;
  }
  const base = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim();
  if (base?.startsWith("http")) {
    const trimmed = base.replace(/\/?api\/?$/i, "") || base;
    const origin = new URL(trimmed.endsWith("/") ? trimmed.slice(0, -1) : trimmed).origin;
    const path = s.startsWith("/") ? s : `/${s}`;
    return `${origin}${path}`;
  }
  return s.startsWith("/") ? s : `/${s}`;
}
