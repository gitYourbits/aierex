import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/shell/AppShell";
import Dashboard from "./pages/Dashboard";
import KnowledgebasesPage from "./pages/KnowledgebasesPage";
import KBDetailPage from "./pages/KBDetailPage";
import NewKBPage from "./pages/NewKBPage";
import QueryStudioPage from "./pages/QueryStudioPage";
import ChatListPage from "./pages/ChatListPage";
import ChatRoomPage from "./pages/ChatRoomPage";
import CommunityPage from "./pages/CommunityPage";
import ThreadDetailPage from "./pages/ThreadDetailPage";
import TrustPage from "./pages/TrustPage";
import AdminPage from "./pages/AdminPage";
import SettingsPage from "./pages/SettingsPage";
import NotFound from "./pages/NotFound";
import LoginPage from "./pages/LoginPage";
import SignupPage from "./pages/SignupPage";
import LandingPage from "./pages/LandingPage";
import { authService } from "@/services/authService";

const queryClient = new QueryClient();

const RequireAuth = ({ children }: { children: unknown }) => {
  const location = useLocation();
  if (!authService.isAuthenticated()) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  return children as any;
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
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/signup" element={<SignupPage />} />
            <Route
              element={
                <RequireAuth>
                  <AppShell />
                </RequireAuth>
              }
            >
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/knowledgebases" element={<KnowledgebasesPage />} />
              <Route path="/knowledgebases/new" element={<NewKBPage />} />
              <Route path="/knowledgebases/:kb_id" element={<KBDetailPage />} />
              <Route path="/query" element={<ChatListPage />} />
              <Route path="/query/studio" element={<QueryStudioPage />} />
              <Route path="/query/chats/:chat_id" element={<ChatRoomPage />} />
              <Route path="/community" element={<CommunityPage />} />
              <Route path="/community/:thread_id" element={<ThreadDetailPage />} />
              <Route path="/trust" element={<TrustPage />} />
              <Route path="/admin" element={<AdminPage />} />
              <Route path="/settings" element={<SettingsPage />} />
            </Route>
            <Route path="*" element={<NotFound />} />
          </Routes>
        </BrowserRouter>
      </TooltipProvider>
    </QueryClientProvider>
  );
};

export default App;
