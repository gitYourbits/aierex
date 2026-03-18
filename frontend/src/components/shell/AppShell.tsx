import { Outlet, useLocation } from "react-router-dom";
import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";
import { RightSidebar } from "./RightSidebar";
import { AuthenticatedFooter } from "./AuthenticatedFooter";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";

export function AppShell() {
  const location = useLocation();
  const sort = new URLSearchParams(location.search).get("sort");
  const showRightSidebar = location.pathname === "/home" && sort !== "history";

  return (
    <SidebarProvider>
      <div className="min-h-screen flex w-full">
        <Sidebar />
        <SidebarInset className="min-w-0 flex flex-col flex-1">
          <TopBar />
          <div className="flex flex-1 min-h-0">
            <main className="flex-1 min-w-0 min-h-0 flex flex-col" id="main-content" aria-label="Main content">
              <div className="flex items-center gap-2 border-b px-4 py-2 lg:hidden">
                <SidebarTrigger />
              </div>
              <div className="flex-1 min-h-0 overflow-auto">
                <Outlet />
              </div>
            </main>
            {showRightSidebar ? (
              <RightSidebar />
            ) : (
              // Keep the layout stable: reserve the right-rail space on large screens.
              <div className="hidden lg:block w-72 shrink-0" aria-hidden />
            )}
          </div>
          <AuthenticatedFooter />
        </SidebarInset>
      </div>
    </SidebarProvider>
  );
}
