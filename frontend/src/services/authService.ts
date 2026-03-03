import type { AuthUser, Tenant, UserMembership } from "@/types";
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
const AUTH_TOKEN_KEY = "expertease_auth_token";
const TENANT_KEY = "expertease_tenant_id";

type AuthPayload = {
  access_token: string;
  user: AuthUser;
  tenant?: Tenant;
  memberships?: UserMembership[];
};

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

export const authService = {
  bootstrap: async (): Promise<void> => {
    ensureBackend();
    await bootstrapBackendSession();
  },
  isAuthenticated: (): boolean => Boolean(localStorage.getItem(AUTH_TOKEN_KEY)),
  login: async (email: string, password: string, tenantId?: string): Promise<AuthUser> => {
    ensureBackend();
    const payload = await apiClient.post<AuthPayload>("/auth/login", {
      email,
      password,
      tenant_id: tenantId,
    });
    return applyAuthPayload(payload);
  },
  signup: async (name: string, email: string, password: string, role: AuthUser["role"]): Promise<AuthUser> => {
    ensureBackend();
    const payload = await apiClient.post<AuthPayload>("/auth/signup", {
      name,
      email,
      password,
      role,
    });
    return applyAuthPayload(payload);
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
  },
  getCurrentUser: (): AuthUser => currentUser,
  getTenants: (): Tenant[] => tenantList,
  getCurrentTenant: (): Tenant => currentTenant,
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
    return currentTenant;
  },
  hasRole: (role: AuthUser["role"]): boolean => {
    const normalize = (input: AuthUser["role"]): "reader" | "author" | "admin" => {
      if (input === "member") return "reader";
      if (input === "expert") return "author";
      if (input === "admin") return "admin";
      if (input === "author") return "author";
      return "reader";
    };
    const hierarchy = { reader: 0, author: 1, admin: 2 };
    return hierarchy[normalize(currentUser.role)] >= hierarchy[normalize(role)];
  },
  getAllUsers: (): AuthUser[] => [currentUser],
};
