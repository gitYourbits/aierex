import { AUTH_TOKEN_KEY, TENANT_KEY } from "@/lib/storageKeys";

const USE_BACKEND =
  import.meta.env.MODE !== "test" && import.meta.env.VITE_USE_BACKEND !== "false";
const API_BASE = import.meta.env.VITE_API_BASE_URL || "/api";

/** Matches typical reverse-proxy upload cap; shown when the server returns 413 Payload Too Large. */
const MAX_UPLOAD_MIB = 100;
const PAYLOAD_TOO_LARGE_MESSAGE = `The file is too large. The maximum supported upload size is ${MAX_UPLOAD_MIB} MiB. For larger material, shorten the content or split it into smaller files and upload in chunks.`;

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const token = localStorage.getItem(AUTH_TOKEN_KEY);
  const tenantId = localStorage.getItem(TENANT_KEY);
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      "Content-Type": "application/json",
      ...(tenantId ? { "x-tenant-id": tenantId } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers || {}),
    },
    ...init,
  });
  if (!res.ok) {
    if (res.status === 413) {
      throw new Error(PAYLOAD_TOO_LARGE_MESSAGE);
    }
    let message = `API ${res.status}: ${res.statusText}`;
    try {
      const payload = (await res.json()) as { detail?: string };
      if (payload?.detail) {
        message = payload.detail;
      }
    } catch {
      // Keep fallback status text for non-JSON responses.
    }
    throw new Error(message);
  }
  return (await res.json()) as T;
}

export const apiClient = {
  useBackend: USE_BACKEND,
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, body?: unknown) =>
    request<T>(path, {
      method: "POST",
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  patch: <T>(path: string, body?: unknown) =>
    request<T>(path, {
      method: "PATCH",
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  delete: <T>(path: string) =>
    request<T>(path, {
      method: "DELETE",
    }),
  postForm: async <T>(path: string, form: FormData): Promise<T> => {
    const token = localStorage.getItem(AUTH_TOKEN_KEY);
    const tenantId = localStorage.getItem(TENANT_KEY);
    const res = await fetch(`${API_BASE}${path}`, {
      method: "POST",
      headers: {
        ...(tenantId ? { "x-tenant-id": tenantId } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: form,
    });
    if (!res.ok) {
      if (res.status === 413) {
        throw new Error(PAYLOAD_TOO_LARGE_MESSAGE);
      }
      let message = `API ${res.status}: ${res.statusText}`;
      try {
        const payload = (await res.json()) as { detail?: string };
        if (payload?.detail) {
          message = payload.detail;
        }
      } catch {
        // Keep fallback status text for non-JSON responses.
      }
      throw new Error(message);
    }
    return (await res.json()) as T;
  },
};
