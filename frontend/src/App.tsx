import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate, useLocation, useParams } from "react-router-dom";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/shell/AppShell";
import { ShellChromeProvider } from "@/contexts/ShellChromeContext";
import { ThemeProvider } from "@/lib/theme";
import { AuthProvider } from "@/hooks/useAuth";
import AuthorDashboardPage from "./pages/AuthorDashboardPage";
import AuthorExplorePage from "./pages/AuthorExplorePage";
import ReaderDashboardPage from "./pages/ReaderDashboardPage";
import ReaderFeedPage from "./pages/ReaderFeedPage";
import HomeFeedPage from "./pages/HomeFeedPage";
import KnowledgebasesPage from "./pages/KnowledgebasesPage";
import KBDetailPage from "./pages/KBDetailPage";
import KBDocumentDetailPage from "./pages/KBDocumentDetailPage";
import NewKBPage from "./pages/NewKBPage";
import QueryStudioPage from "./pages/QueryStudioPage";
import ChatListPage from "./pages/ChatListPage";
import ChatRoomPage from "./pages/ChatRoomPage";
import CommunityPage from "./pages/CommunityPage";
import MyThreadsPage from "./pages/MyThreadsPage";
import AuthorDiscussionsPage from "./pages/AuthorDiscussionsPage";
import ThreadDetailPage from "./pages/ThreadDetailPage";
import ReaderAssistantPage from "./pages/ReaderAssistantPage";
import TrustPage from "./pages/TrustPage";
import AuthorStatsPage from "./pages/AuthorStatsPage";
import SubscriptionsPage from "./pages/SubscriptionsPage";
import LikesPage from "./pages/LikesPage";
import SavedPage from "./pages/SavedPage";
import SettingsPage from "./pages/SettingsPage";
import ProfilePage from "./pages/ProfilePage";
import PublisherApplicationPage from "./pages/PublisherApplicationPage";
import PublisherStudioHubPage from "./pages/PublisherStudioHubPage";
import AdminDashboardPage from "./pages/AdminDashboardPage";
import NotificationsPage from "./pages/NotificationsPage";
import BillingPlansPage from "./pages/BillingPlansPage";
import BillingCreditsPage from "./pages/BillingCreditsPage";
import BillingUsagePage from "./pages/BillingUsagePage";
import PublisherEarningsPage from "./pages/PublisherEarningsPage";
import PublisherBankAccountPage from "./pages/PublisherBankAccountPage";
import { RequireAuthorStudio } from "./components/auth/RequireAuthorStudio";
import NotFound from "./pages/NotFound";
import LoginPage from "./pages/LoginPage";
import SignupPage from "./pages/SignupPage";
import LandingPage from "./pages/LandingPage";
import AboutPage from "./pages/AboutPage";
import TermsPage from "./pages/TermsPage";
import PublicAuthorPage from "./pages/PublicAuthorPage";
import { authService } from "@/services/authService";

const queryClient = new QueryClient();

const RequireAuth = ({ children }: { children: unknown }) => {
  const location = useLocation();
  if (!authService.isAuthenticated()) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  return children as any;
};

/** Legacy: redirect to unified path so bookmarks keep working. */
const LegacyRedirect = ({ to }: { to: string }) => <Navigate to={to} replace />;
const LegacyRedirectWithParam = ({ to, param }: { to: string; param: string }) => {
  const p = useParams<Record<string, string>>();
  const value = p[param] ?? "";
  return <Navigate to={to.replace(`:${param}`, value)} replace />;
};

const ROUTE_TITLE: Record<string, string> = {
  login: "Sign in",
  signup: "Sign up",
  assistant: "Platform assistant",
  home: "Home",
  knowledgebases: "Desks",
  community: "Community",
  threads: "Experience desks",
  chats: "Chats",
  settings: "Settings",
  profile: "Profile",
  notifications: "Notifications",
  explore: "Explore",
  subscriptions: "Subscriptions",
  likes: "Likes",
  saved: "Saved",
  trust: "Trust",
  discussions: "Publisher discussions",
  about: "About",
  terms: "Terms & conditions",
  apply: "Apply to publish",
  publisher: "Publisher application",
  billing: "Billing",
  admin: "Team dashboard",
};

