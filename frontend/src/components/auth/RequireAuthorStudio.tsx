import { Navigate, useLocation } from "react-router-dom";
import { authService } from "@/services/authService";
import { usePublisherApplicationMine } from "@/hooks/usePublisherApplicationMine";

/**
 * Publisher workspace routes (KB list/new/manage, publisher discussions, trust).
 * Readers without an application are sent to the questionnaire.
 * Readers with an open application (any non-approved workflow state) use the Publisher hub until approved.
 */
export function RequireAuthorStudio({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const can = authService.canAccessAuthorStudio();
  const { application, loading } = usePublisherApplicationMine(!can);

  if (can) {
    return <>{children}</>;
  }

  if (loading || application === undefined) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center text-sm text-muted-foreground">Loading…</div>
    );
  }

  if (!application) {
    return <Navigate to="/apply/publisher" replace state={{ from: location.pathname }} />;
  }

  return <Navigate to="/publisher" replace state={{ from: location.pathname }} />;
}
