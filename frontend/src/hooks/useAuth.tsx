import React, { createContext, useContext, useEffect, useState } from "react";
import { authService } from "@/services/authService";
import type { AuthUser, Tenant } from "@/types";

type Role = "author" | "reader" | "admin";

interface AuthContextValue {
  user: AuthUser;
  tenant: Tenant;
  tenants: Tenant[];
  role: Role;
  isAuthenticated: boolean;
  isBootstrapped: boolean;
  isAuthor: boolean;
  isReader: boolean;
  isAdmin: boolean;
  prefix: "/author" | "/reader";
}

const AuthContext = createContext<AuthContextValue>({
  user: authService.getCurrentUser(),
  tenant: authService.getCurrentTenant(),
  tenants: authService.getTenants(),
  role: authService.getActiveRole(),
  isAuthenticated: authService.isAuthenticated(),
  isBootstrapped: authService.isBootstrapped(),
  isAuthor: false,
  isReader: true,
  isAdmin: false,
  prefix: "/reader",
});

function buildValue(): AuthContextValue {
  const role = authService.getActiveRole();
  return {
    user: authService.getCurrentUser(),
    tenant: authService.getCurrentTenant(),
    tenants: authService.getTenants(),
    role,
    isAuthenticated: authService.isAuthenticated(),
    isBootstrapped: authService.isBootstrapped(),
    isAuthor: role === "author" || role === "admin",
    isReader: role === "reader",
    isAdmin: role === "admin",
    prefix: role === "reader" ? "/reader" : "/author",
  };
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [, forceUpdate] = useState(0);

  useEffect(() => authService.subscribe(() => forceUpdate((value) => value + 1)), []);

  return <AuthContext.Provider value={buildValue()}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  return useContext(AuthContext);
}