function DocumentTitle() {
  const { pathname } = useLocation();
  useEffect(() => {
    const first = pathname.split("/").filter(Boolean)[0] ?? "";
    const sub = ROUTE_TITLE[first];
    document.title = sub ? `${sub} · aierex` : "aierex";
  }, [pathname]);
  return null;
}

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
            <DocumentTitle />
            <AuthProvider>
              <Routes>
                <Route path="/" element={<LandingPage />} />
                <Route path="/explore/tenants" element={<Navigate to="/#top-authors" replace />} />
                <Route path="/explore/authors" element={<Navigate to="/#top-authors" replace />} />
                <Route path="/public/authors/:author_id" element={<PublicAuthorPage />} />
                <Route
                  path="/public/tenants/:tenant_id"
                  element={<LegacyRedirectWithParam to="/public/authors/:tenant_id" param="tenant_id" />}
                />
                <Route path="/login" element={<LoginPage />} />
                <Route path="/signup" element={<SignupPage />} />
                <Route path="/about" element={<AboutPage />} />
                <Route path="/terms" element={<TermsPage />} />
                <Route
                  element={
                    <RequireAuth>
                      <ShellChromeProvider>
                        <AppShell />
                      </ShellChromeProvider>
                    </RequireAuth>
                  }
                >
                  <Route path="/dashboard" element={<Navigate to="/home" replace />} />

                  {/* Unified routes (no role gate) */}
                  <Route path="/home" element={<HomeFeedPage />} />
                  <Route
                    path="/knowledgebases"
                    element={
                      <RequireAuthorStudio>
                        <KnowledgebasesPage />
                      </RequireAuthorStudio>
                    }
                  />
                  <Route
                    path="/knowledgebases/new"
                    element={
                      <RequireAuthorStudio>
                        <NewKBPage />
                      </RequireAuthorStudio>
                    }
                  />
                  <Route
                    path="/knowledgebases/:kb_id/manage"
                    element={
                      <RequireAuthorStudio>
                        <KBDetailPage />
                      </RequireAuthorStudio>
                    }
                  />
                  <Route path="/knowledgebases/:kb_id/documents/:doc_id" element={<KBDocumentDetailPage />} />
                  <Route path="/knowledgebases/:kb_id" element={<KBDetailPage />} />
                  <Route path="/community" element={<CommunityPage />} />
                  <Route path="/community/:thread_id" element={<ThreadDetailPage />} />
                  <Route path="/threads" element={<MyThreadsPage />} />
                  <Route
                    path="/discussions"
                    element={
                      <RequireAuthorStudio>
                        <AuthorDiscussionsPage />
                      </RequireAuthorStudio>
                    }
                  />
                  <Route path="/chats" element={<ChatListPage />} />
                  <Route path="/chats/studio" element={<QueryStudioPage />} />
                  <Route path="/chats/:chat_id" element={<ChatRoomPage />} />
                  <Route path="/assistant" element={<ReaderAssistantPage />} />
                  <Route
                    path="/trust"
                    element={
                      <RequireAuthorStudio>
                        <TrustPage mode="author" />
                      </RequireAuthorStudio>
                    }
                  />
                  <Route
                    path="/author/stats"
                    element={
                      <RequireAuthorStudio>
                        <AuthorStatsPage />
                      </RequireAuthorStudio>
                    }
                  />
                  <Route path="/subscriptions" element={<SubscriptionsPage />} />
                  <Route path="/likes" element={<LikesPage />} />
                  <Route path="/saved" element={<SavedPage />} />
                  <Route path="/profile" element={<ProfilePage />} />
                  <Route path="/apply/publisher" element={<PublisherApplicationPage />} />
                  <Route path="/publisher" element={<PublisherStudioHubPage />} />
                  <Route path="/admin" element={<AdminDashboardPage />} />
                  <Route path="/notifications" element={<NotificationsPage />} />
                  <Route path="/billing/plans" element={<BillingPlansPage />} />
                  <Route path="/billing/credits" element={<BillingCreditsPage />} />
                  <Route path="/billing/usage" element={<BillingUsagePage />} />
                  <Route
                    path="/publisher/earnings"
                    element={
                      <RequireAuthorStudio>
                        <PublisherEarningsPage />
                      </RequireAuthorStudio>
                    }
                  />
                  <Route
                    path="/publisher/bank-account"
                    element={
                      <RequireAuthorStudio>
                        <PublisherBankAccountPage />
                      </RequireAuthorStudio>
                    }
                  />
                  <Route path="/settings" element={<SettingsPage />} />
                  <Route path="/explore" element={<AuthorExplorePage />} />

                  {/* Legacy redirects (reader/author → unified) */}
                  <Route path="/reader/feed" element={<LegacyRedirect to="/home" />} />
                  <Route path="/reader/dashboard" element={<LegacyRedirect to="/home" />} />
                  <Route path="/reader/knowledgebases" element={<LegacyRedirect to="/knowledgebases" />} />
                  <Route path="/reader/knowledgebases/:kb_id" element={<LegacyRedirectWithParam to="/knowledgebases/:kb_id" param="kb_id" />} />
                  <Route path="/reader/query" element={<LegacyRedirect to="/chats" />} />
                  <Route path="/reader/query/studio" element={<LegacyRedirect to="/chats/studio" />} />
                  <Route path="/reader/query/chats/:chat_id" element={<LegacyRedirectWithParam to="/chats/:chat_id" param="chat_id" />} />
                  <Route path="/reader/assistant" element={<LegacyRedirect to="/assistant" />} />
                  <Route path="/reader/community" element={<LegacyRedirect to="/threads" />} />
                  <Route path="/reader/community/:thread_id" element={<LegacyRedirectWithParam to="/community/:thread_id" param="thread_id" />} />
                  <Route path="/reader/settings" element={<LegacyRedirect to="/settings" />} />
                  <Route path="/author/dashboard" element={<LegacyRedirect to="/home" />} />
                  <Route path="/author/knowledgebases" element={<LegacyRedirect to="/knowledgebases" />} />
                  <Route path="/author/knowledgebases/new" element={<LegacyRedirect to="/knowledgebases/new" />} />
                  <Route path="/author/knowledgebases/:kb_id" element={<LegacyRedirectWithParam to="/knowledgebases/:kb_id/manage" param="kb_id" />} />
                  <Route path="/author/community" element={<LegacyRedirect to="/discussions" />} />
                  <Route path="/author/community/:thread_id" element={<LegacyRedirectWithParam to="/community/:thread_id" param="thread_id" />} />
                  <Route path="/author/assistant" element={<LegacyRedirect to="/assistant" />} />
                  <Route path="/author/trust" element={<LegacyRedirect to="/trust" />} />
                  <Route path="/author/settings" element={<LegacyRedirect to="/settings" />} />
                  <Route path="/author/query" element={<LegacyRedirect to="/chats" />} />
                  <Route path="/author/query/studio" element={<LegacyRedirect to="/chats/studio" />} />
                  <Route path="/author/query/chats/:chat_id" element={<LegacyRedirectWithParam to="/chats/:chat_id" param="chat_id" />} />
                  <Route path="/query" element={<LegacyRedirect to="/chats/studio" />} />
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
