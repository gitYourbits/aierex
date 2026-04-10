/**
 * Resolve stored avatar/thumbnail paths for <img src>.
 * Relative `/api/uploads/...` works when the dev server proxies `/api` to the backend.
 * When `VITE_API_BASE_URL` is an absolute URL, use that API origin so images load in split dev setups.
 */
export function resolveMediaUrl(stored: string | undefined | null): string {
  const s = (stored ?? "").trim();
  if (!s) return "";
  if (s.startsWith("http://") || s.startsWith("https://")) return s;
  const base = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim();
  if (base?.startsWith("http")) {
    const trimmed = base.replace(/\/?api\/?$/i, "") || base;
    const origin = new URL(trimmed.endsWith("/") ? trimmed.slice(0, -1) : trimmed).origin;
    const path = s.startsWith("/") ? s : `/${s}`;
    return `${origin}${path}`;
  }
  return s.startsWith("/") ? s : `/${s}`;
}
