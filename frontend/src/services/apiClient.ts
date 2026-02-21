const USE_BACKEND =
  import.meta.env.MODE !== "test" && import.meta.env.VITE_USE_BACKEND !== "false";
const API_BASE = import.meta.env.VITE_API_BASE_URL || "/api";
const AUTH_TOKEN_KEY = "expertease_auth_token";
const TENANT_KEY = "expertease_tenant_id";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const token = localStorage.getItem(AUTH_TOKEN_KEY);
  const tenantId = localStorage.getItem(TENANT_KEY) || "t-001";
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      "Content-Type": "application/json",
      "x-tenant-id": tenantId,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers || {}),
    },
    ...init,
  });
  if (!res.ok) {
    throw new Error(`API ${res.status}: ${res.statusText}`);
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
  postForm: async <T>(path: string, form: FormData): Promise<T> => {
    const token = localStorage.getItem(AUTH_TOKEN_KEY);
    const tenantId = localStorage.getItem(TENANT_KEY) || "t-001";
    const res = await fetch(`${API_BASE}${path}`, {
      method: "POST",
      headers: {
        "x-tenant-id": tenantId,
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: form,
    });
    if (!res.ok) {
      throw new Error(`API ${res.status}: ${res.statusText}`);
    }
    return (await res.json()) as T;
  },
};
