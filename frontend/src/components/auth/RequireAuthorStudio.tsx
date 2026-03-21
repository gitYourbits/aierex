import { Navigate, useLocation } from "react-router-dom";
import { authService } from "@/services/authService";

/**
 * Author Studio routes (KB list/new/manage, author discussions, trust).
 * Readers are redirected to Settings → Authorship to opt in (one-time).
 */
export function RequireAuthorStudio({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  if (!authService.canAccessAuthorStudio()) {
    return <Navigate to="/settings?section=authorship" replace state={{ from: location.pathname }} />;
  }
  return <>{children}</>;
}
