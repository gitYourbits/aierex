import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AppShell } from "@/components/shell/AppShell";
import Dashboard from "./pages/Dashboard";
import KnowledgebasesPage from "./pages/KnowledgebasesPage";
import KBDetailPage from "./pages/KBDetailPage";
import NewKBPage from "./pages/NewKBPage";
import QueryStudioPage from "./pages/QueryStudioPage";
import CommunityPage from "./pages/CommunityPage";
import ThreadDetailPage from "./pages/ThreadDetailPage";
import TrustPage from "./pages/TrustPage";
import AdminPage from "./pages/AdminPage";
import SettingsPage from "./pages/SettingsPage";
import NotFound from "./pages/NotFound";

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <Routes>
          <Route element={<AppShell />}>
            <Route path="/" element={<Dashboard />} />
            <Route path="/knowledgebases" element={<KnowledgebasesPage />} />
            <Route path="/knowledgebases/new" element={<NewKBPage />} />
            <Route path="/knowledgebases/:id" element={<KBDetailPage />} />
            <Route path="/query" element={<QueryStudioPage />} />
            <Route path="/community" element={<CommunityPage />} />
            <Route path="/community/:id" element={<ThreadDetailPage />} />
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

export default App;
