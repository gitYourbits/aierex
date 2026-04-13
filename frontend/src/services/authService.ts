import type { AuthUser, ReaderRagPreferences, Tenant, UserMembership } from "@/types";
import { migrateLegacyLocalStorage, AUTH_TOKEN_KEY, TENANT_KEY } from "@/lib/storageKeys";
import { apiClient } from "./apiClient";

const DEFAULT_USER: AuthUser = {
  user_id: "user-unknown",
  name: "User",
  email: "",
  role: "reader",
  tenant_id: "tenant-unknown",
  reputation_score: 0,
  trust_tier: "provisional",
};
const DEFAULT_TENANT: Tenant = {
  tenant_id: "tenant-unknown",
  name: "Workspace",
  domain: "",
  plan: "starter",
};

let currentUser = DEFAULT_USER;
let currentTenant = DEFAULT_TENANT;
let tenantList: Tenant[] = [];
let bootstrapped = false;
const listeners: Array<() => void> = [];

type AuthPayload = {
  access_token: string;
  user: AuthUser;
  tenant?: Tenant;
  memberships?: UserMembership[];
};

function notify(): void {
  listeners.forEach((listener) => listener());
}

function normalizeRole(role: AuthUser["role"]): "reader" | "author" | "admin" {
  if (role === "member") return "reader";
  if (role === "expert") return "author";
  if (role === "admin") return "admin";
  if (role === "author") return "author";
  return "reader";
}

function ensureBackend(): void {
  if (!apiClient.useBackend) {
    throw new Error("Backend mode is required for authentication.");
  }
}

async function bootstrapBackendSession(): Promise<void> {
  const token = localStorage.getItem(AUTH_TOKEN_KEY);
  if (!token) {
    throw new Error("No auth token");
  }
  const payload = await apiClient.get<{ user: AuthUser; tenant?: Tenant; memberships?: UserMembership[] }>("/auth/me");
  currentUser = { ...payload.user, memberships: payload.memberships ?? [] };
  currentTenant = payload.tenant ?? {
    tenant_id: payload.user.tenant_id,
    name: payload.user.tenant_id,
    domain: "",
    plan: "starter",
  };
  try {
    tenantList = await apiClient.get<Tenant[]>("/auth/tenants");
  } catch {
    tenantList = [currentTenant];
  }
  if (!tenantList.find((item) => item.tenant_id === currentTenant.tenant_id) && tenantList.length > 0) {
    currentTenant = tenantList[0];
  }
  const activeMembership = (currentUser.memberships ?? []).find((item) => item.tenant_id === currentTenant.tenant_id);
  if (activeMembership) {
    currentUser = { ...currentUser, role: activeMembership.role, tenant_id: currentTenant.tenant_id };
  }
  localStorage.setItem(TENANT_KEY, currentTenant.tenant_id);
}

function applyAuthPayload(payload: AuthPayload): AuthUser {
  localStorage.setItem(AUTH_TOKEN_KEY, payload.access_token);
  currentUser = { ...payload.user, memberships: payload.memberships ?? [] };
  currentTenant = payload.tenant ?? currentTenant;
  const userTenantIds = new Set((payload.memberships ?? []).map((item) => item.tenant_id));
  const knownTenants = [currentTenant, ...tenantList].filter((item, idx, arr) => arr.findIndex((t) => t.tenant_id === item.tenant_id) === idx);
  tenantList = knownTenants.filter((item) => userTenantIds.size === 0 || userTenantIds.has(item.tenant_id));
  if (!tenantList.find((t) => t.tenant_id === currentTenant.tenant_id)) {
    tenantList = [currentTenant, ...tenantList];
  }
  const activeMembership = (currentUser.memberships ?? []).find((item) => item.tenant_id === currentTenant.tenant_id);
  if (activeMembership) {
    currentUser = { ...currentUser, role: activeMembership.role, tenant_id: currentTenant.tenant_id };
  }
  localStorage.setItem(TENANT_KEY, currentTenant.tenant_id);
  return currentUser;
}

/** Apply /auth/me-shaped payload without changing token or tenant list (profile / opt-in). */
function applySessionUserPayload(payload: {
  user: AuthUser;
  tenant?: Tenant;
  memberships?: UserMembership[];
}): AuthUser {
  currentUser = { ...payload.user, memberships: payload.memberships ?? currentUser.memberships ?? [] };
  if (payload.tenant) {
    currentTenant = payload.tenant;
  }
  const activeMembership = (currentUser.memberships ?? []).find((item) => item.tenant_id === currentTenant.tenant_id);
  if (activeMembership) {
    currentUser = { ...currentUser, role: activeMembership.role, tenant_id: currentTenant.tenant_id };
  }
  localStorage.setItem(TENANT_KEY, currentTenant.tenant_id);
  return currentUser;
}

