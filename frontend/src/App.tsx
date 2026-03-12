import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate, useLocation, useParams } from "react-router-dom";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/shell/AppShell";
import { ThemeProvider } from "@/lib/theme";
import { AuthProvider } from "@/hooks/useAuth";
import AuthorDashboardPage from "./pages/AuthorDashboardPage";
import AuthorExplorePage from "./pages/AuthorExplorePage";
import ReaderDashboardPage from "./pages/ReaderDashboardPage";
import ReaderFeedPage from "./pages/ReaderFeedPage";
import KnowledgebasesPage from "./pages/KnowledgebasesPage";
import KBDetailPage from "./pages/KBDetailPage";
import NewKBPage from "./pages/NewKBPage";
import QueryStudioPage from "./pages/QueryStudioPage";
import ChatListPage from "./pages/ChatListPage";
import ChatRoomPage from "./pages/ChatRoomPage";
import CommunityPage from "./pages/CommunityPage";
import ThreadDetailPage from "./pages/ThreadDetailPage";
import ReaderAssistantPage from "./pages/ReaderAssistantPage";
import AuthorAssistantPage from "./pages/AuthorAssistantPage";
import TrustPage from "./pages/TrustPage";
import SettingsPage from "./pages/SettingsPage";
import NotFound from "./pages/NotFound";
import LoginPage from "./pages/LoginPage";
import SignupPage from "./pages/SignupPage";
import LandingPage from "./pages/LandingPage";
import ExploreTenantsPage from "./pages/ExploreTenantsPage";
import { authService } from "@/services/authService";

const queryClient = new QueryClient();

const RequireAuth = ({ children }: { children: unknown }) => {
  const location = useLocation();
  if (!authService.isAuthenticated()) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  return children as any;
};

const RequireRole = ({ role, children }: { role: "author" | "reader"; children: unknown }) => {
  const user = authService.getCurrentUser();
  const normalized = user.role === "expert" ? "author" : user.role === "member" ? "reader" : user.role;
  if (normalized !== role && normalized !== "admin") {
    return <Navigate to={normalized === "author" ? "/author/dashboard" : "/reader/feed"} replace />;
  }
  return children as any;
};

const LegacyQueryRedirect = () => {
  const location = useLocation();
  const user = authService.getCurrentUser();
  const normalized = user.role === "expert" ? "author" : user.role === "member" ? "reader" : user.role;
  const prefix = normalized === "author" || normalized === "admin" ? "/author" : "/reader";
  return <Navigate to={`${prefix}/query/studio${location.search || ""}`} replace />;
};

const LegacyCommunityRedirect = () => {
  const { thread_id } = useParams<{ thread_id: string }>();
  const user = authService.getCurrentUser();
  const normalized = user.role === "expert" ? "author" : user.role === "member" ? "reader" : user.role;
  const prefix = normalized === "author" || normalized === "admin" ? "/author" : "/reader";
  return <Navigate to={`${prefix}/community/${thread_id ?? ""}`} replace />;
};

