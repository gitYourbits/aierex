import type { AuthUser, Tenant } from "@/types";
import { apiClient } from "./apiClient";

const MOCK_USERS: AuthUser[] = [
  {
    user_id: "u-001",
    name: "Dr. Aisha Kowalski",
    email: "aisha@expertease.ai",
    role: "admin",
    avatar_url: undefined,
    tenant_id: "t-001",
    reputation_score: 94,
    trust_tier: "verified",
  },
  {
    user_id: "u-002",
    name: "Marcus Chen",
    email: "marcus@expertease.ai",
    role: "expert",
    tenant_id: "t-001",
    reputation_score: 82,
    trust_tier: "trusted",
  },
  {
    user_id: "u-003",
    name: "Priya Nair",
    email: "priya@expertease.ai",
    role: "member",
    tenant_id: "t-001",
    reputation_score: 61,
    trust_tier: "provisional",
  },
];

const MOCK_TENANTS: Tenant[] = [
  { tenant_id: "t-001", name: "Expertease Labs", domain: "expertease.ai", plan: "enterprise" },
  { tenant_id: "t-002", name: "BioMed Research", domain: "biomed.org", plan: "pro" },
  { tenant_id: "t-003", name: "Quantus Finance", domain: "quantus.com", plan: "pro" },
];

let currentUser = MOCK_USERS[0];
let currentTenant = MOCK_TENANTS[0];
let tenantList: Tenant[] = [...MOCK_TENANTS];
const AUTH_TOKEN_KEY = "expertease_auth_token";
const TENANT_KEY = "expertease_tenant_id";

type AuthPayload = {
  access_token: string;
  user: AuthUser;
  tenant?: Tenant;
};

async function bootstrapBackendSession(): Promise<void> {
  const token = localStorage.getItem(AUTH_TOKEN_KEY);
  if (!token) {
    throw new Error("No auth token");
  }
  const payload = await apiClient.get<{ user: AuthUser; tenant?: Tenant }>("/auth/me");
  currentUser = payload.user;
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
  localStorage.setItem(TENANT_KEY, currentTenant.tenant_id);
}

function applyAuthPayload(payload: AuthPayload): AuthUser {
  localStorage.setItem(AUTH_TOKEN_KEY, payload.access_token);
  currentUser = payload.user;
  currentTenant = payload.tenant ?? currentTenant;
  if (!tenantList.find((t) => t.tenant_id === currentTenant.tenant_id)) {
    tenantList = [currentTenant, ...tenantList];
  }
  localStorage.setItem(TENANT_KEY, currentTenant.tenant_id);
  return currentUser;
}

export const authService = {
  bootstrap: async (): Promise<void> => {
    if (!apiClient.useBackend) return;
    await bootstrapBackendSession();
  },
  isAuthenticated: (): boolean => Boolean(localStorage.getItem(AUTH_TOKEN_KEY)),
  login: async (email: string, password: string, tenantId?: string): Promise<AuthUser> => {
    if (!apiClient.useBackend) {
      const user = MOCK_USERS.find((u) => u.email.toLowerCase() === email.toLowerCase()) ?? MOCK_USERS[0];
      currentUser = user;
      currentTenant = MOCK_TENANTS.find((t) => t.tenant_id === user.tenant_id) ?? MOCK_TENANTS[0];
      localStorage.setItem(AUTH_TOKEN_KEY, "mock-token");
      localStorage.setItem(TENANT_KEY, currentTenant.tenant_id);
      return currentUser;
    }
    const payload = await apiClient.post<AuthPayload>("/auth/login", {
      email,
      password,
      tenant_id: tenantId,
    });
    return applyAuthPayload(payload);
  },
  signup: async (name: string, email: string, password: string, tenantId: string): Promise<AuthUser> => {
    if (!apiClient.useBackend) {
      const newUser: AuthUser = {
        user_id: `u-${Date.now()}`,
        name,
        email,
        role: "member",
        tenant_id: tenantId,
        reputation_score: 50,
        trust_tier: "provisional",
      };
      currentUser = newUser;
      currentTenant = MOCK_TENANTS.find((t) => t.tenant_id === tenantId) ?? MOCK_TENANTS[0];
      localStorage.setItem(AUTH_TOKEN_KEY, "mock-token");
      localStorage.setItem(TENANT_KEY, currentTenant.tenant_id);
      return currentUser;
    }
    const payload = await apiClient.post<AuthPayload>("/auth/signup", {
      name,
      email,
      password,
      tenant_id: tenantId,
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
    currentUser = MOCK_USERS[0];
    currentTenant = MOCK_TENANTS[0];
  },
  getCurrentUser: (): AuthUser => currentUser,
  getTenants: (): Tenant[] => (apiClient.useBackend ? tenantList : MOCK_TENANTS),
  getCurrentTenant: (): Tenant => currentTenant,
  switchUser: (userId: string): AuthUser => {
    if (apiClient.useBackend) return currentUser;
    const user = MOCK_USERS.find((u) => u.user_id === userId) ?? MOCK_USERS[0];
    currentUser = user;
    return user;
  },
  switchTenant: (tenantId: string): Tenant => {
    const tenantPool = apiClient.useBackend ? [currentTenant, ...MOCK_TENANTS] : MOCK_TENANTS;
    const tenant = tenantPool.find((t) => t.tenant_id === tenantId) ?? tenantPool[0];
    currentTenant = tenant;
    localStorage.setItem(TENANT_KEY, currentTenant.tenant_id);
    return tenant;
  },
  hasRole: (role: AuthUser["role"]): boolean => {
    const hierarchy = { member: 0, expert: 1, admin: 2 };
    return hierarchy[currentUser.role] >= hierarchy[role];
  },
  getAllUsers: (): AuthUser[] => MOCK_USERS,
};