export const authService = {
  subscribe: (listener: () => void): (() => void) => {
    listeners.push(listener);
    return () => {
      const index = listeners.indexOf(listener);
      if (index >= 0) {
        listeners.splice(index, 1);
      }
    };
  },
  bootstrap: async (): Promise<void> => {
    ensureBackend();
    migrateLegacyLocalStorage();
    try {
      await bootstrapBackendSession();
    } finally {
      bootstrapped = true;
      notify();
    }
  },
  isAuthenticated: (): boolean => Boolean(localStorage.getItem(AUTH_TOKEN_KEY)),
  login: async (email: string, password: string, tenantId?: string): Promise<AuthUser> => {
    ensureBackend();
    const payload = await apiClient.post<AuthPayload>("/auth/login", {
      email,
      password,
      tenant_id: tenantId,
    });
    const user = applyAuthPayload(payload);
    notify();
    return user;
  },
  /** Signup always creates a reader account; authorship is a one-time opt-in in Settings. */
  signup: async (name: string, email: string, password: string): Promise<AuthUser> => {
    ensureBackend();
    const payload = await apiClient.post<AuthPayload>("/auth/signup", {
      name,
      email,
      password,
      role: "reader",
    });
    const user = applyAuthPayload(payload);
    notify();
    return user;
  },
  updateProfile: async (body: {
    name?: string;
    bio?: string;
    location?: string;
    avatar_url?: string;
    reader_interests_narrative?: string;
    reader_platform_goals?: string;
    reader_preferred_category_slugs?: string[];
    reader_rag_preferences?: Partial<ReaderRagPreferences> & { tone?: ReaderRagPreferences["tone"] | null };
  }): Promise<AuthUser> => {
    ensureBackend();
    const payload = await apiClient.patch<{
      user: AuthUser;
      tenant?: Tenant;
      memberships?: UserMembership[];
    }>("/auth/profile", body);
    applySessionUserPayload(payload);
    notify();
    return currentUser;
  },
  uploadProfileAvatar: async (file: File): Promise<AuthUser> => {
    ensureBackend();
    const form = new FormData();
    form.append("file", file);
    const payload = await apiClient.postForm<{
      user: AuthUser;
      tenant?: Tenant;
      memberships?: UserMembership[];
    }>("/auth/profile/avatar", form);
    applySessionUserPayload(payload);
    notify();
    return currentUser;
  },
  authorOptIn: async (): Promise<AuthUser> => {
    ensureBackend();
    const payload = await apiClient.post<{
      user: AuthUser;
      tenant?: Tenant;
      memberships?: UserMembership[];
    }>("/auth/author-opt-in", {});
    applySessionUserPayload(payload);
    notify();
    return currentUser;
  },
  refreshSession: async (): Promise<AuthUser> => {
    ensureBackend();
    const payload = await apiClient.get<{ user: AuthUser; tenant?: Tenant; memberships?: UserMembership[] }>("/auth/me");
    applySessionUserPayload({
      user: payload.user,
      tenant: payload.tenant,
      memberships: payload.memberships,
    });
    try {
      tenantList = await apiClient.get<Tenant[]>("/auth/tenants");
    } catch {
      /* keep list */
    }
    notify();
    return currentUser;
  },
  logout: async (): Promise<void> => {
    if (apiClient.useBackend && localStorage.getItem(AUTH_TOKEN_KEY)) {
      try {
        await apiClient.post("/auth/logout");
      } catch {
        // Ignore logout network failures and clear local session.
      }
    }
    localStorage.removeItem(AUTH_TOKEN_KEY);
    localStorage.removeItem(TENANT_KEY);
    currentUser = DEFAULT_USER;
    currentTenant = DEFAULT_TENANT;
    tenantList = [];
    notify();
  },
  getCurrentUser: (): AuthUser => currentUser,
  getTenants: (): Tenant[] => tenantList,
  getCurrentTenant: (): Tenant => currentTenant,
  getActiveRole: (): "reader" | "author" | "admin" => normalizeRole(currentUser.role),
  /** Publisher workspace (KB management, publisher discussions, trust dashboard). Admins always have access. */
  canAccessAuthorStudio: (): boolean => {
    const r = normalizeRole(currentUser.role);
    return r === "admin" || r === "author";
  },
  isBootstrapped: (): boolean => bootstrapped,
  switchUser: (userId: string): AuthUser => {
    void userId;
    return currentUser;
  },
  switchTenant: async (tenantId: string): Promise<Tenant> => {
    const tenantPool = tenantList;
    const tenant = tenantPool.find((t) => t.tenant_id === tenantId) ?? tenantPool[0];
    if (!tenant) {
      throw new Error(`Tenant not found: ${tenantId}`);
    }
    if (!(currentUser.memberships ?? []).some((item) => item.tenant_id === tenant.tenant_id)) {
      throw new Error(`No membership found for tenant ${tenant.tenant_id}`);
    }
    const payload = await apiClient.post<{ tenant: Tenant; user: AuthUser; memberships: UserMembership[] }>("/auth/switch-tenant", {
      tenant_id: tenant.tenant_id,
    });
    currentUser = { ...payload.user, memberships: payload.memberships ?? currentUser.memberships ?? [] };
    currentTenant = payload.tenant;
    const activeMembership = (currentUser.memberships ?? []).find((item) => item.tenant_id === tenant.tenant_id);
    if (activeMembership) {
      currentUser = { ...currentUser, role: activeMembership.role, tenant_id: tenant.tenant_id };
    }
    localStorage.setItem(TENANT_KEY, currentTenant.tenant_id);
    notify();
    return currentTenant;
  },
  hasRole: (role: AuthUser["role"]): boolean => {
    const hierarchy = { reader: 0, author: 1, admin: 2 };
    return hierarchy[normalizeRole(currentUser.role)] >= hierarchy[normalizeRole(role)];
  },
  getAllUsers: (): AuthUser[] => [currentUser],
};
