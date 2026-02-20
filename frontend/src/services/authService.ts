import type { AuthUser, Tenant } from "@/types";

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

export const authService = {
  getCurrentUser: (): AuthUser => currentUser,
  getTenants: (): Tenant[] => MOCK_TENANTS,
  getCurrentTenant: (): Tenant => currentTenant,
  switchUser: (userId: string): AuthUser => {
    const user = MOCK_USERS.find((u) => u.user_id === userId) ?? MOCK_USERS[0];
    currentUser = user;
    return user;
  },
  switchTenant: (tenantId: string): Tenant => {
    const tenant = MOCK_TENANTS.find((t) => t.tenant_id === tenantId) ?? MOCK_TENANTS[0];
    currentTenant = tenant;
    return tenant;
  },
  hasRole: (role: AuthUser["role"]): boolean => {
    const hierarchy = { member: 0, expert: 1, admin: 2 };
    return hierarchy[currentUser.role] >= hierarchy[role];
  },
  getAllUsers: (): AuthUser[] => MOCK_USERS,
};