const App = () => {
  const [bootstrapped, setBootstrapped] = useState(false);

  useEffect(() => {
    let mounted = true;
    authService
      .bootstrap()
      .catch(() => authService.logout())
      .finally(() => {
        if (mounted) setBootstrapped(true);
      });
    return () => {
      mounted = false;
    };
  }, []);

  if (!bootstrapped) {
    return <div className="min-h-screen flex items-center justify-center text-sm text-muted-foreground">Loading session...</div>;
  }

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <TooltipProvider>
          <Toaster />
          <Sonner />
          <BrowserRouter>
            <AuthProvider>
              <Routes>
                <Route path="/" element={<LandingPage />} />
                <Route path="/explore/tenants" element={<ExploreTenantsPage />} />
                <Route path="/login" element={<LoginPage />} />
                <Route path="/signup" element={<SignupPage />} />
                <Route
                  element={
                    <RequireAuth>
                      <AppShell />
                    </RequireAuth>
                  }
                >
                  <Route path="/dashboard" element={<Navigate to="/author/dashboard" replace />} />
                  <Route path="/query" element={<LegacyQueryRedirect />} />
                  <Route path="/community/:thread_id" element={<LegacyCommunityRedirect />} />

                  <Route
                    path="/author/dashboard"
                    element={
                      <RequireRole role="author">
                        <AuthorDashboardPage />
                      </RequireRole>
                    }
                  />
                  <Route
                    path="/author/explore"
                    element={
                      <RequireRole role="author">
                        <AuthorExplorePage />
                      </RequireRole>
                    }
                  />
                  <Route
                    path="/author/knowledgebases"
                    element={
                      <RequireRole role="author">
                        <KnowledgebasesPage />
                      </RequireRole>
                    }
                  />
                  <Route
                    path="/author/knowledgebases/new"
                    element={
                      <RequireRole role="author">
                        <NewKBPage />
                      </RequireRole>
                    }
                  />
                  <Route
                    path="/author/knowledgebases/:kb_id"
                    element={
                      <RequireRole role="author">
                        <KBDetailPage />
                      </RequireRole>
                    }
                  />
                  <Route
                    path="/author/community"
                    element={
                      <RequireRole role="author">
                        <CommunityPage mode="author" />
                      </RequireRole>
                    }
                  />
                  <Route
                    path="/author/community/:thread_id"
                    element={
                      <RequireRole role="author">
                        <ThreadDetailPage />
                      </RequireRole>
                    }
                  />
                  <Route
                    path="/author/assistant"
                    element={
                      <RequireRole role="author">
                        <AuthorAssistantPage />
                      </RequireRole>
                    }
                  />
                  <Route
                    path="/author/trust"
                    element={
                      <RequireRole role="author">
                        <TrustPage mode="author" />
                      </RequireRole>
                    }
                  />
                  <Route
                    path="/author/settings"
                    element={
                      <RequireRole role="author">
                        <SettingsPage />
                      </RequireRole>
                    }
                  />
                  <Route
                    path="/author/query"
                    element={
                      <RequireRole role="author">
                        <ChatListPage />
                      </RequireRole>
                    }
                  />
                  <Route
                    path="/author/query/studio"
                    element={
                      <RequireRole role="author">
                        <QueryStudioPage />
                      </RequireRole>
                    }
                  />
                  <Route
                    path="/author/query/chats/:chat_id"
                    element={
                      <RequireRole role="author">
                        <ChatRoomPage />
                      </RequireRole>
                    }
                  />

                  <Route
                    path="/reader/feed"
                    element={
                      <RequireRole role="reader">
                        <ReaderFeedPage />
                      </RequireRole>
                    }
                  />
                  <Route
                    path="/reader/dashboard"
                    element={
                      <RequireRole role="reader">
                        <ReaderDashboardPage />
                      </RequireRole>
                    }
                  />
                  <Route
                    path="/reader/knowledgebases"
                    element={
                      <RequireRole role="reader">
                        <KnowledgebasesPage />
                      </RequireRole>
                    }
                  />
                  <Route
                    path="/reader/knowledgebases/:kb_id"
                    element={
                      <RequireRole role="reader">
                        <KBDetailPage />
                      </RequireRole>
                    }
                  />
                  <Route
                    path="/reader/query"
                    element={
                      <RequireRole role="reader">
                        <ChatListPage />
                      </RequireRole>
                    }
                  />
                  <Route
                    path="/reader/query/studio"
                    element={
                      <RequireRole role="reader">
                        <QueryStudioPage />
                      </RequireRole>
                    }
                  />
                  <Route
                    path="/reader/query/chats/:chat_id"
                    element={
                      <RequireRole role="reader">
                        <ChatRoomPage />
                      </RequireRole>
                    }
                  />
                  <Route
                    path="/reader/assistant"
                    element={
                      <RequireRole role="reader">
                        <ReaderAssistantPage />
                      </RequireRole>
                    }
                  />
                  <Route
                    path="/reader/community"
                    element={
                      <RequireRole role="reader">
                        <CommunityPage mode="reader" />
                      </RequireRole>
                    }
                  />
                  <Route
                    path="/reader/community/:thread_id"
                    element={
                      <RequireRole role="reader">
                        <ThreadDetailPage />
                      </RequireRole>
                    }
                  />
                  <Route
                    path="/reader/settings"
                    element={
                      <RequireRole role="reader">
                        <SettingsPage />
                      </RequireRole>
                    }
                  />
                </Route>
                <Route path="*" element={<NotFound />} />
              </Routes>
            </AuthProvider>
          </BrowserRouter>
        </TooltipProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
};

export default App;
